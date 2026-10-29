#!/usr/bin/env node
/**
 * iKARAL — Bridge Instagram DM (uji: klon /root/marketing-ikaral-ig, VPS 72)
 * Tugas:
 *   1) Polling DM Instagram (@ikaral_appleservicepalu) via Graph API
 *   2) Upsert device IG + customer + conversation + message ke DB app
 *      → otomatis TAMPIL di halaman /inbox (filter device "IG @ikaral...")
 *   3) (opsional) Teruskan ke agent gateway → balasan (hanya bila SEND=true)
 * Media: gambar/file dari customer diunduh ke .data/message-media (CDN IG kadaluarsa)
 *
 * Jalankan: node ig-bridge.mjs   (env dari .data/ig-bridge.env)
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ROOT = lokasi deploy app; bisa di-override via env IKARAL_APP_ROOT.
// Default: folder tempat file ini berada (jalan di klon uji VPS 72 MAUPUN produksi VPS 76).
const ROOT = process.env.IKARAL_APP_ROOT || path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(ROOT, ".data", "ikaral.db");
const MEDIA_DIR = path.join(ROOT, ".data", "message-media");
// Multi-akun (29 Okt 2026): file state/log per akun agar antar-instance tidak saling timpa.
const STATE_FILE = process.env.IG_STATE_FILE || path.join(ROOT, ".data", "ig-bridge-state.json");
const DRAFT_LOG = process.env.IG_LOG_FILE || path.join(ROOT, ".data", "ig-bridge.log");

// Sumber token TUNGGAL: IG_ACCESS_TOKEN (.env). IG_TOKEN lama tetap didukung sebagai fallback.
const IG_TOKEN = process.env.IG_ACCESS_TOKEN || process.env.IG_TOKEN || "";
const IG_USER_ID = process.env.IG_USER_ID || "";
const OUR_IG_PARTICIPANT_ID = process.env.OUR_IG_PARTICIPANT_ID || "";
const OUR_IG_USERNAME = process.env.OUR_IG_USERNAME || "ikaral_appleservicepalu";
const IG_DEVICE_ID = process.env.IG_DEVICE_ID || "dev_ig_applepalu";
const POLL_MS = Number(process.env.POLL_MS || 30000);
const SEND = String(process.env.SEND || "false") === "true"; // dry-run default
const BASE = process.env.IG_BASE || "https://graph.instagram.com";
// Jalur daftar percakapan: token IG user-scoped → /me/conversations;
// token page FB → /{IG_USER_ID}/conversations (multi-akun, 29 Okt 2026).
const IG_CONVERSATIONS_PATH = process.env.IG_CONVERSATIONS_PATH || "/me/conversations";
const STORE = process.env.IG_STORE || "Palu";

const log = (...a) => {
  const line = `[${new Date().toISOString()}] ${a.join(" ")}`;
  console.log(line);
  try { fs.appendFileSync(DRAFT_LOG, line + "\n"); } catch {}
};

const db = new DatabaseSync(DB_PATH);
// busy_timeout HARUS lebih dahulu: PRAGMA journal_mode butuh lock tulis.
db.exec("PRAGMA busy_timeout=15000;");
db.exec("PRAGMA journal_mode=WAL;");
db.exec("PRAGMA synchronous=NORMAL;");

const nowIso = () => new Date().toISOString();
const loadState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { return {}; } };
const saveState = (s) => fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 0));

async function igGet(url) {
  const u = url.includes("?") ? `${url}&access_token=${encodeURIComponent(IG_TOKEN)}` : `${url}?access_token=${encodeURIComponent(IG_TOKEN)}`;
  const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
  return r.json();
}
async function igPost(pathname, payload) {
  const r = await fetch(`${BASE}${pathname}?access_token=${encodeURIComponent(IG_TOKEN)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  return r.json();
}

/** Daftarkan device IG di tabel devices supaya /inbox menampilkan filter terpisah. */
function upsertIgDevice() {
  const t = nowIso();
  const devName = `IG @${OUR_IG_USERNAME}`;
  const row = db.prepare("SELECT id FROM devices WHERE id = ?").get(IG_DEVICE_ID);
  if (!row) {
    db.prepare(`INSERT INTO devices (id,name,number,status,battery,last_seen,connection_type,paired,store)
                VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(IG_DEVICE_ID, devName, IG_USER_ID, "connected", 100, t, "instagram", 1, STORE);
    log("device IG terdaftar:", IG_DEVICE_ID, devName);
  } else {
    db.prepare("UPDATE devices SET name=?, status='connected', last_seen=?, battery=100 WHERE id=?").run(devName, t, IG_DEVICE_ID);
  }
}

function upsertCustomer(id, username, waReal) {
  const row = db.prepare("SELECT id FROM customers WHERE id = ?").get(id);
  const t = nowIso();
  if (!row) {
    db.prepare(`INSERT INTO customers (id,name,phone,wa,source,last_activity,created_at,device_id,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?)`).run(id, username, "", waReal, "instagram", t, t, IG_DEVICE_ID, t);
  } else {
    db.prepare("UPDATE customers SET wa=?, last_activity=?, updated_at=? WHERE id=?").run(waReal, t, t, id);
  }
}

function upsertConversation(convId, customerId) {
  const row = db.prepare("SELECT id FROM conversations WHERE id = ?").get(convId);
  if (!row) {
    db.prepare(`INSERT INTO conversations (id,customer_id,last_message,last_message_at,unread,status,device_id,handoff,tags)
                VALUES (?,?,?,?,?,?,?,?,?)`).run(convId, customerId, "", nowIso(), 0, "unread", IG_DEVICE_ID, 0, "[]");
  }
}

function insertMessage(m) {
  const exists = db.prepare("SELECT id FROM messages WHERE id = ?").get(m.id);
  if (exists) return false;
  db.prepare(`INSERT INTO messages (id,conversation_id,direction,body,sender,kind,created_at,agent_id,device_id,media_path,media_mime,media_name,media_size,media_error)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    m.id, m.conversationId, m.direction, m.body, m.sender, m.kind, m.createdAt,
    m.agentId ?? null, m.deviceId ?? IG_DEVICE_ID, m.mediaPath ?? "", m.mediaMime ?? "",
    m.mediaName ?? "", m.mediaSize ?? 0, m.mediaError ?? "");
  db.prepare("UPDATE conversations SET last_message=?, last_message_at=?, unread=unread+? WHERE id=?")
    .run((m.body || "").slice(0, 200), m.createdAt, m.direction === "in" ? 1 : 0, m.conversationId);
  return true;
}

async function saveMedia(msgId, attachments) {
  for (const a of attachments || []) {
    const type = String(a?.type || "").toLowerCase();
    const url = a?.payload?.url || a?.image_data?.url || a?.video_data?.url || a?.file_data?.url || a?.url;
    if (!url) continue;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      const buf = Buffer.from(await r.arrayBuffer());
      const mime = r.headers.get("content-type") || (type === "image" ? "image/jpeg" : "application/octet-stream");
      const isImg = mime.startsWith("image/");
      const ext = (mime.split("/")[1] || "bin").split(";")[0].replace(/[^a-z0-9]/gi, "").slice(0, 10) || "bin";
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
      const fn = `${msgId}.${ext}`;
      fs.writeFileSync(path.join(MEDIA_DIR, fn), buf, { mode: 0o600 });
      return { kind: isImg ? "image" : "document", mediaPath: fn, mediaMime: mime, mediaName: a?.name || `${type || "lampiran"}.${ext}`, mediaSize: buf.length };
    } catch (e) {
      return { kind: type === "image" ? "image" : "document", mediaError: String(e).slice(0, 120) };
    }
  }
  return null;
}

