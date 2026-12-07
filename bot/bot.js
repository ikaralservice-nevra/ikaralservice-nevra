#!/usr/bin/env node
/**
 * BOT TELEGRAM MONITORING — marketing.ikaral.id (23 Agu 2026, perintah Kapten)
 * Bot: @marketing_ikaral_bot · Token di .env (chmod 600)
 *
 * Fungsi:
 *  1. Polling tabel `monitor_events` (unsent) → kirim ke ADMIN_CHAT_ID → tandai sent.
 *  2. Alarm device WA disconnected > 5 menit (cooldown 1 jam).
 *  3. Laporan penutupan hari 00:00 WITA — PER NOMOR WA + PER CABANG (31 Agu 2026).
 *  4. Perintah: /start /stop /status /laporan
 *
 * 31 Agu 2026 (perintah Kapten via LORD):
 *  - Laporan dipecah per NOMOR WA dan dikelompokkan per CABANG (devices.store).
 *  - FIX BUG: laporan harian terkirim berulang tiap menit (race condition
 *    lastDaily ditimpa saveState pollUpdates) → saveState sekarang MERGE.
 *  - Notifikasi event penting juga menyebut cabang + nomor (dari payload.deviceId).
 *
 * Tidak ada dependensi npm — pakai fetch bawaan Node.
 */
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const BOT_TOKEN = process.env.BOT_TOKEN || "";
const ADMIN_CHAT_ID = String(process.env.ADMIN_CHAT_ID || "");
// ── 28 Okt 2026 (perintah Kapten): alert ganda — bot istri (@my_ikiko_bot) ──
const WIFE_BOT_TOKEN = String(process.env.WIFE_BOT_TOKEN || "");
const API2 = WIFE_BOT_TOKEN ? `https://api.telegram.org/bot${WIFE_BOT_TOKEN}` : "";
let wifeChatId = ""; // diisi runtime: env WIFE_CHAT_ID atau state (setelah istri /start)
const APP_DIR = process.env.APP_DIR || "/opt/marketing-ikaral";
const DB_PATH = path.join(APP_DIR, ".data", "ikaral.db");
const STATE_FILE = path.join(__dirname, ".bot-state.json");
// ── [5 Okt 2026] Integrasi 2 arah dengan APLIKASI marketing ────────────────
// Manusia bisa MEMBALAS DM (WA/IG) dari Telegram; balasan dikirim lewat API
// aplikasi yang sama (POST /api/conversations/:id/messages) sehingga pesan
// TETAP tercatat di tabel `messages` (tampil juga di Inbox dashboard).
const APP_BASE = String(process.env.APP_BASE || "http://127.0.0.1:3210").replace(/\/+$/, "");
const REPLY_USER_ID = String(process.env.REPLY_USER_ID || "usr_lckp1338");
const REPLY_ROLE = String(process.env.REPLY_ROLE || "owner");
const BOT_BRIDGE = String(process.env.BOT_BRIDGE || "true") !== "false";

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const TZ = "Asia/Makassar";
const DEVICE_DOWN_AFTER_MS = 5 * 60 * 1000;
const DEVICE_DOWN_COOLDOWN_MS = 60 * 60 * 1000;

if (!BOT_TOKEN || !ADMIN_CHAT_ID) {
  console.error("BOT_TOKEN / ADMIN_CHAT_ID belum diisi di .env");
  process.exit(1);
}

function log(...a) { console.log(new Date().toISOString(), ...a); }

function getDb() {
  const db = new DatabaseSync(DB_PATH, { readOnly: false });
  db.exec("PRAGMA journal_mode = WAL;");
  return db;
}

function state() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); }
  catch { return {}; }
}
/**
 * 31 Agu 2026: SAVE = MERGE (bukan timpa). Sebelumnya pollUpdates menyimpan
 * snapshot state lama (tanpa lastDaily) SEHABIS dailyReport menulisnya →
 * laporan harian terkirim ulang tiap menit. Merge menyelesaikan race ini.
 */
function saveState(s) {
  try {
    const cur = state();
    fs.writeFileSync(STATE_FILE, JSON.stringify({ ...cur, ...s }));
  } catch (e) { log("saveState gagal:", e.message); }
}

async function tg(method, payload) {
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const j = await res.json().catch(() => null);
  return j;
}

async function sendMsg(chatId, text) {
  try {
    const r = await tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML" });
    return r?.ok === true;
  } catch (e) { log("send gagal:", e.message); return false; }
}

/** Kirim pesan & kembalikan message_id Telegram (untuk pemetaan balasan). */
async function sendMsgRet(chatId, text) {
  try {
    const r = await tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML" });
    return r?.ok ? String(r.result?.message_id ?? "") : "";
  } catch (e) { log("send gagal:", e.message); return ""; }
}

