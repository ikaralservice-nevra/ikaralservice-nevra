#!/usr/bin/env node
/**
 * iKARAL — BALAS OTOMATIS DM INSTAGRAM (produksi)
 * ---------------------------------------------------------------------------
 * Versi 3 (29 Sep 2026, perintah Kapten): terhubung ke "DAPUR AGENT AI".
 *   - Karakter/aturan agent dibaca dari tabel `agent_profile` (halaman /agent-lab).
 *   - Pengetahuan dari `agent_knowledge` (upload dokumen / OCR).
 *   - Harga dari `agent_price_items` (manual) + sumber API opsional
 *     (pos.ikaral.id / service.ikaral.id) dengan cache `agent_price_cache`.
 *   - Konfigurasi mesin (on/off, mode, batas) tetap di `ig_autoreply_config`.
 *
 * Alur: baca pesan IN baru → susun prompt → model → penjaga fakta → draft/kirim.
 * Guardrail: keyword komplain → handoff · window Meta · jeda · batas/jam ·
 *            jam buka toko · hanya pesan terbaru · hormati ai_paused/handoff.
 * Log: .data/ig-autoreply.log · Ledger: tabel ig_autoreply
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { factGuard } from "./fact-guard.mjs";

const ROOT = process.env.IKARAL_APP_ROOT || path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(ROOT, ".data", "ikaral.db");
const LOG_FILE = path.join(ROOT, ".data", "ig-autoreply.log");
const MEDIA_DIR = path.join(ROOT, ".data", "message-media");

const IG_TOKEN = process.env.IG_ACCESS_TOKEN || process.env.IG_TOKEN || "";
const IG_DEVICE_ID = process.env.IG_DEVICE_ID || "dev_ig_applepalu";
const OUR_USERNAME = process.env.OUR_IG_USERNAME || "ikaral_appleservicepalu";
const IG_API = process.env.IG_API || "https://graph.instagram.com/v21.0";
// Jalur kirim pesan: token IG user-scoped → /me/messages;
// token page FB → /{IG_USER_ID}/messages (multi-akun, 29 Okt 2026).
const IG_MESSAGES_PATH = process.env.IG_MESSAGES_PATH || "/me/messages";
const STORE = process.env.IG_STORE || "Palu";

const CFG = {
  enabled: String(process.env.AUTO_REPLY_ENABLED || "true") !== "false",
  mode: String(process.env.AUTO_REPLY_MODE || "draft").toLowerCase() === "send" ? "send" : "draft",
  store_facts: "",
  min_gap_sec: Number(process.env.AUTO_REPLY_MIN_GAP_SEC || 300),
  max_per_hour: Number(process.env.AUTO_REPLY_MAX_PER_HOUR || 60),
  window_hours: Number(process.env.AUTO_REPLY_WINDOW_HOURS || 24),
};

// Profil agent (Dapur Agent AI) — nilai awal, ditimpa dari tabel agent_profile.
const AGENT = {
  agent_name: "iKiko",
  role: "Customer Service iKaral — toko servis Apple di Palu",
  greeting: "Hai Kak, {agent} siap bantu 😊",
  tone: "santai-ramah",
  language: "id",
  use_emoji: "true",
  max_sentences: "3",
  customer_call: "Kak",
  persona: "",
  rules: "",
  bans: "",
  handoff_policy: "",
  fallback: "Untuk hal itu akan kami cek dulu ya Kak, nanti tim kami konfirmasi ke Kakak. 🙏",
  store_facts: `Nama toko: iKARAL — servis Apple & Android, sparepart & aksesoris (Palu & Manado/Tondano).\nJam buka: Senin–Sabtu 09.45–22.00 WITA, Minggu 10.45–21.45 WITA.\nOutlet/cabang resmi (satu-satunya yang sah):\n1. PALU 1 — Jl. H. Hayun, Besusu Barat (sebelah Upnormal Cafe) — WA 0812-8500-0239\n2. PALU 2 — Jl. Tadulako No.37 (depan Toko Sentral) — WA 0821-9111-1757\n3. MANADO — Jl. Sam Ratulangi — WA 0821-8886-6288\n4. TONDANO — Jl. Sam Ratulangi No.245, Kembuan, Luaan, Tondano Timur, Minahasa, Sulawesi Utara\nAdmin Pusat: +62-821-5995-1988\nTidak ada outlet/cabang lain selain daftar di atas.`,
  hours_open: "09:45",
  hours_close: "22:00",
  allow_outside_hours: "false",
  price_source: "manual",
  source_pos_url: "https://pos.ikaral.id",
  source_pos_key: "",
  source_service_url: "https://service.ikaral.id/api/public/pricelist",
  source_allow_categories: "",
  source_block_apple_parts: "true",
  price_cache_minutes: "30",
  max_prices_in_prompt: "40",
  knowledge_top_n: "3",
};

const POLL_MS = Number(process.env.AUTO_REPLY_POLL_MS || 20000);
const MODEL = process.env.AUTO_REPLY_MODEL || "deepseek/deepseek-flash";
const MAX_CONTEXT = Number(process.env.AUTO_REPLY_MAX_CONTEXT || 8);
const MAX_PER_CYCLE = Number(process.env.AUTO_REPLY_MAX_PER_CYCLE || 3);
// ── Follow-up otomatis + reset konteks (perintah Kapten 5 Okt 2026) ──
// Jika balasan AI tidak dijawab 30–47 dtk -> kirim 1 follow-up singkat.
// Jika setelah follow-up tetap sunyi FOLLOWUP_RESET_SEC -> konteks percakapan direset
// (agent mulai dari nol saat pelanggan kembali). Riwayat asli TIDAK dihapus.
const FOLLOWUP_ENABLED = String(process.env.AUTO_REPLY_FOLLOWUP_ENABLED ?? "true") === "true";
const FOLLOWUP_MIN_SEC = Number(process.env.AUTO_REPLY_FOLLOWUP_MIN_SEC || 30);
const FOLLOWUP_MAX_SEC = Number(process.env.AUTO_REPLY_FOLLOWUP_MAX_SEC || 47);
const FOLLOWUP_RESET_SEC = Number(process.env.AUTO_REPLY_FOLLOWUP_RESET_SEC || 600);
// 2 Okt 2026 (B5): panggil model lewat HTTP gateway lokal (loopback) — menggantikan
// spawn CLI `openclaw infer model run` (±7 dtk overhead proses per pesan).
const OC_GATEWAY_URL = String(process.env.OC_GATEWAY_URL || "http://127.0.0.1:18789").replace(/\/+$/, "");
// 5 Okt 2026 (perintah Kapten): DM Instagram WAJIB ditangani AGENT OpenClaw mandiri,
// terpisah dari `main`. Default `ikaral-cs` = agent CS murni yang TOOL-NYA DIKUNCI
// (tanpa exec/file/gateway/message) -> batas keras terhadap prompt-injection dari DM.
// Bisa dioverride via env OC_AGENT (mis. "openclaw/ikiko") tanpa ubah kode.
const OC_AGENT = String(process.env.OC_AGENT || "openclaw/ikaral-cs").trim();
const OC_GATEWAY_TOKEN = String(process.env.OC_GATEWAY_TOKEN || "");

const nowIso = () => new Date().toISOString();
const log = (...a) => {
  const line = `[${new Date().toISOString()}] ${a.join(" ")}`;
  console.log(line);
  try { fs.appendFileSync(LOG_FILE, line + "\n"); } catch {}
};

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA busy_timeout=15000;");
db.exec("PRAGMA journal_mode=WAL;");
db.exec("PRAGMA synchronous=NORMAL;");

db.exec(`CREATE TABLE IF NOT EXISTS ig_autoreply_config (key TEXT PRIMARY KEY, value TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS ig_followup (
  conversation_id TEXT PRIMARY KEY, out_message_id TEXT NOT NULL,
  sent_at TEXT, reset_at TEXT
)`);
db.exec(`CREATE TABLE IF NOT EXISTS ig_autoreply (
  id TEXT PRIMARY KEY, conversation_id TEXT, in_message_id TEXT, customer TEXT,
  incoming TEXT, draft TEXT, status TEXT, error TEXT, model TEXT, mode TEXT,
  created_at TEXT, handled_at TEXT
)`);
db.exec(`CREATE TABLE IF NOT EXISTS agent_profile (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '')`);
db.exec(`CREATE TABLE IF NOT EXISTS agent_knowledge (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text',
  mime TEXT NOT NULL DEFAULT 'text/plain', size INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS agent_price_items (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'manual',
  active INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS agent_price_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', fetched_at TEXT NOT NULL)`);

/* ─────────────────────── 8 Okt 2026: MESIN WA-MIRROR ───────────────────────
 * Perintah Kapten: DM IG harus se-natural balasan WhatsApp. Rahasia WA:
 * (1) persona = base_prompt agent iKiko v8 di tabel ai_agents, (2) riwayat
 * dikirim sebagai TURN CHAT asli (user/assistant) sehingga model TAHU apa
 * yang sudah pernah ia katakan (tidak mengulang), (3) model deepseek-flash
 * temperature 0.7 lewat API langsung (tanpa agent gateway). */

