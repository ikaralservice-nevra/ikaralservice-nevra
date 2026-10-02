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

const BOT_TOKEN = process.env.BOT_TOKEN || "";
const ADMIN_CHAT_ID = String(process.env.ADMIN_CHAT_ID || "");
const APP_DIR = process.env.APP_DIR || "/opt/marketing-ikaral";
const DB_PATH = path.join(APP_DIR, ".data", "ikaral.db");
const STATE_FILE = path.join(__dirname, ".bot-state.json");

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
const IMPORTANT_TYPES = new Set([
  "login_fail",
  "handoff",
  "order_paid",
  "lead_hot",
  "order_big",
  "rude_words",
  "spam_attempt",
  "command_attempt",
  "angry_customer",
  "want_human",
  "disappointed",
  "ai_no_response",
  "new_incoming",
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
      const icon = {
        login: "✅", login_fail: "🚨", order_paid: "💵", handoff: "🫂",
        lead_hot: "🔥", order_big: "💰", order_created: "🛒", product_missing: "🔍",
        rude_words: "🤬", spam_attempt: "🚫", command_attempt: "🧨",
        angry_customer: "😡", want_human: "👤", disappointed: "😞",
        ai_no_response: "🤖",
        new_incoming: "📥",
      }[String(r.type)] ?? "📌";
      // 31 Agu 2026: sebut cabang + nomor pada notifikasi event (jika payload punya deviceId).
      const di = deviceInfoOf(db, devById, String(r.payload ?? "{}"));
      const cabangLine = di ? `\n🏪 ${di.cabang} · +${di.number}` : "";
      const text = `${icon} <b>${String(r.title)}</b>\n${String(r.detail || "")}${cabangLine}\n🕐 ${String(r.created_at)}`;
      const ok = await sendMsg(ADMIN_CHAT_ID, text);
      db.prepare(`UPDATE monitor_events SET sent_at = ? WHERE id = ?`).run(
        ok ? new Date().toISOString() : new Date(Date.now() - 60 * 1000).toISOString(),
        String(r.id)
      );
      if (ok) log("event terkirim:", String(r.type));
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
          const ok = await sendMsg(
            ADMIN_CHAT_ID,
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
        "/resume — aktifkan kembali alarm device down");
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
      if (msg?.text) await handleCommand(String(msg.chat?.id), String(msg.text));
    }
    saveState({ offset: st.offset });
  } catch (e) { log("getUpdates err:", e.message); }
}

async function main() {
  log("Bot monitoring START — admin:", ADMIN_CHAT_ID, "| db:", DB_PATH);
  await sendMsg(ADMIN_CHAT_ID, "🤖 <b>Bot monitoring marketing.ikaral.id AKTIF</b>\nLaporan kini per NOMOR & CABANG. Perintah: /status, /laporan");
  setInterval(pollEvents, 20000);
  setInterval(checkDeviceDown, 60000);
  setInterval(dailyReport, 60000);
  setInterval(weeklyReport, 60000);
  pollEvents().catch(() => {});
  checkDeviceDown().catch(() => {});
  dailyReport().catch(() => {});
  weeklyReport().catch(() => {});
  (async function loop() { while (true) { await pollUpdates(); } })();
}

if (require.main === module) {
  main().catch((e) => { console.error("fatal:", e); process.exit(1); });
}

// Export untuk pengujian (di-require oleh skrip test, tidak mengubah perilaku service).
module.exports = { buildReport, windowStats, deviceMap, renderSection, nowWita };