// ── 28 Okt 2026: pengiriman ke bot istri (best-effort) ────────────────────
async function tgW(method, payload) {
  const res = await fetch(`${API2}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => null);
}

/** Kirim pesan ke istri (jika bot + chat id sudah siap). */
async function sendWife(text) {
  if (!API2 || !wifeChatId) return false;
  try {
    const r = await tgW("sendMessage", { chat_id: wifeChatId, text, parse_mode: "HTML" });
    return r?.ok === true;
  } catch (e) { log("send (wife) gagal:", e.message); return false; }
}

/** Kirim alert ke Kapten + istri. Return ok = status kirim ke Kapten. */
// ── LAPORAN PER-APLIKASI (perintah Kapten 7 Des 2026) ────────────────
// Event per-item tidak lagi dikirim ke Telegram Kapten — dicatat ke
// laporan aplikasi marketing.ikaral.id. Laporan harian/mingguan & balasan
// perintah tetap lewat Telegram. Jalur istri TIDAK berubah.
const fsLaporan = require("node:fs");
function catatLaporanMkt(text) {
  try {
    fsLaporan.mkdirSync("/root/.openclaw/workspace/laporan/apps", { recursive: true });
    const jam = new Date().toISOString().slice(0, 16).replace("T", " ");
    fsLaporan.appendFileSync(
      "/root/.openclaw/workspace/laporan/apps/marketing-ikaral.md",
      "\n## [" + jam + " UTC]\n" + String(text || "").replace(/<[^>]+>/g, "") + "\n"
    );
  } catch (e) { console.error("[laporan] gagal tulis:", e.message); }
  return true;
}

async function broadcast(text) {
  const ok = await sendMsg(ADMIN_CHAT_ID, text);
  await sendWife(text);
  return ok;
}

/** Kunci HMAC aplikasi (SECRET_GEN) — untuk menandatangani token sesi internal. */
function appSecret() {
  if (process.env.SECRET_GEN) return process.env.SECRET_GEN;
  if (process.env.ENCRYPTION_SECRET) return process.env.ENCRYPTION_SECRET;
  try {
    const txt = fs.readFileSync(path.join(APP_DIR, ".env"), "utf8");
    const m = /^SECRET_GEN=(.*)$/m.exec(txt) || /^ENCRYPTION_SECRET=(.*)$/m.exec(txt);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  } catch { /* .env tidak terbaca */ }
  return "";
}

/** Token sesi aplikasi (HMAC, format identik src/lib/auth.ts) utk kirim balasan. */
function mintToken(ttlMs = 5 * 60 * 1000) {
  const secret = appSecret();
  if (!secret) return "";
  const payload = Buffer.from(JSON.stringify({ u: REPLY_USER_ID, r: REPLY_ROLE, exp: Date.now() + ttlMs })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

/** Kirim balasan manusia ke percakapan (WA/IG) lewat API aplikasi (jalur sama
 *  seperti Inbox dashboard) → pesan tercatat di tabel `messages`. */
async function appSend(convoId, text) {
  const token = mintToken();
  if (!token) return { ok: false, error: "SECRET_GEN kosong — tidak bisa menandatangani token" };
  try {
    const r = await fetch(`${APP_BASE}/api/conversations/${encodeURIComponent(convoId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `ik_session=${token}` },
      body: JSON.stringify({ body: text }),
    });
    const j = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, error: j?.error };
  } catch (e) { return { ok: false, error: e.message }; }
}

/** Kode cabang ringkas utk label alert (perintah Kapten 1 Nov 2026):
 *  Palu → PLU, Tondano/Manado → TDC, selain itu inisial 3 huruf. */
function storeCode(dev) {
  const s = String((dev && dev.store) || "").toLowerCase().trim();
  if (!s) return "";
  if (s.includes("palu")) return "PLU";
  if (s.includes("tondano")) return "TDC";
  if (s.includes("manado")) return "MDC";
  if (s.includes("pusat") || s.includes("admin")) return "PUS";
  return s.replace(/[^a-z0-9]/g, "").slice(0, 3).toUpperCase();
}

/** 20 Nov 2026: tautan laman POS pada alert kupon (klik → langsung buka laman). */
function kuponLinkLine(type) {
  if (String(type) === "order_created") return `\n🔗 https://pos.ikaral.id/order`;
  if (String(type) === "booking_kupon") return `\n🔗 https://pos.ikaral.id/kupon`;
  return "";
}

/** Ikon + label kanal + kode cabang dari payload event.
 *  1 Nov 2026 (perintah Kapten): label memuat cabang → "DM IG PLU", "DM IG TDC",
 *  "DM WA PLU", dst. Supaya sekali lihat langsung tahu kanal & toko asalnya. */
function channelInfo(db, payloadText) {
  try {
    const p = JSON.parse(String(payloadText || "{}"));
    let chan = "";
    let dev = null;
    if (p.channel === "instagram") chan = "IG";
    else if (p.channel === "messenger") chan = "MSG";
    if (p.deviceId) {
      dev = db.prepare(`SELECT connection_type, store FROM devices WHERE id = ?`).get(String(p.deviceId));
      if (!chan) chan = String(dev?.connection_type || "") === "instagram" ? "IG" : "WA";
    }
    const icon = chan === "IG" ? "\u{1F4F8}" : chan === "WA" ? "\u{1F4F1}" : chan ? "\u{1F4AC}" : "\u{1F4CC}";
    const code = storeCode(dev);
    return { icon, label: chan ? `DM ${chan}${code ? ` ${code}` : ""}` : "", store: String(dev?.store || "").trim(), conn: String(dev?.connection_type || "") };
  } catch { /* payload lama */ }
  return { icon: "\u{1F4CC}", label: "", store: "" };
}

/** Format alert PESAN MASUK (1 Nov 2026, perintah Kapten):
 *  "DM IG PLU/TDC" / "DM WA PLU/TDC" + nama & nomor pengirim + cabang & nomor tujuan. */