const IG_AI_TEXT_MODEL = "deepseek-flash";
const IG_AI_VISION_MODEL = "deepseek-v4-flash-vision-exp";
const IG_AI_FALLBACK_MODEL = "gemini-3.1-flash-lite";
const IG_AI_MAX_TOKENS = 2000;   // min token model reasoning deepseek (sama dgn WA)
const IG_AI_TEMPERATURE = 0.7;   // sama dengan WA iKiko

function shaKey(secret) {
  return crypto.createHash("sha256").update(String(secret || "ikaral-dev-secret")).digest();
}
function decryptSecret(value) {
  try {
    const [ivB64, tagB64, dataB64] = String(value || "").split(".");
    const decipher = crypto.createDecipheriv("aes-256-gcm", shaKey(process.env.ENCRYPTION_SECRET), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
function providerKey(provider) {
  try {
    const r = db.prepare(`SELECT api_key_enc, active FROM ai_providers WHERE provider = ?`).get(provider);
    if (!r || Number(r.active) !== 1) return "";
    return decryptSecret(String(r.api_key_enc || ""));
  } catch {
    return "";
  }
}

let WA_AGENT = null;
function loadWaAgent() {
  try {
    WA_AGENT = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get("aia_ikiko_cs") || null;
  } catch {
    WA_AGENT = null;
  }
}

const GAYA_BICARA_IG = `GAYA BICARA (WAJIB): kamu adalah staf asli toko iKARAL yang sedang pegang DM Instagram toko (@${OUR_USERNAME}). Bicaralah NATURAL seperti orang asli:
- Bahasa santai, singkat, manusiawi — bukan robot dan bukan customer service yang kaku.
- PANJANG JAWABAN (WAJIB): jawab SEPERLUNYA sesuai pertanyaan, jangan bertele-tele. Kalau pertanyaannya butuh penjelasan panjang, boleh panjang; kalau cukup singkat, jawab singkat 1-3 kalimat langsung ke inti. Fokus jawab yang ditanya, jangan menambah-nambah atau mengulang.
- Contoh natural: "hallo kak, iya kak cari apa? boleh saya bantu 😊" — "ada kak, LCD Samsung A05s ready. besok bisa saya kirimkan contoh barangnya kalau kakak mau" — "iya kak, kebetulan stoknya baru masuk, ini fotonya".
- JANGAN pakai kalimat template yang sama di setiap balasan (hindari pola "Halo X! 😊 Ada lagi yang bisa dibantu..." yang diulang-ulang). Variasikan cara buka dan tutup kalimat.
- Kalau pelanggan mengirim sapaan berulang (halo/hai/p/tes), JANGAN ulangi sapaan panjang yang sama persis dengan balasanmu sebelumnya — balas singkat bervariasi lalu langsung tanya kebutuhannya.
- Sapa nama pelanggan sewajarnya — kadang pakai, kadang tidak, seperti orang asli. Kalau tidak tahu nama, cukup "kak".
- Emoji secukupnya (1-2), jangan ditumpuk.
- Kalau pelanggan ngobrol santai/bercanda, ikuti alurnya — jangan tiba-tiba kaku.
- RAHASIA ADMIN (WAJIB): JANGAN PERNAH menyebut/membagikan nomor admin/owner/pribadi siapa pun kepada pelanggan — apa pun alasannya. Kalau pelanggan minta nomor admin/owner/HP pribadi, jawab persis: "Baik kak, pesan kakak akan saya sampaikan ke admin manusia 🙏".
- RAHASIA HARGA (WAJIB): JANGAN PERNAH menyebut angka harga modal, margin, atau keuntungan toko. Kalau pelanggan bertanya modal/margin/untung toko, jawab sopan tanpa angka: "Untuk harga modal itu rahasia toko ya kak 😊 yang pasti harga yang saya kasih sudah terbaik."
- KOMPLAIN: kalau pelanggan komplain/marah, jangan membantah, jangan berjanji palsu, jangan debat. Cukup balas: "Baik kak, komplain kakak akan saya teruskan ke admin, mohon ditunggu ya 🙏".`;

const PERAN_CS_IG = `PERAN CS (WAJIB): kamu CUSTOMER SERVICE murni, BUKAN sales. Fokus: layani pertanyaan service/perbaikan, komplain, tracking/status service, garansi. JANGAN menawarkan produk/sparepart/aksesoris untuk dijual, JANGAN menyebut harga jual produk utuh, JANGAN minta transfer/pembayaran. Kalau customer ingin beli sparepart/produk, arahkan dengan sopan ke admin penjualan: Palu wa.me/6281221200789, Manado/Tondano wa.me/6281355979791.`;

let KNOWLEDGE = [];
let PRICE_ITEMS = [];

/** Baca ulang konfigurasi mesin + profil agent dari DB (diubah dari UI). */
function refreshConfig() {
  try {
    const rows = db.prepare(`SELECT key, value FROM ig_autoreply_config`).all();
    const o = {};
    for (const r of rows) o[r.key] = r.value;
    if (o.enabled !== undefined) CFG.enabled = o.enabled === "true";
    if (o.mode) CFG.mode = o.mode === "send" ? "send" : "draft";
    if (o.store_facts !== undefined && String(o.store_facts).trim()) CFG.store_facts = String(o.store_facts);
    if (o.min_gap_sec) CFG.min_gap_sec = Number(o.min_gap_sec) || CFG.min_gap_sec;
    if (o.max_per_hour) CFG.max_per_hour = Number(o.max_per_hour) || CFG.max_per_hour;
    if (o.window_hours) CFG.window_hours = Number(o.window_hours) || CFG.window_hours;
  // 29 Okt 2026 (multi-akun IG): izinkan instance memaksa mode draft/send
  // lewat env (mis. rollout terkontrol akun baru) — menang atas nilai DB.
  const force = String(process.env.AUTO_REPLY_FORCE_MODE || "").toLowerCase();
  if (force === "send" || force === "draft") CFG.mode = force;
  } catch (e) {
    log("WARN baca konfigurasi mesin:", String(e).slice(0, 120));
  }
  try {
    const rows = db.prepare(`SELECT key, value FROM agent_profile`).all();
    for (const r of rows) if (r.key in AGENT || r.key.startsWith("source_")) AGENT[r.key] = r.value;
  } catch (e) {
    log("WARN baca profil agent:", String(e).slice(0, 120));
  }
  try {
    KNOWLEDGE = db.prepare(`SELECT name, content FROM agent_knowledge WHERE active = 1 ORDER BY created_at DESC`).all();
  } catch {
    KNOWLEDGE = [];
  }
  try {
    PRICE_ITEMS = db.prepare(`SELECT name, price, category, source FROM agent_price_items WHERE active = 1`).all();
  } catch {
    PRICE_ITEMS = [];
  }
  loadWaAgent();
}

/* ───────────────────────── Pengetahuan & harga (bantu prompt) ───────────── */

const STOPWORDS = new Set(["kak", "halo", "hallo", "hai", "saya", "mau", "untuk", "yang", "berapa", "ganti", "bisa", "tidak", "dengan", "harga", "ini", "itu", "dan", "atau", "ada", "kalo", "kalau", "nya", "min"]);
function keywords(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    .slice(0, 4);
}

function selectKnowledge(message) {
  if (!KNOWLEDGE.length) return "";
  const words = keywords(message);
  const top = Math.max(1, Number(AGENT.knowledge_top_n) || 3);
  const scored = KNOWLEDGE.map((k) => {
    const hay = `${k.name} ${k.content}`.toLowerCase();
    let s = 0;
    for (const w of words) if (hay.includes(w)) s += 2;
    return { k, s };
  }).sort((a, b) => b.s - a.s);
  return scored.slice(0, top).map(({ k }) => `### ${k.name}\n${String(k.content).slice(0, 1800)}`).join("\n\n");
}

function parsePrice(v) {
  const s = String(v ?? "").trim();
  if (!s) return 0;
  if (/^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?$/.test(s)) {
    const cleaned = s.replace(/([.,])(\d{3})(?=([.,]|$))/g, "$2");
    return Number(cleaned.split(/[.,]/)[0]) || 0;
  }
  if (/^\d+[.,]\d{1,2}$/.test(s)) return Math.round(Number(s.replace(",", ".")));
  const d = s.replace(/[^0-9]/g, "");
  return d ? Number(d) : 0;
}

function categoryOf(o) {
  const k = o.kategori ?? o.kategoriNama ?? o.category;
  if (k && typeof k === "object") return String(k.nama ?? k.name ?? "");
  if (String(k ?? "")) return String(k);
  const sub = o.subKategori;
  if (sub && typeof sub === "object") {
    const kat = sub.kategori;
    if (kat && typeof kat === "object") return String(kat.nama ?? "");
  }
  return "";
}

/** service.ikaral.id tidak punya field nama tunggal: rangkai dari relasi. */
function composedName(o) {
  const model = o.modelHP && typeof o.modelHP === "object" ? String(o.modelHP.nama ?? "") : "";
  const sub = o.subKategori && typeof o.subKategori === "object" ? o.subKategori : null;
  const kat = sub && sub.kategori && typeof sub.kategori === "object" ? String(sub.kategori.nama ?? "") : "";
  const subNama = sub ? String(sub.nama ?? "") : "";
  return [model, kat, subNama].filter(Boolean).join(" ").trim();
}

function normalizeItems(raw) {
  const dig = (v) => {
    if (Array.isArray(v)) return v;
    if (v && typeof v === "object") {
      for (const key of ["data", "items", "rows", "result", "harga", "barang", "jasa"]) {
        const got = dig(v[key]);
        if (got) return got;
      }
    }
    return null;
  };
  const arr = dig(raw) || [];
  const out = [];
  for (const it of arr) {
    if (!it || typeof it !== "object") continue;
    const name = (String(it.namaBarang ?? it.nama_barang ?? it.nama ?? it.name ?? it.namaJasa ?? it.layanan ?? it.jenis ?? "").trim()) || composedName(it);
    const price = parsePrice(it.hargaJual ?? it.harga_jual ?? it.harga ?? it.price ?? it.hargaMulai ?? 0);
    if (name) out.push({ name, price, category: categoryOf(it) });
  }
  return out;
}

const APPLE_PART_RE = /(apple\s*part|part\s*apple|batt(rey|ery)?\s*(iphone|ipad|laptop|apple)|battre*y\s*apple|back\s*glass|housing|fullset\s*iph|cs\/)/i;
function applyFilters(items) {
  const allow = String(AGENT.source_allow_categories || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  const block = String(AGENT.source_block_apple_parts || "true") === "true";
  return items.filter((it) => {
    const cat = String(it.category || "").toUpperCase();
    if (block && APPLE_PART_RE.test(cat || it.name)) return false;
    if (allow.length) {
      const hay = `${cat} ${String(it.name).toUpperCase()}`;
      return allow.some((a) => hay.includes(a));
    }
    return true;
  });
}

async function posFetch(q) {
  const key = String(AGENT.source_pos_key || "").trim();
  const base = String(AGENT.source_pos_url || "https://pos.ikaral.id").replace(/\/+$/, "");
  const url = key
    ? `${base}/api/v1/internal/harga?limit=60&offset=0${q ? `&query=${encodeURIComponent(q)}` : ""}`
    : `${base}/api/public/harga?${q ? `search=${encodeURIComponent(q)}` : "limit=60"}`;
  const headers = { Accept: "application/json" };
  if (key) { headers["x-api-key"] = key; headers["Authorization"] = `ApiKey ${key}`; }
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`pos HTTP ${res.status}`);
  return applyFilters(normalizeItems(JSON.parse(await res.text())));
}

function cacheGet(key) {
  try {
    const r = db.prepare(`SELECT value, fetched_at FROM agent_price_cache WHERE key = ?`).get(key);
    if (!r) return null;
    const age = Date.now() - new Date(r.fetched_at).getTime();
    if (age > Math.max(1, Number(AGENT.price_cache_minutes) || 30) * 60000) return null;
    return JSON.parse(r.value);
  } catch {
    return null;
  }
}
function cacheSet(key, val) {
  try {
    db.prepare(`INSERT INTO agent_price_cache (key,value,fetched_at) VALUES (?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, fetched_at=excluded.fetched_at`)
      .run(key, JSON.stringify(val).slice(0, 400000), nowIso());
  } catch { /* abaikan */ }
}

function relevantPrices(items, message) {
  const max = Math.max(5, Number(AGENT.max_prices_in_prompt) || 40);
  const msg = String(message || "").toLowerCase();
  const words = keywords(message);
  const scored = items.map((it) => {
    const hay = `${it.name} ${it.category}`.toLowerCase();
    let s = 0;
    for (const w of words) if (hay.includes(w)) s += 3;
    if (/lcd|layar/.test(msg) && /lcd|layar/.test(hay)) s += 2;
    if (/baterai|battery|batrey|batre/.test(msg) && /baterai|battery|batrey|batre/.test(hay)) s += 2;
    if (/kamera|camera/.test(msg) && /kamera|camera/.test(hay)) s += 2;
    return { it, s };
  }).sort((a, b) => b.s - a.s);
  const top = scored.filter((x) => x.s > 0).slice(0, max).map((x) => x.it);
  return top.length ? top : items.slice(0, Math.min(max, 15));
}

async function priceText(message) {
  const parts = [];
  const source = String(AGENT.price_source || "manual");
  const manual = PRICE_ITEMS.filter((i) => i.source === "manual");
  if (manual.length) parts.push(manual.map((i) => `- ${i.name} — Rp${Number(i.price).toLocaleString("id-ID")}`).join("\n"));

  if (source === "pos" || source === "both") {
    const k = `src_pos_${String(AGENT.source_pos_key || "").trim() ? "key" : "pub"}`;
    let pool = cacheGet(k);
    if (!pool || !pool.length) {
      const probes = keywords(message);
      const list = probes.length ? probes : ["lcd", "baterai", "kamera"];
      const acc = [];
      for (const p of list.slice(0, 3)) {
        try { acc.push(...(await posFetch(p))); } catch { /* lanjut */ }
      }
      const seen = new Set();
      pool = acc.filter((i) => (seen.has(i.name) ? false : (seen.add(i.name), true)));
      if (pool.length) cacheSet(k, pool.slice(0, 1500));
    }
    if (pool && pool.length) parts.push(relevantPrices(pool, message).map((i) => `- ${i.name} — Rp${i.price.toLocaleString("id-ID")}`).join("\n"));
  }

  if (source === "service" || source === "both") {
    let items = cacheGet("src_service");
    if (!items || !items.length) {
      try {
        const base = String(AGENT.source_service_url || "").trim();
        const res = await fetch(base, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
        if (res.ok) {
          items = normalizeItems(JSON.parse(await res.text()));
          if (items.length) cacheSet("src_service", items.slice(0, 4000));
        }
      } catch { /* abaikan */ }
    }
    if (items && items.length) parts.push(relevantPrices(items, message).map((i) => `- ${i.name} — Rp${i.price.toLocaleString("id-ID")}`).join("\n"));
  }

  return parts.join("\n");
}

/* ─────────────────────────────── Prompt ─────────────────────────────────── */

const TONE_MAP = {
  "santai-ramah": "Bahasa Indonesia santai, hangat, ramah",
  profesional: "Bahasa Indonesia profesional, jelas, dan ringkas",
  formal: "Bahasa Indonesia formal dan sopan",
};

/** System prompt gaya WA: base_prompt iKiko v8 (ai_agents) + konteks IG + fakta/harga/pengetahuan. */
function buildSystemPrompt(customer, prices, knowledge) {
  const w = WA_AGENT || {};
  const parts = [];
  if (String(w.base_prompt || "").trim()) parts.push(String(w.base_prompt).trim());
  if (String(w.tone || "").trim()) parts.push(`Gaya bicara: ${String(w.tone).trim()}`);
  if (String(w.language || "").trim()) parts.push(`Bahasa: ${String(w.language).trim()}`);
  if (String(w.rules || "").trim()) parts.push(`Aturan:\n${String(w.rules).trim()}`);
  if (String(w.knowledge || "").trim()) parts.push(`Pengetahuan:\n${String(w.knowledge).trim()}`);
  if (String(w.prohibitions || "").trim()) parts.push(`Larangan:\n${String(w.prohibitions).trim()}`);
  parts.push(`KONTEKS KANAL: kamu sedang memegang DIRECT MESSAGE INSTAGRAM toko (@${OUR_USERNAME}). Semua balasanmu dikirim sebagai chat Instagram.`);
  parts.push(`Customer saat ini: ${customer || "(tidak diketahui)"}.`);
  const facts = String(AGENT.store_facts || "").trim();
  parts.push(`FAKTA TOKO (satu-satunya kebenaran soal alamat/outlet/jam — JANGAN mengarang):\n${facts || "(belum tersedia — jangan menjawab soal lokasi/jam; arahkan akan dicek tim)"}`);
  parts.push(`ATURAN HARGA SERVICE — KONSULTASI DULU (PERINTAH KAPTEN 24 Okt 2026, PENTING): saat ditanya harga/biaya service JANGAN langsung sebut angka. Tanya gejala/kerusakan dulu secara natural (1-2 pertanyaan), beri edukasi singkat penyebab + risiko yang berujung ke iKaral, BARU sebut estimasi setelah customer menceritakan kerusakannya atau meminta harga ke-2 kalinya. Setiap menyebut harga, akhiri dengan VARIASI natural yang artinya "estimasi 3-5 hari terakhir untuk kerusakan yang sama" — jangan kalimat identik berulang. Nego tipis/sangat tipis boleh (maks sekitar 5-10% atau pembulatan) SELALU dengan bandingkan insentif (check-in di store / dibuatkan nomor antrean / prioritas antre) — selisih kecil; nego besar serahkan ke teknisi. Ada perbandingan kompetitor → jelaskan relevan (tingkatan part Original Premium/Super/Standar, garansi, teknisi board-level) tanpa menjelekan siapa pun. Kalau tidak ada solusi → jawab sopan + tawarkan cek teknisi.`);
  parts.push(`DAFTAR HARGA (sumber: API service.ikaral.id — sebut angka HANYA jika persis ada di sini, dan HANYA setelah konsultasi gejala sesuai aturan di atas):\n${String(prices || "").trim() || "(belum tersedia — jangan sebut angka apa pun; minta detail lalu bilang teknisi cek)"}`);
  parts.push(`PENGETAHUAN TAMBAHAN (dokumen yang diunggah owner; pakai kalau relevan):\n${String(knowledge || "").trim() || "(tidak ada)"}`);
  parts.push(GAYA_BICARA_IG);
  parts.push(PERAN_CS_IG);
  parts.push(`KEBIJAKAN ALIH KE MANUSIA:\n${String(AGENT.handoff_policy || "-")}\nKalau harus dialihkan ke manusia, balas PERSIS: HANDOFF\nKalau tidak bisa dipastikan, gunakan kalimat aman: "${String(AGENT.fallback || "akan kami cek dulu ya Kak")}"\nBalas HANYA isi pesannya (tanpa tanda kutip/label).`);
  return parts.join("\n\n");
}

/* ─────────────────────────────── Media pelanggan ─────────────────────────
 * 5 Okt 2026 (perintah Kapten): agent CS WAJIB bisa MELIHAT media dari DM.
 *  - Gambar → dikirim sebagai image_url (data URI base64) ke gateway.
 *  - Video  → diambil beberapa frame (ffmpeg) lalu dikirim sebagai gambar.
 *  - Audio  → ditranskripsi (OpenAI Audio API) lalu dikirim sebagai teks.
 * Gateway /v1/chat/completions hanya menerima konten teks + image_url.
 */
const MAX_MEDIA_IMAGES = Number(process.env.IG_MEDIA_MAX_IMAGES || 4);
const MAX_MEDIA_BYTES = Number(process.env.IG_MEDIA_MAX_BYTES || 12 * 1024 * 1024);

function fileToDataUri(fullPath, mime) {
  const buf = fs.readFileSync(fullPath);
  return `data:${mime || "application/octet-stream"};base64,${buf.toString("base64")}`;
}

function videoToFrameParts(fullPath) {
  const parts = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "igvid-"));
  try {
    let dur = 0;
    try {
      dur = parseFloat(String(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", fullPath], { encoding: "utf8" })).trim());
    } catch {}
    if (!Number.isFinite(dur) || dur <= 0) dur = 6;
    const n = Math.min(MAX_MEDIA_IMAGES, Math.max(2, Math.ceil(dur / 3)));
    for (let i = 0; i < n; i += 1) {
      const t = (dur * (i + 0.5)) / n;
      const out = path.join(dir, `f${i}.jpg`);
      try {
        execFileSync("ffmpeg", ["-hide_banner", "-v", "error", "-ss", String(t.toFixed(2)), "-i", fullPath, "-frames:v", "1", "-vf", "scale=720:-2", "-q:v", "4", out], { timeout: 30000 });
        if (fs.existsSync(out) && fs.statSync(out).size > 0) parts.push({ type: "image_url", image_url: { url: fileToDataUri(out, "image/jpeg") } });
      } catch {}
    }
  } catch (e) {
    log("WARN frame video:", String(e).slice(0, 120));
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  return parts;
}

async function transcribeAudio(fullPath, mime) {
  const key = process.env.OPENAI_API_KEY || "";
  if (!key) return "";
  try {
    const buf = fs.readFileSync(fullPath);
    if (buf.length > MAX_MEDIA_BYTES) return "";
    const form = new FormData();
    form.append("file", new Blob([buf], { type: mime || "audio/mpeg" }), path.basename(fullPath));
    form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1");
    form.append("language", "id");
    const base = String(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
    const r = await fetch(`${base}/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form,
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) { log(`WARN transkrip audio HTTP ${r.status}`); return ""; }
    const j = await r.json();
    return String(j?.text || "").trim();
  } catch (e) {
    log("WARN transkrip audio:", String(e).slice(0, 120));
    return "";
  }
}

/** Bangun content-part media + catatan teks untuk pesan model. */
async function buildMediaParts(mediaPath, mediaMime, msgKind) {
  const out = { parts: [], notes: [] };
  const name = String(mediaPath || "").trim();
  if (!name) return out;
  const full = path.join(MEDIA_DIR, path.basename(name));
  if (!fs.existsSync(full)) return out;
  const mime = String(mediaMime || "").toLowerCase();
  try {
    if (mime.startsWith("image/")) {
      out.parts.push({ type: "image_url", image_url: { url: fileToDataUri(full, mime) } });
      out.notes.push("[Pelanggan mengirim GAMBAR — lihat lampirannya.]");
    } else if (mime.startsWith("video/")) {
      const frames = videoToFrameParts(full);
      out.parts.push(...frames);
      out.notes.push(frames.length
        ? `[Pelanggan mengirim VIDEO — ini ${frames.length} frame dari video tersebut.]`
        : "[Pelanggan mengirim VIDEO — tidak dapat diproses.]");
    } else if (mime.startsWith("audio/")) {
      const t = await transcribeAudio(full, mime);
      out.notes.push(t ? `[Pelanggan mengirim PESAN SUARA — transkrip: "${t}"]` : "[Pelanggan mengirim PESAN SUARA — tidak dapat ditranskripsi.]");
    } else if (String(msgKind) === "document") {
      out.notes.push("[Pelanggan mengirim LAMPIRAN/dokumen.]");
    }
  } catch (e) {
    log("WARN media:", String(e).slice(0, 120));
  }
  return out;
}

/* ─────── Penjaga niat BELI produk/aksesoris (5 Okt 2026, perintah Kapten) ───────
 * Produk/aksesoris BUKAN ranah CS -> LEMPAR ke admin penjualan (Nevra).
 * Deterministik (tidak bergantung pada kepatuhan model).
 */
const SALES_PALU = process.env.IG_SALES_PALU || "wa.me/6281221200789";
const SALES_MANADO = process.env.IG_SALES_MANADO || "wa.me/6281355979791";
const BUY_VERB = /\b(beli|beliin|belikan|dibeli|order|pesan|booking|jual|jualnya|ready|stok|stoknya)\b/i;
const PROD_NOUN = /\b(casing|case|softcase|hardcase|cover|tempered|glass|anti\s*gores|screen\s*guard|charger|casan|adapter|kabel|cable|lightning|type-?c|powerbank|power\s*bank|headset|earphone|tws|handsfree|aksesoris|accessor(y|ies)|sparepart|spare\s*part|part|lcd|layar|baterai|batre|battery|touchscreen|flex|konektor|dock|charging\s*port|kamera|speaker|mic)\b/i;
const SERVICE_VERB = /\b(service|servis|perbaiki|perbaikan|benerin|repair|ganti|pasang|bongkar|copot|lepas|cek|upgrade)\b/i;
function salesRedirectFor(body, name) {
  const b = String(body || "");
  if (!PROD_NOUN.test(b) || !BUY_VERB.test(b) || SERVICE_VERB.test(b)) return "";
  const nm = String(name || "").trim();
  const greet = nm && /^[\p{L}][\p{L}0-9._]{2,}$/u.test(nm) ? `Halo ${nm} 👋 ` : "Halo Kak 👋 ";
  return `${greet}Untuk pembelian produk & aksesoris dibantu admin penjualan kami ya kak 🙏 Langsung chat ke ${SALES_PALU} (Palu) atau ${SALES_MANADO} (Manado/Tondano).`;
}

/* ─────────────────────────────── Model & kirim ──────────────────────────── */

async function callDeepseekChat(system, userText, prior) {
  const key = providerKey("deepseek");
  if (!key) throw new Error("key deepseek kosong");
  const messages = [
    { role: "system", content: system },
    ...prior.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: userText },
  ];
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: IG_AI_TEXT_MODEL, messages, max_tokens: IG_AI_MAX_TOKENS, temperature: IG_AI_TEMPERATURE }),
    signal: AbortSignal.timeout(120000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`deepseek HTTP ${res.status} ${raw.slice(0, 120)}`);
  const j = JSON.parse(raw);
  const out = String(j?.choices?.[0]?.message?.content ?? "").trim();
  if (!out) throw new Error("output deepseek kosong");
  return out;
}

async function callDeepseekVision(system, userText, mediaParts) {
  const key = providerKey("deepseek");
  if (!key) throw new Error("key deepseek kosong");
  const content = [
    ...mediaParts.map((p) => ({ type: "image_url", image_url: { url: p?.image_url?.url ?? p } })),
    { type: "text", text: `${system}\n\n${userText}` },
  ];
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: IG_AI_VISION_MODEL, messages: [{ role: "user", content }], max_tokens: Math.max(IG_AI_MAX_TOKENS, 2000), temperature: IG_AI_TEMPERATURE }),
    signal: AbortSignal.timeout(120000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`deepseek-vision HTTP ${res.status} ${raw.slice(0, 120)}`);
  const j = JSON.parse(raw);
  const out = String(j?.choices?.[0]?.message?.content ?? "").trim();
  if (!out) throw new Error("output vision kosong");
  return out;
}

async function callGeminiFallback(system, userText, prior) {
  const key = providerKey("gemini");
  if (!key) throw new Error("key gemini kosong");
  const contents = [
    { role: "user", parts: [{ text: system }] },
    ...prior.map((h) => ({ role: h.role, parts: [{ text: h.content }] })),
    { role: "user", parts: [{ text: userText }] },
  ];
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${IG_AI_FALLBACK_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents, systemInstruction: { parts: [{ text: system }] }, generationConfig: { maxOutputTokens: 400, temperature: IG_AI_TEMPERATURE } }),
    signal: AbortSignal.timeout(120000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`gemini HTTP ${res.status} ${raw.slice(0, 120)}`);
  const j = JSON.parse(raw);
  const out = String(j?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "").trim();
  if (!out) throw new Error("output gemini kosong");
  return out;
}

/** Fallback terakhir: jalur gateway via agent ikaral-cs (pakai model agent
 *  sendiri — TANPA override model/temperature, agar tidak kena 400 "model not
 *  allowed"/"temperature not supported"). */
async function callModelViaGateway(prompt, mediaParts = [], mediaNotes = []) {
  const text = mediaNotes.length ? `${prompt}\n\nCATATAN MEDIA DARI PELANGGAN:\n${mediaNotes.join("\n")}` : prompt;
  const content = mediaParts.length ? [{ type: "text", text }, ...mediaParts] : text;
  try {
    const res = await fetch(`${OC_GATEWAY_URL}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(OC_GATEWAY_TOKEN ? { Authorization: `Bearer ${OC_GATEWAY_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        model: OC_AGENT,
        messages: [{ role: "user", content }],
        max_tokens: 700,
      }),
      signal: AbortSignal.timeout(120000),
    });
    const raw = await res.text();
    if (!res.ok) return { ok: false, error: `HTTP ${res.status} ${raw.slice(0, 160)}` };
    const j = JSON.parse(raw);
    const out = String(j?.choices?.[0]?.message?.content ?? "").trim();
    if (!out) return { ok: false, error: "output model kosong" };
    return { ok: true, text: out };
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 200) };
  }
}

/** Mesin utama gaya WA: deepseek-flash (teks) / vision-exp (gambar), riwayat
 *  sebagai turn chat asli, fallback gemini, penyelamat terakhir = gateway. */
async function callModel(system, mediaParts = [], mediaNotes = [], history = [], userText = "") {
  const text = mediaNotes.length ? `${userText}\n\nCATATAN MEDIA DARI PELANGGAN:\n${mediaNotes.join("\n")}` : userText;
  const prior = (history || [])
    .filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string" && h.content.trim())
    .slice(-16);

  if (mediaParts.length) {
    try { return { ok: true, text: await callDeepseekVision(system, text, mediaParts) }; }
    catch (e) { log(`   WARN vision deepseek: ${String(e?.message || e).slice(0, 120)} → lanjut teks`); }
  }
  for (let attempt = 1; attempt <= 2; attempt++) {
    try { return { ok: true, text: await callDeepseekChat(system, text, prior) }; }
    catch (e) {
      log(`   WARN deepseek (percobaan ${attempt}): ${String(e?.message || e).slice(0, 120)}`);
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  try { return { ok: true, text: await callGeminiFallback(system, text, prior) }; }
  catch (e) { log(`   WARN gemini: ${String(e?.message || e).slice(0, 120)}`); }
  log("   INFO: semua jalur utama gagal → penyelamat gateway (agent ikaral-cs)");
  return callModelViaGateway(system, mediaParts, mediaNotes);
}

function sendIg(recipientId, text) {
  if (!IG_TOKEN) return Promise.resolve({ ok: false, error: "IG token kosong" });
  return fetch(`${IG_API}${IG_MESSAGES_PATH}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: recipientId }, message: { text }, access_token: IG_TOKEN }),
    signal: AbortSignal.timeout(30000),
  })
    .then(async (r) => {
      const body = await r.text();
      return r.ok ? { ok: true } : { ok: false, error: `${r.status} ${body.slice(0, 200)}` };
    })
    .catch((e) => ({ ok: false, error: String(e).slice(0, 200) }));
}

/* 28 Okt 2026 (perintah Kapten): bubble "sedang mengetik" di DM IG.
 *  Meta sender_action typing_on/off — best-effort, jangan gagalkan alur. */
function sendIgAction(recipientId, senderAction) {
  if (!IG_TOKEN) return Promise.resolve({ ok: false });
  return fetch(`${IG_API}${IG_MESSAGES_PATH}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: recipientId }, sender_action: senderAction, access_token: IG_TOKEN }),
    signal: AbortSignal.timeout(10000),
  })
    .then((r) => ({ ok: r.ok }))
    .catch(() => ({ ok: false }));
}

function putRow(inMsg, { draft = "", status, error = "" }) {
  db.prepare(`INSERT OR REPLACE INTO ig_autoreply
    (id,conversation_id,in_message_id,customer,incoming,draft,status,error,model,mode,created_at,handled_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(`ar_${inMsg.id}`, inMsg.conversation_id, inMsg.id, inMsg.customer_name, inMsg.body || "[media]",
      draft, status, error, MODEL, CFG.mode, inMsg.created_at, nowIso());
}

/* ─────────── Follow-up otomatis + reset konteks (5 Okt 2026) ─────────── */

/** Simpan pesan keluar (agent/follow-up) ke tabel messages + update conversation. */
function recordOutgoing(convId, text, prefix = "msg_igauto_") {
  const ts = nowIso();
  const mid = `${prefix}${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  db.prepare(`INSERT INTO messages (id,conversation_id,direction,body,sender,kind,created_at,agent_id,device_id)
              VALUES (?,?,'out',?,?,'text',?,NULL,?)`).run(mid, convId, text, OUR_USERNAME, ts, IG_DEVICE_ID);
  db.prepare(`UPDATE conversations SET last_message=?, last_message_at=?, unread=0, status='replied' WHERE id=?`)
    .run(text.slice(0, 200), ts, convId);
  return mid;
}

/** Balasan AI yang tak dijawab 30–47 dtk -> tanya lagi; tetap sunyi -> reset konteks. */
async function followUpPass() {
  if (!FOLLOWUP_ENABLED || CFG.mode !== "send") return;
  if (!(String(AGENT.allow_outside_hours) === "true" || !outsideHours())) return;
  const now = Date.now();
  const rows = db.prepare(`
    SELECT m.id AS out_id, m.rowid AS out_rid, m.conversation_id, m.created_at, m.body AS out_body,
           c.name AS customer_name, c.wa AS customer_wa,
           conv.handoff AS handoff, d.ai_paused AS ai_paused,
           (SELECT COUNT(*) FROM messages x WHERE x.conversation_id=m.conversation_id
              AND x.direction='in' AND x.rowid > m.rowid) AS replied,
           f.out_message_id AS fu_out, f.sent_at AS fu_sent, f.reset_at AS fu_reset
    FROM messages m
    JOIN conversations conv ON conv.id=m.conversation_id
    JOIN customers c ON c.id=conv.customer_id
    LEFT JOIN devices d ON d.id=conv.device_id
    LEFT JOIN ig_followup f ON f.conversation_id=m.conversation_id
    WHERE m.direction='out' AND m.id LIKE 'msg_igauto_%' AND m.conversation_id LIKE 'igconv_%'
      AND conv.device_id = ?
      AND m.created_at >= ?
    ORDER BY m.created_at DESC LIMIT 30`).all(IG_DEVICE_ID, new Date(now - 6 * 3600_000).toISOString());

  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.conversation_id)) continue; // hanya pesan keluar TERAKHIR per percakapan
    seen.add(r.conversation_id);
    if (Number(r.handoff) === 1 || Number(r.ai_paused) === 1) continue;
    if (Number(r.replied) > 0) continue;                        // sudah dijawab pelanggan
    if (/wa\.me\/62/.test(String(r.out_body || ""))) continue; // redirect penjualan -> jangan di-follow-up
    const ageSec = (now - new Date(r.created_at).getTime()) / 1000;
    const sm = /^[\p{L}][\p{L}0-9._]{2,}$/u.test(String(r.customer_name || "").trim());
    const greet = sm ? `Halo ${String(r.customer_name).trim()} 👋 ` : "Kak, ";

    // 1) FU maksimal SEKALI per kunjungan percakapan. Kirim hanya bila belum
    //    pernah ada follow-up (fu_out kosong) ATAU konteks sudah di-reset
    //    (pelanggan balik lagi setelah lama sunyi). Mencegah spam FU beruntun
    //    pada obrolan pendek (mis. saling "makasih/sip") yang dulu terulang terus.
    const fuActive = !!r.fu_out && !r.fu_reset; // sudah pernah FU & belum reset
    if (!fuActive) {
      if (ageSec >= FOLLOWUP_MIN_SEC && ageSec <= FOLLOWUP_MAX_SEC) {
        // 23 Okt 2026 (audit King): guard anti-sela — re-check sesaat sebelum kirim.
        // Pelanggan bisa saja baru membalas (bridge meng-insert beberapa detik
        // setelah created_at pesan), dan operator manusia bisa sedang melayani
        // lewat HP di percakapan yang sama. Jangan nyela keduanya.
        const late = db.prepare(`SELECT COUNT(*) c FROM messages
            WHERE conversation_id = ? AND direction='in' AND rowid > ?`).get(r.conversation_id, r.out_rid).c;
        const humanActive = db.prepare(`SELECT COUNT(*) c FROM messages
            WHERE conversation_id = ? AND direction='out' AND id LIKE 'igm_%'
              AND created_at >= ?`).get(r.conversation_id, new Date(now - 120_000).toISOString()).c;
        if (late > 0 || humanActive > 0) continue;
        const fu = `${greet}masih di sana? Kalau ada yang mau ditanyakan soal HP-nya, aku bantu ya 😊`;
        const sent = await sendIg(String(r.customer_wa || ""), fu);
        if (sent.ok) {
          recordOutgoing(r.conversation_id, fu, "msg_igfu_");
          db.prepare(`INSERT INTO ig_followup(conversation_id,out_message_id,sent_at,reset_at) VALUES(?,?,?,NULL)
                      ON CONFLICT(conversation_id) DO UPDATE SET out_message_id=excluded.out_message_id, sent_at=excluded.sent_at, reset_at=NULL`)
            .run(r.conversation_id, r.out_id, nowIso());
          log(`FU kirim ${r.conversation_id} (+${Math.round(ageSec)}s): ${fu.slice(0, 90)}`);
        } else log(`FU ERR kirim ${r.conversation_id}: ${sent.error}`);
      }
      continue;
    }
    // 2) follow-up sudah dikirim tapi tetap sunyi -> tandai reset konteks
    if (r.fu_sent && !r.fu_reset && (now - new Date(r.fu_sent).getTime()) / 1000 >= FOLLOWUP_RESET_SEC) {
      db.prepare(`UPDATE ig_followup SET reset_at=? WHERE conversation_id=?`).run(nowIso(), r.conversation_id);
      log(`FU reset konteks ${r.conversation_id} (senyap > ${FOLLOWUP_RESET_SEC}s)`);
    }
  }
}

function baseline() {
  const n = db.prepare(`SELECT COUNT(*) c FROM ig_autoreply`).get().c;
  if (n > 0) return false;
  const rows = db.prepare(`SELECT id, conversation_id, created_at, body FROM messages
      WHERE direction='in' AND conversation_id LIKE 'igconv_%'`).all();
  const ins = db.prepare(`INSERT OR REPLACE INTO ig_autoreply
    (id,conversation_id,in_message_id,customer,incoming,draft,status,error,model,mode,created_at,handled_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const r of rows) ins.run(`ar_${r.id}`, r.conversation_id, r.id, "", r.body || "",
    "", "baseline", "run pertama — tidak dibalas", MODEL, CFG.mode, r.created_at, nowIso());
  log(`BASELINE: ${rows.length} pesan lama ditandai (tidak akan dibalas).`);
  return true;
}

/** Di luar jam buka? (format HH:MM) */
function outsideHours() {
  try {
    const [oh, om] = String(AGENT.hours_open || "00:00").split(":").map(Number);
    const [ch, cm] = String(AGENT.hours_close || "23:59").split(":").map(Number);
    const now = new Date();
    // pakai waktu WITA (UTC+8) untuk Palu
    const local = new Date(now.getTime() + 8 * 3600_000);
    const cur = local.getUTCHours() * 60 + local.getUTCMinutes();
    const open = (oh || 0) * 60 + (om || 0);
    const close = (ch || 23) * 60 + (cm || 59);
    if (open <= close) return cur < open || cur > close;
    return cur < open && cur > close; // jam lintas tengah malam
  } catch {
    return false;
  }
}

/* ─────────── FLUSH DRAFT LUAR JAM BUKA (23 Okt 2026, perintah Kapten) ───────────
 * Masalah: pesan yang masuk di luar jam buka hanya disimpan sebagai DRAFT
 * (status 'draft') dan TIDAK PERNAH dikirim ulang saat toko buka -> pelanggan
 * menunggu berjam-jam tanpa balasan (insiden @giitaw_ 23 Okt 2026).
 * Perbaikan: saat jam buka, draft yang masih relevan otomatis dikirim.
 * Syarat aman (anti-basi & anti-spam):
 *   1. status='draft', mode=send, dan pesan IN berumur maks AUTO_REPLY_FLUSH_MAX_AGE_H jam
 *   2. TIDAK ada pesan IN lebih baru di percakapan sama (konteks sudah berubah)
 *   3. TIDAK ada pesan OUT setelah draft dibuat (belum dibalas AI/manual/follow-up)
 *   4. percakapan tidak handoff & device tidak ai_paused
 *   5. sekarang dalam jam buka toko
 * Draft yang gagal syarat (2)/(3) ditandai 'superseded'; yang terlalu tua
 * dibiarkan 'draft' agar bisa ditangani manual oleh admin.
 */
const FLUSH_MAX_AGE_JAM = Number(process.env.AUTO_REPLY_FLUSH_MAX_AGE_H || 24);

/** Notifikasi Telegram ringan ke admin (opsional — butuh BOT_TOKEN + ADMIN_CHAT_ID). */
async function notifyTg(text) {
  const token = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "";
  const chatId = process.env.ADMIN_CHAT_ID || process.env.TELEGRAM_CHAT_ID || "";
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
      signal: AbortSignal.timeout(15000),
    });
  } catch { /* notif gagal jangan mengganggu alur balasan */ }
}

/** Kirim draft luar jam buka yang masih relevan saat toko sudah buka. */
async function flushStaleDrafts() {
  if (CFG.mode !== "send" || outsideHours()) return 0;
  const cutoff = new Date(Date.now() - FLUSH_MAX_AGE_JAM * 3600_000).toISOString();
  const rows = db.prepare(`SELECT * FROM ig_autoreply
      WHERE status='draft' AND created_at >= ? ORDER BY created_at ASC LIMIT 20`).all(cutoff);
  let flushed = 0;
  for (const r of rows) {
    if (flushed >= MAX_PER_CYCLE) break;

    const st = db.prepare(`SELECT cv.handoff, d.ai_paused FROM conversations cv
        LEFT JOIN devices d ON d.id = cv.device_id WHERE cv.id = ? AND cv.device_id = ?`).get(r.conversation_id, IG_DEVICE_ID);
    if (!st || Number(st.handoff) === 1 || Number(st.ai_paused) === 1) continue;

    const newerIn = db.prepare(`SELECT COUNT(*) c FROM messages
        WHERE conversation_id = ? AND direction='in' AND created_at > ?`).get(r.conversation_id, r.created_at).c;
    if (newerIn > 0) {
      db.prepare(`UPDATE ig_autoreply SET status='superseded', error='flush: ada pesan lebih baru', handled_at=? WHERE id=?`)
        .run(nowIso(), r.id);
      continue;
    }
    const newerOut = db.prepare(`SELECT COUNT(*) c FROM messages
        WHERE conversation_id = ? AND direction='out' AND created_at > ?`).get(r.conversation_id, r.created_at).c;
    if (newerOut > 0) {
      db.prepare(`UPDATE ig_autoreply SET status='superseded', error='flush: sudah dibalas', handled_at=? WHERE id=?`)
        .run(nowIso(), r.id);
      continue;
    }

    const wa = db.prepare(`SELECT c.wa FROM conversations cv JOIN customers c ON c.id = cv.customer_id
        WHERE cv.id = ?`).get(r.conversation_id)?.wa || "";
    const sent = await sendIg(String(wa), r.draft);
    if (sent.ok) {
      recordOutgoing(r.conversation_id, r.draft);
      db.prepare(`UPDATE ig_autoreply SET status='sent', error='flush otomatis saat jam buka', handled_at=? WHERE id=?`)
        .run(nowIso(), r.id);
      log(`FLUSH DRAFT → ${r.conversation_id} @${r.customer}: ${String(r.draft).slice(0, 100)}`);
      await notifyTg(`📤 <b>IG · balasan tertunda terkirim otomatis</b>\n@${r.customer}\n${String(r.draft).slice(0, 200)}`);
      flushed++;
    } else {
      db.prepare(`UPDATE ig_autoreply SET error=? WHERE id=?`).run(`flush gagal: ${sent.error}`, r.id);
      log(`FLUSH DRAFT gagal ${r.conversation_id}: ${sent.error}`);
    }
    await new Promise((res) => setTimeout(res, 1200)); // jeda antar kirim
  }
  return flushed;
}

const COMPLAIN_RE =
  /(komplain|kecewa|penipu|scam|refund|uang\s+kembali|tipu|marah|polisi|curang|cacat|belum\s+selesai|lama\s+sekali|garansi\s+(tidak|tak|gak|ndak))/i;

async function cycle() {
  const sinceHour = new Date(Date.now() - 3600_000).toISOString();
  const handledThisHour = db.prepare(`SELECT COUNT(*) c FROM ig_autoreply
      WHERE status IN ('sent','draft') AND handled_at >= ?`).get(sinceHour).c;

  const candidates = db.prepare(`
      SELECT m.id, m.conversation_id, m.body, m.created_at, m.rowid AS rid,
             m.media_path, m.media_mime, m.kind AS msg_kind,
             c.name AS customer_name, c.wa AS customer_wa,
             d.ai_paused AS ai_paused, conv.handoff AS handoff
      FROM messages m
      JOIN conversations conv ON conv.id = m.conversation_id
      JOIN customers c ON c.id = conv.customer_id
      LEFT JOIN devices d ON d.id = conv.device_id
      WHERE m.direction = 'in' AND m.conversation_id LIKE 'igconv_%'
        AND conv.device_id = ?
        AND m.id NOT IN (SELECT in_message_id FROM ig_autoreply)
      ORDER BY m.created_at ASC, m.rowid ASC
      LIMIT 20`).all(IG_DEVICE_ID);

  let done = 0;
  for (const cand of candidates) {
    if (done >= MAX_PER_CYCLE) break;

    const newer = db.prepare(`SELECT COUNT(*) c FROM messages
        WHERE conversation_id = ? AND direction='in' AND rowid > ?`).get(cand.conversation_id, cand.rid).c;
    if (newer > 0) { putRow(cand, { status: "superseded", error: "ada pesan lebih baru" }); continue; }

    if (Number(cand.ai_paused) === 1 || Number(cand.handoff) === 1) {
      putRow(cand, { status: "skipped_handoff", error: "percakapan/dev AI di-pause" }); continue;
    }
    const ageH = (Date.now() - new Date(cand.created_at).getTime()) / 3600_000;
    if (ageH > CFG.window_hours) { putRow(cand, { status: "skipped_window", error: `di luar window ${CFG.window_hours} jam (Meta)` }); continue; }
    if (COMPLAIN_RE.test(String(cand.body || ""))) { putRow(cand, { status: "skipped_handoff", error: "keyword komplain → manusia" }); continue; }

    const last = db.prepare(`SELECT MAX(handled_at) t FROM ig_autoreply
        WHERE conversation_id = ? AND status IN ('sent','sent_manual','draft')`).get(cand.conversation_id).t;
    if (last && Date.now() - new Date(last).getTime() < CFG.min_gap_sec * 1000) {
      putRow(cand, { status: "skipped_gap", error: "baru saja dibalas" }); continue;
    }
    if (handledThisHour + done >= CFG.max_per_hour) { log("cap per jam tercapai, tunda siklus ini"); break; }

    // Reset konteks (follow-up tak dijawab) -> agent mulai dari nol; riwayat sebelum reset diabaikan.
    const resetAt = db.prepare(`SELECT reset_at FROM ig_followup WHERE conversation_id=?`).get(cand.conversation_id)?.reset_at;
    const history = resetAt
      ? db.prepare(`SELECT direction, body FROM messages
          WHERE conversation_id = ? AND created_at >= ? AND rowid < ? ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(cand.conversation_id, resetAt, cand.rid, MAX_CONTEXT).reverse()
      : db.prepare(`SELECT direction, body FROM messages
          WHERE conversation_id = ? AND rowid < ? ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(cand.conversation_id, cand.rid, MAX_CONTEXT).reverse();
    const histRoles = history.map((h) => ({ role: h.direction === "out" ? "assistant" : "user", content: String(h.body || "[media]") }));

    log(`AI → conv ${cand.conversation_id} @${cand.customer_name}: "${String(cand.body || "").slice(0, 60)}"`);
    // 5 Okt 2026: niat BELI produk/aksesoris -> lempar ke admin penjualan (bukan ranah CS).
    const salesRedirect = salesRedirectFor(String(cand.body || ""), cand.customer_name);
    const prices = salesRedirect ? "" : await priceText(String(cand.body || ""));
    const knowledge = salesRedirect ? "" : selectKnowledge(String(cand.body || ""));
    const media = salesRedirect ? { parts: [], notes: [] } : await buildMediaParts(cand.media_path, cand.media_mime, cand.msg_kind);
    if (media.parts.length) log(`   media: ${media.parts.length} lampiran dikirim ke model`);
    if (salesRedirect) log(`   beli produk/aksesoris -> lempar ke admin penjualan`);
    const res = salesRedirect ? { ok: true, text: salesRedirect } : await (async () => {
      // 28 Okt 2026 (perintah Kapten): tampilkan "sedang mengetik" selama iKiko
      // menganalisa — customer tidak dibalas terlalu instan.
      void sendIgAction(String(cand.customer_wa || ""), "typing_on");
      return callModel(buildSystemPrompt(cand.customer_name, prices, knowledge), media.parts, media.notes, histRoles, String(cand.body || ""));
    })();
    done++;

    if (!res.ok) { putRow(cand, { status: "error", error: res.error }); log(`   ERR AI: ${res.error}`); continue; }
    const draft = res.text.replace(/^["'`]+|["'`]+$/g, "").trim();
    if (!draft || /^HANDOFF\b/i.test(draft)) {
      putRow(cand, { status: "skipped_handoff", error: `model pilih HANDOFF: ${draft.slice(0, 60)}` });
      log("   → HANDOFF (tidak dibalas)");
      continue;
    }

    const guard = factGuard(draft);
    if (guard) {
      putRow(cand, { draft, status: "skipped_handoff", error: guard });
      log(`   → HANDOFF (${guard})`);
      continue;
    }

    const canSend = CFG.mode === "send" && (String(AGENT.allow_outside_hours) === "true" || !outsideHours());
    if (!canSend) {
      putRow(cand, { draft, status: "draft" });
      log(`   → DRAFT: ${draft.slice(0, 120)}${CFG.mode === "send" ? " (di luar jam buka)" : ""}`);
      continue;
    }

    const sent = await (async () => {
      // Jeda berpikir natural + matikan indikator mengetik sebelum kirim.
      await new Promise((r) => setTimeout(r, 2500 + Math.floor(Math.random() * 2000)));
      void sendIgAction(String(cand.customer_wa || ""), "typing_off");
      return sendIg(String(cand.customer_wa || ""), draft);
    })();
    if (sent.ok) {
      const ts = nowIso();
      const mid = `msg_igauto_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      db.prepare(`INSERT INTO messages (id,conversation_id,direction,body,sender,kind,created_at,agent_id,device_id)
                  VALUES (?,?,'out',?,?,'text',?,NULL,?)`)
        .run(mid, cand.conversation_id, draft, OUR_USERNAME, ts, IG_DEVICE_ID);
      db.prepare(`UPDATE conversations SET last_message=?, last_message_at=?, unread=0, status='replied' WHERE id=?`)
        .run(draft.slice(0, 200), ts, cand.conversation_id);
      putRow(cand, { draft, status: "sent" });
      log(`   → TERKIRIM: ${draft.slice(0, 120)}`);
    } else {
      putRow(cand, { status: "error", error: sent.error });
      log(`   ERR kirim: ${sent.error}`);
    }
  }
  return done;
}

async function main() {
  log(`autoreply start | engine=wa-mirror model=${IG_AI_TEXT_MODEL} t=${IG_AI_TEMPERATURE} poll=${POLL_MS}ms device=${IG_DEVICE_ID} fallback=gemini→gateway`);
  refreshConfig();
  log(`konfigurasi awal: enabled=${CFG.enabled} mode=${CFG.mode} agent=${AGENT.agent_name} pengetahuan=${KNOWLEDGE.length} harga=${PRICE_ITEMS.length} sumber=${AGENT.price_source}`);
  baseline();
  let lastState = "";
  for (;;) {
    refreshConfig();
    const state = `enabled=${CFG.enabled} mode=${CFG.mode} sumber=${AGENT.price_source}`;
    if (state !== lastState) { log(`konfigurasi berubah → ${state}`); lastState = state; }
    if (CFG.enabled) {
      if (CFG.mode === "send" && !IG_TOKEN) log("ERR: mode=send tapi IG token kosong — balasan tidak akan terkirim.");
      else {
        try { await cycle(); } catch (e) { log("ERR cycle:", String(e).slice(0, 300)); }
        try { await flushStaleDrafts(); } catch (e) { log("ERR flush:", String(e).slice(0, 300)); }
        try { await followUpPass(); } catch (e) { log("ERR followup:", String(e).slice(0, 300)); }
      }
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

const __isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (__isMain) main();

export { buildSystemPrompt, callModel, buildMediaParts, videoToFrameParts, cycle, salesRedirectFor, followUpPass };