async function pollOnce() {
  const state = loadState();
  const convs = await igGet(`${BASE}${IG_CONVERSATIONS_PATH}?platform=instagram&fields=id,updated_time,participants&limit=50`);
  if (convs?.error) { log("ERR conversations:", JSON.stringify(convs.error).slice(0, 200)); return; }
  const list = convs?.data || [];
  log(`poll: ${list.length} percakapan IG (${list.filter((c) => !state[c.id] || state[c.id] !== c.updated_time).length} baru/berubah)`);
  for (const c of list) {
    if (state[c.id] && state[c.id] === c.updated_time) continue; // belum berubah
    const detail = await igGet(`${BASE}/${c.id}?fields=participants,messages{id,created_time,from,to,message,attachments}`);
    if (detail?.error) { log("ERR conv", c.id, JSON.stringify(detail.error).slice(0, 160)); continue; }
    const part = detail?.participants?.data || [];
    const other = part.find((p) => String(p.id) !== String(OUR_IG_PARTICIPANT_ID) && String(p.username) !== String(OUR_IG_USERNAME)) || part[0] || {};
    const ourId = String((part.find((p) => String(p.id) === String(OUR_IG_PARTICIPANT_ID) || String(p.username) === String(OUR_IG_USERNAME)) || {}).id || IG_USER_ID);
    const username = other.username || other.name || other.id || "unknown";
    const custId = `igc_${other.id}`;
    const convId = `igconv_${other.id}`;
    upsertCustomer(custId, username, String(other.id));
    upsertConversation(convId, custId);
    // (1) Siapkan data + unduh media DI LUAR transaksi DB.
    //     Perbaikan: sebelumnya unduh media ada DI DALAM BEGIN..COMMIT → menahan
    //     write-lock SQLite s/d 60 dtk/lampiran → pemicu "database is locked".
    const msgs = (detail?.messages?.data || []).slice().sort((a, b) => String(a.created_time).localeCompare(String(b.created_time)));
    const prepared = [];
    for (const m of msgs) {
      const fromId = String(m.from?.id || "");
      const isIn = fromId !== ourId;
      const mid = `igm_${m.id}`;
      if (db.prepare("SELECT id FROM messages WHERE id = ?").get(mid)) continue; // sudah ada → jangan unduh ulang
      const txt = String(m.message || "").trim();
      let media = null;
      if (m.attachments?.data?.length) media = await saveMedia(mid, m.attachments.data);
      const created = m.created_time ? new Date(m.created_time).toISOString() : nowIso();
      // 2 Okt 2026 (B2): echo balasan KITA yang sudah dicatat pengirimnya
      // (ig-autoreply simpan msg_igauto_* setelah kirim; Meta kirim echo lagi di
      // poll berikutnya) → sebelumnya tampil dobel di inbox. Lewati bila sudah ada
      // pesan 'out' dengan isi sama dalam ±2 menit.
      if (!isIn) {
        const echoDup = db.prepare(
          `SELECT id FROM messages WHERE conversation_id=? AND direction='out' AND body=? AND ABS(julianday(created_at)-julianday(?))*86400 < 120`
        ).get(convId, txt, created);
        if (echoDup) continue;
      }
      prepared.push({
        id: mid, conversationId: convId, direction: isIn ? "in" : "out",
        body: txt || (media?.kind === "image" ? "📷 Foto" : media?.kind === "document" ? "📎 Lampiran" : ""),
        sender: isIn ? username : "ikaral_appleservicepalu",
        kind: media?.kind && !txt ? media.kind : (media ? media.kind : "text"),
        createdAt: created, deviceId: IG_DEVICE_ID,
        mediaPath: media?.mediaPath, mediaMime: media?.mediaMime, mediaName: media?.mediaName,
        mediaSize: media?.mediaSize, mediaError: media?.mediaError,
      });
    }
    // (2) Tulis cepat dalam transaksi — tanpa operasi jaringan di dalamnya.
    if (prepared.length) {
      db.exec("BEGIN");
      try {
        for (const p of prepared) {
          if (insertMessage(p)) {
            log(`MSG ${p.direction === "in" ? "IN " : "OUT"} @${p.sender}: ${(p.body || "[media]").slice(0, 80)}`);
          }
        }
        db.exec("COMMIT");
      } catch (e) {
        try { db.exec("ROLLBACK"); } catch {}
        throw e;
      }
    }
    state[c.id] = c.updated_time;
  }
  saveState(state);
}

log(`bridge start | device=${IG_DEVICE_ID} poll=${POLL_MS}ms SEND=${SEND}`);
if (!IG_TOKEN) { log("FATAL: IG_TOKEN kosong"); process.exit(1); }
if (!IG_USER_ID) { log("FATAL: IG_USER_ID kosong"); process.exit(1); }
upsertIgDevice();
for (;;) {
  try { await pollOnce(); } catch (e) { log("ERR poll:", String(e).slice(0, 200)); }
  await new Promise((r) => setTimeout(r, POLL_MS));
}