function incomingAlertText(db, r, di) {
  const ci = channelInfo(db, String(r.payload ?? "{}"));
  let p = {};
  try { p = JSON.parse(String(r.payload ?? "{}")); } catch { /* payload lama */ }
  const who = String(p.name || "").trim();
  const num = String(p.wa || "").trim();
  const ident = [who ? `<b>${who}</b>` : "", num ? `+${num}` : ""].filter(Boolean).join(" · ");
  const snip = String(p.body || r.detail || "").replace(/\s+/g, " ").slice(0, 300);
  const store = String((di && di.cabang) || ci.store || "—");
  // Nomor tujuan hanya relevan utk WA; akun IG cukup nama store.
  const ke = di && di.number && ci.conn !== "instagram" ? ` · +${di.number}` : "";
  return `${ci.icon} <b>${ci.label || "DM"}</b>${ident ? ` · dari ${ident}` : ""}\n💬 ${snip}\n🏪 ${store}${ke}\n🕐 ${String(r.created_at)}`;
}

const LEAD_EMOJI = /^[\s\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{2190}-\u{21FF}]+\s*/u;
function stripLeadingEmoji(s) { return String(s || "").replace(LEAD_EMOJI, ""); }

/** Simpan pemetaan message_id Telegram → conversation_id (maks 300 terakhir). */
function mapTgToConvo(tgMsgId, convoId) {
  if (!tgMsgId || !convoId) return;
  const st = state();
  const map = st.tgMap || {};
  map[String(tgMsgId)] = String(convoId);
  const keys = Object.keys(map);
  if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete map[k];
  saveState({ tgMap: map });
}

/** Kirim balasan manusia ke pelanggan & lapor status ke Telegram. */
async function deliverReply(chatId, convoId, text) {
  const r = await appSend(convoId, text);
  if (r.ok) await sendMsg(chatId, `\u2705 Terkirim ke percakapan <code>${convoId}</code>.`);
  else await sendMsg(chatId, `\u274C Gagal kirim (${r.status || "?"}): ${r.error || "unknown"}`);
  return r.ok;
}

/** [5 Okt 2026] Teruskan DM Instagram BARU ke Telegram (ikon IG) + siap dibalas. */
async function pollIgInbox() {
  if (!BOT_BRIDGE) return;
  const st = state();
  const db = getDb();
  try {
    if (st.lastIgRowid === undefined) {
      const mx = db.prepare(`SELECT COALESCE(MAX(m.rowid),0) r FROM messages m JOIN devices d ON d.id=m.device_id WHERE d.connection_type='instagram'`).get();
      saveState({ lastIgRowid: Number(mx.r) || 0 });
      return;
    }
    // 20 Nov 2026 (perintah Kapten): alert HANYA untuk pesan PERTAMA sebuah
    // percakapan (chat pertama masuk) — bukan tiap pesan. Filter umur ≤45 menit
    // mencegah banjir notif saat bridge re-sync riwayat lama (pesan lama punya
    // created_at lama → dilewati senyap).
    const rows = db.prepare(`
      SELECT m.rowid AS rid, m.conversation_id AS cid, m.body, m.kind, m.created_at, c.name AS cust,
             d.store AS store, d.number AS devnum
      FROM messages m
      JOIN conversations conv ON conv.id = m.conversation_id
      JOIN customers c ON c.id = conv.customer_id
      JOIN devices d ON d.id = m.device_id
      WHERE m.direction='in' AND d.connection_type='instagram' AND m.rowid > ?
        AND m.created_at >= datetime('now','-45 minutes')
        AND NOT EXISTS (SELECT 1 FROM messages m2
                        WHERE m2.conversation_id = m.conversation_id
                          AND m2.direction='in' AND m2.rowid < m.rowid)
      ORDER BY m.rowid ASC LIMIT 10`).all(Number(st.lastIgRowid) || 0);
    let maxRid = Number(st.lastIgRowid) || 0;
    for (const r of rows) {
      maxRid = Math.max(maxRid, Number(r.rid));
      const kindTxt = String(r.kind) === "image" ? "[Foto]" : String(r.kind) === "document" ? "[Lampiran]" : "";
      const bodyTxt = String(r.body || "").trim() || kindTxt || "[Media]";
      // 1 Nov 2026 (perintah Kapten): label + cabang → "DM IG TDC" / "DM IG PLU".
      const code = storeCode({ store: String(r.store || "") });
      const label = `DM IG${code ? ` ${code}` : ""}`;
      const text = `\u{1F4F8} <b>${label}</b> \u00b7 dari <b>${String(r.cust)}</b>\n\u{1F4AC} ${bodyTxt.slice(0, 300)}\n\u{1F3EA} ${String(r.store || "—")}\n\u{1F550} ${String(r.created_at)}\n\n\u21A9\uFE0F <i>Balas pesan ini untuk membalas ke IG, atau /balas ${r.cid} &lt;teks&gt;</i>`;
      const mid = await sendMsgRet(ADMIN_CHAT_ID, text);
      await sendWife(text);
      mapTgToConvo(mid, String(r.cid));
      log("IG DM notif:", String(r.cid), "@" + String(r.cust), "→ tg", mid || "(gagal)");
    }
    saveState({ lastIgRowid: maxRid });
  } catch (e) { log("pollIgInbox err:", e.message); }
  finally { db.close(); }
}

/** [5 Okt 2026] Notifikasi saat AI RAGU (handoff) — kirim draft usulan ke Telegram. */
async function pollIgHandoff() {
  if (!BOT_BRIDGE) return;
  const st = state();
  const db = getDb();
  try {
    if (st.lastHandoffAt === undefined) { saveState({ lastHandoffAt: new Date().toISOString() }); return; }
    const rows = db.prepare(`SELECT conversation_id cid, customer, incoming, draft, error, handled_at FROM ig_autoreply WHERE status='skipped_handoff' AND handled_at > ? ORDER BY handled_at ASC LIMIT 10`).all(String(st.lastHandoffAt));
    let lastAt = String(st.lastHandoffAt);
    for (const r of rows) {
      if (String(r.handled_at) <= lastAt) continue;
      lastAt = String(r.handled_at);
      const draftLine = String(r.draft || "").trim() ? `\n\u{1F916} <i>Usulan AI:</i> ${String(r.draft).slice(0, 300)}` : "";
      const text = `\u26A0\uFE0F <b>AI RAGU \u2014 butuh manusia</b>\n\u{1F464} ${String(r.customer)}\n\u{1F4AC} ${String(r.incoming || "").slice(0, 200)}${draftLine}\n\u{1F4DD} ${String(r.error || "").slice(0, 120)}\n\n\u21A9\uFE0F <i>Balas pesan ini untuk membalas ke pelanggan.</i>`;
      const mid = await sendMsgRet(ADMIN_CHAT_ID, text);
      await sendWife(text);
      mapTgToConvo(mid, String(r.cid));
      log("AI ragu notif:", String(r.cid), "→ tg", mid || "(gagal)");
    }
    saveState({ lastHandoffAt: lastAt });
  } catch (e) { log("pollIgHandoff err:", e.message); }
  finally { db.close(); }
}

function fmtRupiah(n) { return "Rp" + Number(n || 0).toLocaleString("id-ID"); }

function nowWita() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    minute: Number(get("minute")),
  };
}

// ── Tipe event yang DIKIRIM ke Telegram (29 Agu 2026, arahan Kapten) ──
// ── 28 Okt 2026 (perintah Kapten): alert yang HANYA untuk Kapten ──
// (keamanan & intel anti-jebakan; istri TIDAK menerima ini sampai Kapten memutuskan)
const CAPTAIN_ONLY_TYPES = new Set([
  "login_fail",
  "spam_attempt",
  "command_attempt",
  "handoff",
]);

// ── 20 Nov 2026 (perintah Kapten): Telegram hanya untuk yang butuh tindakan ──
// (1) chat PERTAMA masuk (2) kupon order dibuat (3) kupon booking service dibuat
// + keamanan & handoff (AI ragu → manusia) khusus Kapten.
// Tipe lain (angry_customer, want_human, lead_hot, product_missing, dll)
// TIDAK dikirim ke Telegram lagi — cukup dipantau via dashboard /inbox.
const IMPORTANT_TYPES = new Set([
  "login_fail",
  "spam_attempt",
  "command_attempt",
  "handoff",
  "new_incoming",
  "order_created",
  "booking_kupon",
]);

// Bot istri: hanya chat pertama masuk + kupon order/booking (20 Nov 2026, Kapten).
const WIFE_TYPES = new Set([
  "new_incoming",
  "order_created",
  "booking_kupon",
]);

// ── 31 Agu 2026: pemetaan device → nomor & cabang ──────────────────────
function deviceMap(db) {
  const m = new Map();
  try {
    for (const d of db.prepare(`SELECT id, name, number, store FROM devices`).all()) {
      m.set(String(d.id), d);
    }
  } catch { /* devices.store belum ada → biarkan kosong */ }
  return m;
}

function cabangOf(dev) {
  return String((dev && dev.store) || "").trim() || "Tanpa Cabang";
}

/** Nomor + cabang dari payload event (jika ada deviceId). */
function deviceInfoOf(db, devById, payloadText) {
  try {
    const p = JSON.parse(String(payloadText || "{}"));
    if (p && p.deviceId) {
      const dev = devById.get(String(p.deviceId));
      if (dev) return { number: String(dev.number), cabang: cabangOf(dev) };
    }
  } catch { /* payload lama tanpa deviceId */ }
  return null;
}

// ── Statistik per NOMOR untuk jendela waktu (laporan per cabang) ───────
function windowStats(db, since) {
  const stat = new Map();
  const bump = (id) => {
    let s = stat.get(id);
    if (!s) { s = { orders: 0, total: 0, chats: 0, newCust: 0, hot: 0, missing: 0 }; stat.set(id, s); }
    return s;
  };
  db.prepare(`SELECT device_id, COUNT(*) c, COALESCE(SUM(total),0) t FROM orders WHERE status='paid' AND paid_at >= ? GROUP BY device_id`)
    .all(since).forEach((r) => { const s = bump(String(r.device_id)); s.orders = r.c; s.total = r.t; });
  db.prepare(`SELECT device_id, COUNT(*) c FROM conversations WHERE last_message_at >= ? GROUP BY device_id`)
    .all(since).forEach((r) => { bump(String(r.device_id)).chats = r.c; });
  db.prepare(`SELECT device_id, COUNT(*) c FROM customers WHERE created_at >= ? GROUP BY device_id`)
    .all(since).forEach((r) => { bump(String(r.device_id)).newCust = r.c; });
  db.prepare(`SELECT c.device_id, COUNT(*) n FROM lead_scores ls JOIN customers c ON c.id = ls.customer_id WHERE ls.score >= 70 AND ls.updated_at >= ? GROUP BY c.device_id`)
    .all(since).forEach((r) => { bump(String(r.device_id)).hot = r.n; });
  for (const e of db.prepare(`SELECT payload FROM monitor_events WHERE type='product_missing' AND created_at >= ?`).all(since)) {
    let devId = "";
    try { devId = String(JSON.parse(String(e.payload)).deviceId ?? ""); } catch { /* payload lama */ }
    bump(devId).missing += 1;
  }
  return stat;
}

/** Render satu seksi: total per cabang, lalu rincian per nomor.
 *  val(s)    → nilai numerik statistik (untuk menyaring entri kosong).
 *  itemFmt(s) → teks per nomor;  aggFmt(items) → teks ringkasan per cabang. */
function renderSection(stat, devById, val, itemFmt, aggFmt) {
  const groups = new Map();
  for (const [devId, s] of stat) {
    if (!(Number(val(s)) > 0)) continue;
    const dev = devById.get(devId);
    const store = dev ? cabangOf(dev) : "Nomor lama (tidak aktif)";
    if (!groups.has(store)) groups.set(store, []);
    groups.get(store).push({ number: dev ? String(dev.number) : String(devId || "—"), s });
  }
  const out = [];
  const sorted = [...groups.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  for (const [store, items] of sorted) {
    out.push(`🏪 <b>${store}</b> — ${aggFmt(items)}`);
    for (const it of items) out.push(`     +${it.number} → ${itemFmt(it.s)}`);
  }
  return out;
}

const sum = (items, pick) => items.reduce((a, it) => a + Number(pick(it) || 0), 0);

/** Laporan lengkap (dipakai dailyReport & /laporan). */
function buildReport(db, since, title) {
  const devById = deviceMap(db);
  const stat = windowStats(db, since);

  const moneyFmt = (s) => `${fmtRupiah(s.total)} (${s.orders} order)`;
  const moneyAgg = (items) => `${fmtRupiah(sum(items, (it) => it.s.total))} (${sum(items, (it) => it.s.orders)} order)`;
  const cnt = (items, field) => String(sum(items, (it) => it.s[field]));
  const cntFmt = (s, field) => String(s[field]);

  const revTotal = sum([...stat.values()], (s) => s.total);
  const revCount = sum([...stat.values()], (s) => s.orders);
  const chatTotal = sum([...stat.values()], (s) => s.chats);
  const custTotal = sum([...stat.values()], (s) => s.newCust);
  const hotTotal = sum([...stat.values()], (s) => s.hot);
  const missTotal = sum([...stat.values()], (s) => s.missing);

  const lines = [];
  lines.push(`📊 <b>${title}</b>`);
  lines.push(`💵 <b>OMSET PAID: ${fmtRupiah(revTotal)} (${revCount} order)</b>`);
  if (revTotal || revCount) lines.push(...renderSection(stat, devById, (s) => s.orders, moneyFmt, moneyAgg));
  lines.push(`💬 <b>CHAT MASUK: ${chatTotal}</b>`);
  if (chatTotal) lines.push(...renderSection(stat, devById, (s) => s.chats, (s) => cntFmt(s, "chats"), (it) => cnt(it, "chats")));
  lines.push(`👤 <b>PELANGGAN BARU: ${custTotal}</b>`);
  if (custTotal) lines.push(...renderSection(stat, devById, (s) => s.newCust, (s) => cntFmt(s, "newCust"), (it) => cnt(it, "newCust")));
  lines.push(`🔥 <b>LEAD HOT: ${hotTotal}</b>`);
  if (hotTotal) lines.push(...renderSection(stat, devById, (s) => s.hot, (s) => cntFmt(s, "hot"), (it) => cnt(it, "hot")));
  lines.push(`🔍 <b>BARANG TIDAK ADA: ${missTotal}</b>`);
  if (missTotal) lines.push(...renderSection(stat, devById, (s) => s.missing, (s) => cntFmt(s, "missing"), (it) => cnt(it, "missing")));
  return lines.join("\n");
}

// ── Polling event monitor ─────────────────────────────────────────────
async function pollEvents() {
  const db = getDb();
  try {
    const rows = db
      .prepare(`SELECT * FROM monitor_events WHERE sent_at IS NULL ORDER BY created_at ASC LIMIT 15`)
      .all();
    const devById = deviceMap(db);
    for (const r of rows) {
      if (!IMPORTANT_TYPES.has(String(r.type))) {
        db.prepare(`UPDATE monitor_events SET sent_at = ? WHERE id = ?`).run(
          new Date().toISOString(),
          String(r.id)
        );
        continue;
      }
      let icon = {
        login: "✅", login_fail: "🚨", order_paid: "💵", handoff: "🫂",
        lead_hot: "🔥", order_big: "💰", order_created: "🛒", booking_kupon: "🎟️", restock_needed: "📦", product_missing: "🔍",
        rude_words: "🤬", spam_attempt: "🚫", command_attempt: "🧨",
        angry_customer: "😡", want_human: "👤", disappointed: "😞",
        ai_no_response: "🤖",
        new_incoming: "📥",
        form_komplain: "📋",
        form_komplain_diterima: "✅",
      }[String(r.type)] ?? "📌";
      // 31 Agu 2026: sebut cabang + nomor pada notifikasi event (jika payload punya deviceId).
      const di = deviceInfoOf(db, devById, String(r.payload ?? "{}"));
      const cabangLine = di ? `\n🏪 ${di.cabang} · +${di.number}` : "";
      // 5 Okt 2026: bedakan kanal (IG vs WA) lewat ikon.
      let chanLine = "";
      if (String(r.type) === "new_incoming" || String(r.type) === "handoff") {
        const ci = channelInfo(db, String(r.payload ?? "{}"));
        icon = ci.icon;
        if (ci.label) chanLine = `\n🔖 ${ci.label}`;
      }
      const text = String(r.type) === "new_incoming"
        ? incomingAlertText(db, r, di)
        : `${icon} <b>${stripLeadingEmoji(String(r.title))}</b>\n${String(r.detail || "")}${cabangLine}${chanLine}\n🕐 ${String(r.created_at)}${kuponLinkLine(String(r.type))}`;
      // 20 Nov 2026: istri hanya terima chat-pertama + kupon; sisanya Kapten saja.
      // 7 Des 2026 (perintah Kapten): event -> laporan aplikasi, bukan Telegram Kapten.
      let ok;
      if (WIFE_TYPES.has(String(r.type))) {
        await sendWife(text);
        ok = catatLaporanMkt(text);
      } else {
        ok = catatLaporanMkt(text);
      }
      db.prepare(`UPDATE monitor_events SET sent_at = ? WHERE id = ?`).run(
        ok ? new Date().toISOString() : new Date(Date.now() - 60 * 1000).toISOString(),
        String(r.id)
      );
      if (ok) log("event terkirim:", String(r.type), CAPTAIN_ONLY_TYPES.has(String(r.type)) ? "(kapten saja)" : "(kapten+istri)");
    }
  } finally { db.close(); }
}

// ── Alarm device WA down ──────────────────────────────────────────────
async function checkDeviceDown() {
  const st = state();
  // 25 Sep 2026: /stop mem-pause alarm device down (ponsel Kapten berisik).
  if (st.alarmPaused === true) return;
  const db = getDb();
  try {
    const devs = db.prepare(`SELECT id, name, number, store, status, paired, last_seen FROM devices`).all();
    const now = Date.now();
    for (const d of devs) {
      const id = String(d.id);
      const lastSeen = new Date(String(d.last_seen ?? "")).getTime() || now;
      const downFor = now - lastSeen;
      const key = `devDown_${id}`;
      if (String(d.status) !== "connected" && downFor > DEVICE_DOWN_AFTER_MS) {
        const last = st[key] ?? 0;
        if (now - last > DEVICE_DOWN_COOLDOWN_MS) {
          const cabang = cabangOf(d);
          const ok = await catatLaporanMkt(
            `📴 <b>WA DEVICE DOWN</b>\n${String(d.name)} (+${String(d.number ?? "")}) · 🏪 ${cabang} tidak terhubung selama ${Math.round(downFor / 60000)} menit.`
          );
          if (ok) { saveState({ [key]: now }); log("alarm device down:", id); }
        }
      } else if (String(d.status) === "connected") {
        delete st[key];
        saveState(st);
      }
    }
  } finally { db.close(); }
}

// ── Laporan penutupan hari (00:00 WITA) — per nomor & cabang ───────────
async function dailyReport() {
  const w = nowWita();
  const st = state();
  if (w.hour === 0 && w.minute < 10 && st.lastDaily !== w.date) {
    saveState({ lastDaily: w.date });
    const db = getDb();
    try {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const text = buildReport(db, since, `LAPORAN PENUTUPAN HARI — ${w.date}`);
      await sendMsg(ADMIN_CHAT_ID, text);
      log("laporan harian terkirim");
    } finally { db.close(); }
  }
}

// ── Laporan mingguan (Senin 00:05–00:15 WITA) — trend 7 hari (08 Sep 2026) ──
async function weeklyReport() {
  const w = nowWita();
  const dow = new Date(`${w.date}T00:00:00Z`).getUTCDay(); // 1 = Senin
  const weekKey = `weekly_${w.date}`;
  const st = state();
  if (dow === 1 && w.hour === 0 && w.minute >= 5 && w.minute < 15 && st.lastWeekly !== weekKey) {
    saveState({ lastWeekly: weekKey });
    const db = getDb();
    try {
      const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
      const base = buildReport(db, since, `📅 LAPORAN MINGGUAN — ${w.date}`);
      const miss = db
        .prepare(
          `SELECT detail, COUNT(*) c FROM monitor_events WHERE type='product_missing' AND created_at >= ? GROUP BY detail ORDER BY c DESC LIMIT 5`
        )
        .all(since);
      const komplain = (db
        .prepare(
          `SELECT COUNT(*) c FROM monitor_events WHERE type IN ('angry_customer','disappointed','handoff','want_human') AND created_at >= ?`
        )
        .get(since)).c;
      const aiFail = (db
        .prepare(`SELECT COUNT(*) c FROM monitor_events WHERE type='ai_no_response' AND created_at >= ?`)
        .get(since)).c;
      let extra = `\n😠 <b>KOMPLAIN/PERLU MANUSIA: ${komplain}</b> · 🤖 <b>AI GAGAL BALAS: ${aiFail}</b>`;
      // Filter noise: sapaan/balasan singkat bukan sinyal restock (08 Sep 2026).
      const noise = /"(iya|ok|oke|okee|baik|siap|maaf|slmt|selamat|halo|hai|kak|mas|mba|makasih|terima|thank|okeh|sip|aman|bg|bro|wkwk|hehe)/i;
      const cleanMiss = miss.filter((m) => !noise.test(String(m.detail)));
      if (cleanMiss.length) {
        extra +=
          `\n\n🔎 <b>PRODUK PALING DICARI (TIDAK ADA DI KATALOG):</b>\n` +
          cleanMiss.map((m) => `- "${String(m.detail).slice(0, 70)}" (${m.c}x)`).join("\n");
      }
      await sendMsg(ADMIN_CHAT_ID, base + extra);
      log("laporan mingguan terkirim");
    } finally { db.close(); }
  }
}

// ── Perintah ──────────────────────────────────────────────────────────
async function handleCommand(chatId, text) {
  log("command chat_id:", chatId, "→", String(text || "").slice(0, 60));
  if (String(chatId) !== ADMIN_CHAT_ID) {
    await sendMsg(chatId, "Maaf, bot ini khusus internal iKARAL. 🚫");
    return;
  }
  const cmd = String(text || "").trim();
  const db = getDb();
  try {
    if (cmd === "/start" || cmd === "/help") {
      await sendMsg(chatId,
        "🤖 <b>iKARAL Marketing Bot</b>\n" +
        "Memantau otomatisasi marketing.ikaral.id\n\n" +
        "/status — status sistem & nomor/cabang\n" +
        "/laporan — laporan 24 jam per nomor & cabang\n" +
        "/stop — jeda alarm device WA down (anti berisik)\n" +
        "/resume — aktifkan kembali alarm device down\n" +
        "\n📨 <b>Balas DM pelanggan:</b> balas (reply) pesan notifikasi 📸 IG DM / ⚠️ AI RAGU untuk membalas ke pelanggan, atau /balas &lt;id&gt; &lt;teks&gt;.");
    } else if (cmd === "/stop") {
      // 25 Sep 2026 (perintah Kapten): hentikan bunyi alarm device down.
      saveState({ alarmPaused: true });
      await sendMsg(chatId, "🔕 Alarm <b>WA DEVICE DOWN</b> di-jeda. Ponsel tidak akan berbunyi lagi untuk alert device terputus. Ketik /resume untuk mengaktifkan kembali.");
    } else if (cmd === "/resume") {
      saveState({ alarmPaused: false });
      await sendMsg(chatId, "🔔 Alarm <b>WA DEVICE DOWN</b> diaktifkan kembali.");
    } else if (cmd === "/status") {
      const app = "Aktif ✅";
      const devs = db.prepare(`SELECT name, number, store, status FROM devices ORDER BY store, number`).all();
      const wa = devs.map((d) =>
        `${String(d.name)} (+${String(d.number ?? "")}) · 🏪 ${cabangOf(d)}: ${String(d.status)}`
      ).join("\n") || "—";
      const rev = db.prepare(`SELECT COALESCE(SUM(total),0) t, COUNT(*) c FROM orders WHERE status='paid'`).get();
      const unread = db.prepare(`SELECT COALESCE(SUM(unread),0) c FROM conversations`).get();
      const totalCust = db.prepare(`SELECT COUNT(*) c FROM customers`).get();
      await sendMsg(chatId,
        `📡 <b>Status Sistem</b>\nApp: ${app}\n\n<b>NOMOR WA:</b>\n${wa}\n\n` +
        `💵 Total omset paid: ${fmtRupiah(rev.t)} (${rev.c})\n💬 Belum dibaca: ${unread.c}\n👤 Total pelanggan (CRM): ${totalCust.c}`);
    } else if (cmd === "/laporan") {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const text = buildReport(db, since, "LAPORAN 24 JAM (PER NOMOR & CABANG)");
      await sendMsg(chatId, text);
    } else if (cmd.startsWith("/balas ")) {
      const m = /^\/balas\s+(\S+)\s+([\s\S]+)$/.exec(cmd);
      if (!m) await sendMsg(chatId, "Format: /balas &lt;conversation_id&gt; &lt;teks balasan&gt;");
      else await deliverReply(chatId, m[1], m[2].trim());
    } else {
      await sendMsg(chatId, "Perintah tidak dikenal. Ketik /start");
    }
  } finally { db.close(); }
}

// ── Main loop ─────────────────────────────────────────────────────────
async function pollUpdates() {
  const st = state();
  const offset = st.offset ?? 0;
  try {
    const res = await fetch(`${API}/getUpdates?timeout=25&offset=${offset}`);
    const j = await res.json().catch(() => null);
    if (!j?.ok || !Array.isArray(j.result)) return;
    for (const u of j.result) {
      st.offset = Math.max(st.offset ?? 0, u.update_id + 1);
      const msg = u.message || u.channel_post || u.edited_message;
      if (!msg) continue;
      const chatId = String(msg.chat?.id ?? "");
      const text = String(msg.text ?? "").trim();
      // 5 Okt 2026: balasan manusia (reply ke notifikasi) → kirim ke pelanggan via API aplikasi.
      if (text && msg.reply_to_message && chatId === ADMIN_CHAT_ID) {
        const map = state().tgMap || {};
        const convoId = map[String(msg.reply_to_message.message_id)];
        if (convoId) { await deliverReply(chatId, convoId, text); continue; }
        await sendMsg(chatId, "⚠️ Pesan ini tidak terhubung ke percakapan mana pun (kedaluwarsa). Pakai: /balas &lt;conversation_id&gt; &lt;teks&gt;");
        continue;
      }
      if (text) await handleCommand(chatId, text);
    }
    saveState({ offset: st.offset });
  } catch (e) { log("getUpdates err:", e.message); }
}

// ── 28 Okt 2026: polling bot istri — daftar chat id saat /start ───────────
async function pollUpdatesWife() {
  if (!API2) return;
  const st = state();
  const offset = st.wifeOffset ?? 0;
  try {
    const res = await fetch(`${API2}/getUpdates?timeout=25&offset=${offset}`);
    const j = await res.json().catch(() => null);
    if (!j?.ok || !Array.isArray(j.result)) return;
    for (const u of j.result) {
      st.wifeOffset = Math.max(st.wifeOffset ?? 0, u.update_id + 1);
      log("wife-bot update:", String(u.update_id), "| jenis:", Object.keys(u).filter((k) => k !== "update_id").join(","));
      // Bot dimasukkan ke grup → keluar otomatis (alert istri khusus DM pribadi).
      const mcm = u.my_chat_member;
      if (mcm && mcm.chat && String(mcm.chat.type) !== "private" && mcm.new_chat_member?.status === "member") {
        await tgW("leaveChat", { chat_id: mcm.chat.id });
        await sendMsg(ADMIN_CHAT_ID, `⚠️ @my_ikiko_bot dimasukkan ke grup "${String(mcm.chat.title || "")}" dan otomatis keluar. Alert istri hanya lewat DM pribadi.`);
        continue;
      }
      const msg = u.message || u.edited_message;
      if (!msg) continue;
      const chatId = String(msg.chat?.id ?? "");
      const text = String(msg.text ?? "").trim();
      const isPrivate = String(msg.chat?.type) === "private";
      log("wife-bot pesan:", chatId, "| private:", isPrivate, "| teks:", JSON.stringify(text.slice(0, 40)));
      if (chatId === wifeChatId) {
        if (text.startsWith("/start") || !text) await sendWife("✅ <b>Alert iKARAL aktif.</b>\nAnda menerima notifikasi percakapan, transaksi, service & komplain pelanggan marketing.ikaral.id.");
        else await sendWife("📨 Bot ini khusus menerima alert otomatis iKARAL. Untuk membalas pelanggan, hubungi Kapten.");
      } else if (!wifeChatId && isPrivate) {
        // Terima /start ATAU pesan apa pun (istri sering mengetik alih-alih menekan START).
        wifeChatId = chatId;
        saveState({ wifeChatId: chatId });
        const nama = `${String(msg.from?.first_name || "")} ${String(msg.from?.last_name || "")}`.trim() || "(tanpa nama)";
        await sendWife("✅ <b>Alert iKARAL aktif.</b>\nAnda menerima notifikasi percakapan, transaksi, service & komplain pelanggan marketing.ikaral.id.");
        await sendMsg(ADMIN_CHAT_ID, `👩 <b>Alert istri TERDAFTAR</b>\nChat ID: <code>${chatId}</code>\nNama: ${nama}\nBila ini BUKAN istri Kapten, segera laporkan ke King untuk reset.`);
        log("istri terdaftar:", chatId, nama);
      } else if (!wifeChatId && !isPrivate) {
        await tgW("sendMessage", { chat_id: chatId, text: "🚫 Alert istri khusus chat pribadi (DM). Buka @my_ikiko_bot di DM lalu kirim pesan apa pun." });
      } else {
        await tgW("sendMessage", { chat_id: chatId, text: "🚫 Bot ini khusus internal iKARAL." });
      }
    }
    saveState({ wifeOffset: st.wifeOffset });
  } catch (e) { log("getUpdates(wife) err:", e.message); }
}

async function main() {
  wifeChatId = String(process.env.WIFE_CHAT_ID || state().wifeChatId || "");
  log("Bot monitoring START — admin:", ADMIN_CHAT_ID, "| istri:", wifeChatId || "(belum /start)", "| db:", DB_PATH);
  const wifeLine = wifeChatId
    ? `\n👩 Alert istri: AKTIF (chat <code>${wifeChatId}</code>)`
    : "\n👩 Alert istri: menunggu /start di @my_ikiko_bot";
  await sendMsg(ADMIN_CHAT_ID, "🤖 <b>Bot monitoring marketing.ikaral.id AKTIF</b>\nLaporan kini per NOMOR & CABANG. Perintah: /status, /laporan" + wifeLine);
  setInterval(pollEvents, 20000);
  setInterval(checkDeviceDown, 60000);
  setInterval(dailyReport, 60000);
  setInterval(weeklyReport, 60000);
  setInterval(pollIgInbox, 20000);
  setInterval(pollIgHandoff, 20000);
  pollEvents().catch(() => {});
  checkDeviceDown().catch(() => {});
  dailyReport().catch(() => {});
  weeklyReport().catch(() => {});
  pollIgInbox().catch(() => {});
  pollIgHandoff().catch(() => {});
  pollUpdatesWife().catch(() => {});
  (async function loop() { while (true) { await pollUpdates(); } })();
  (async function loopWife() { while (true) { await pollUpdatesWife(); } })();
}

if (require.main === module) {
  main().catch((e) => { console.error("fatal:", e); process.exit(1); });
}

// Export untuk pengujian (di-require oleh skrip test, tidak mengubah perilaku service).
module.exports = { buildReport, windowStats, deviceMap, renderSection, nowWita, mintToken, appSend, channelInfo, stripLeadingEmoji };
