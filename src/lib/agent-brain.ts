import { execFile } from "node:child_process";
import { getDb } from "./db";

/**
 * DAPUR AGENT AI — otak agent iKiko (29 Sep 2026, perintah Kapten)
 * ---------------------------------------------------------------------------
 * Sumber tunggal konfigurasi agent: karakter, aturan, pengetahuan (hasil upload
 * dokumen/OCR), dan daftar harga (manual atau dari API aplikasi lain).
 * Dipakai oleh:
 *   - halaman /agent-lab (training, uji coba)
 *   - mesin balas otomatis `ig-autoreply.mjs` (baca tabel yang sama)
 *
 * CATATAN SINKRONISASI:
 *   - Guard fakta di sini HARUS identik dengan `fact-guard.mjs` (dipakai mesin).
 *   - Nama kunci profil dipakai bareng oleh mesin → ubah dengan hati-hati.
 */

export type Profile = Record<string, string>;

export const PROFILE_DEFAULTS: Profile = {
  agent_name: "iKiko",
  role: "Customer Service iKaral — toko servis Apple di Palu",
  greeting: "Hai Kak, {agent} siap bantu 😊",
  tone: "santai-ramah",
  language: "id",
  use_emoji: "true",
  max_sentences: "3",
  customer_call: "Kak",
  persona:
    "Asisten CS iKaral yang hangat, cepat, dan to the point. Fokus membantu pelanggan soal servis iPhone/iPad/MacBook, estimasi harga, dan kunjungan ke outlet.",
  rules: [
    "Sebut harga HANYA jika persis ada di DAFTAR HARGA.",
    "Kalau harga tidak ada, minta detail unit + keluhan, lalu bilang teknisi akan cek.",
    "Selalu sopan, panggil pelanggan dengan sebutan yang ditentukan.",
    "Jawab singkat, tidak bertele-tele.",
  ].join("\n"),
  bans: [
    "Mengarang alamat/cabang/outlet/jam buka di luar FAKTA TOKO.",
    "Menjanjikan waktu selesai pasti atau garansi.",
    "Membahas topik di luar servis/gadget/iKaral.",
  ].join("\n"),
  handoff_policy:
    "Kalau pelanggan marah, komplain, minta refund, atau menyinggung garansi/hukum → jangan dibalas mesin (tandai HANDOFF).",
  fallback:
    "Untuk hal itu akan kami cek dulu ya Kak, nanti tim kami konfirmasi ke Kakak. 🙏",
  store_facts:
    "Nama toko: iKARAL — servis Apple & Android, sparepart & aksesoris (Palu & Manado/Tondano).\nJam buka: Senin–Sabtu 09.45–22.00 WITA, Minggu 10.45–21.45 WITA.\nOutlet/cabang resmi (satu-satunya yang sah):\n1. PALU 1 — Jl. H. Hayun, Besusu Barat (sebelah Upnormal Cafe) — WA 0812-8500-0239\n2. PALU 2 — Jl. Tadulako No.37 (depan Toko Sentral) — WA 0821-9111-1757\n3. MANADO — Jl. Sam Ratulangi — WA 0821-8886-6288\n4. TONDANO — Jl. Sam Ratulangi No.245, Kembuan, Luaan, Tondano Timur, Minahasa, Sulawesi Utara\nAdmin Pusat: +62-821-5995-1988\nTidak ada outlet/cabang lain selain daftar di atas.",
  hours_open: "09:45",
  hours_close: "22:00",
  allow_outside_hours: "false",
  price_source: "manual",
  source_pos_url: "https://pos.ikaral.id",
  source_pos_key: "",
  source_service_url: "https://service.ikaral.id/api/public/pricelist",
  source_allow_categories: "ACC, ACCESSORIES, TEMPER GLASS, ANTI GORES",
  source_block_apple_parts: "true",
  price_cache_minutes: "30",
  max_prices_in_prompt: "40",
  knowledge_top_n: "3",
  model: "",
};

/** Kunci yang boleh disimpan dari UI (whitelist). */
export const PROFILE_KEYS: string[] = Object.keys(PROFILE_DEFAULTS);

export function readProfile(): Profile {
  const db = getDb();
  const rows = db.prepare(`SELECT key, value FROM agent_profile`).all() as { key: string; value: string }[];
  const out: Profile = { ...PROFILE_DEFAULTS };
  for (const r of rows) if (r.key in out) out[r.key] = r.value;
  return out;
}

export function saveProfile(patch: Record<string, unknown>): Profile {
  const db = getDb();
  const put = db.prepare(
    `INSERT INTO agent_profile (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );
  for (const [k, v] of Object.entries(patch)) {
    if (!PROFILE_KEYS.includes(k)) continue;
    put.run(k, v === null || v === undefined ? "" : String(v).slice(0, 40000));
  }
  return readProfile();
}

/* ───────────────────────────── Pengetahuan (knowledge) ───────────────────── */

export type KnowledgeRow = {
  id: string;
  name: string;
  kind: string;
  mime: string;
  size: number;
  content: string;
  active: number;
  created_at: string;
  updated_at: string;
};

export function listKnowledge(): KnowledgeRow[] {
  return getDb()
    .prepare(`SELECT * FROM agent_knowledge ORDER BY created_at DESC`)
    .all() as KnowledgeRow[];
}

export function listKnowledgeMeta() {
  return getDb()
    .prepare(`SELECT id, name, kind, mime, size, active, created_at, updated_at, length(content) AS len FROM agent_knowledge ORDER BY created_at DESC`)
    .all() as Omit<KnowledgeRow, "content">[];
}

export function addKnowledge(name: string, content: string, kind: string, mime: string): string {
  const db = getDb();
  const id = `knw_${Math.random().toString(36).slice(2, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO agent_knowledge (id, name, kind, mime, size, content, active, created_at, updated_at)
     VALUES (?,?,?,?,?,?,1,?,?)`
  ).run(id, name.slice(0, 200), kind, mime, content.length, content.slice(0, 200000), now, now);
  return id;
}

export function deleteKnowledge(id: string) {
  getDb().prepare(`DELETE FROM agent_knowledge WHERE id = ?`).run(id);
}

export function toggleKnowledge(id: string, active: boolean) {
  getDb().prepare(`UPDATE agent_knowledge SET active = ?, updated_at = ? WHERE id = ?`)
    .run(active ? 1 : 0, new Date().toISOString(), id);
}

/** Pilih potongan pengetahuan paling relevan dengan pesan pelanggan (keyword ringan). */
export function relevantKnowledge(message: string, topN: number): string {
  const rows = listKnowledge().filter((r) => r.active === 1);
  if (!rows.length) return "";
  const words = String(message || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  const scored = rows.map((r) => {
    const hay = (r.name + " " + r.content).toLowerCase();
    let score = 0;
    for (const w of words) if (hay.includes(w)) score += 2;
    return { r, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, Math.max(1, topN));
  return picked
    .map(({ r }) => `### ${r.name}\n${String(r.content).slice(0, 1800)}`)
    .join("\n\n");
}

/* ─────────────────────────────── Daftar harga ───────────────────────────── */

export function listPriceItems() {
  return getDb()
    .prepare(`SELECT * FROM agent_price_items WHERE active = 1 ORDER BY name COLLATE NOCASE`)
    .all() as { id: string; name: string; price: number; category: string; source: string; active: number; updated_at: string }[];
}

export function addPriceItem(name: string, price: number, category = "", source = "manual"): string {
  const db = getDb();
  const id = `prc_${Math.random().toString(36).slice(2, 10)}`;
  db.prepare(
    `INSERT INTO agent_price_items (id, name, price, category, source, active, updated_at) VALUES (?,?,?,?,?,1,?)`
  ).run(id, name.slice(0, 300), Math.max(0, Math.round(Number(price) || 0)), category.slice(0, 120), source, new Date().toISOString());
  return id;
}

export function deletePriceItem(id: string) {
  getDb().prepare(`DELETE FROM agent_price_items WHERE id = ?`).run(id);
}

export function clearAutoPrices() {
  getDb().prepare(`DELETE FROM agent_price_items WHERE source != 'manual'`).run();
}

export function getCache(key: string): { value: string; fetched_at: string } | null {
  const r = getDb().prepare(`SELECT value, fetched_at FROM agent_price_cache WHERE key = ?`).get(key) as
    | { value: string; fetched_at: string }
    | undefined;
  return r ?? null;
}

export function setCache(key: string, value: string) {
  getDb()
    .prepare(`INSERT INTO agent_price_cache (key, value, fetched_at) VALUES (?,?,?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, fetched_at = excluded.fetched_at`)
    .run(key, value, new Date().toISOString());
}

/* ───────────────────────── Sumber harga eksternal (API) ────────────────────
 * 29 Sep 2026 — hasil recon aplikasi POS (pos.ikaral.id, VPS 72):
 *   GET /api/v1/internal/harga?query=&kategoriId=&limit=&offset=  (header x-api-key, scope agent.read)
 *   GET /api/public/harga?search=                                 (TANPA key, rate limit 20/mnt)
 *   GET /api/public/jasa                                          (kategori + perangkat, TANPA key)
 * Respons internal: { success, data: { total, offset, limit, data: [ {namaBarang, hargaJual, kategori, stok} ] } }
 */

type RawItem = { name: string; price: number; category: string };

const APPLE_PART_RE =
  /(apple\s*part|part\s*apple|batt(rey|ery)?\s*(iphone|ipad|laptop|apple)|battre*y\s*apple|back\s*glass|housing|fullset\s*iph|cs\/)/i;

/** Harga bisa berupa angka, "450000.00", atau "Rp 450.000". */
function parsePrice(v: unknown): number {
  const s = String(v ?? "").trim();
  if (!s) return 0;
  if (/^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?$/.test(s)) {
    const cleaned = s.replace(/([.,])(\d{3})(?=([.,]|$))/g, "$2");
    const intPart = cleaned.split(/[.,]/)[0];
    return Number(intPart) || 0;
  }
  if (/^\d+[.,]\d{1,2}$/.test(s)) return Math.round(Number(s.replace(",", ".")));
  const digits = s.replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

function pickField(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v);
  }
  return "";
}

function categoryOf(o: Record<string, unknown>): string {
  const k = o.kategori ?? o.kategoriNama ?? o.category ?? o.kategori_nama ?? o.group ?? o.grup;
  if (k && typeof k === "object") {
    const kk = k as Record<string, unknown>;
    return String(kk.nama ?? kk.name ?? "");
  }
  if (String(k ?? "")) return String(k);
  // service.ikaral.id: kategori ada di subKategori.kategori.nama
  const sub = o.subKategori;
  if (sub && typeof sub === "object") {
    const s = sub as Record<string, unknown>;
    const kat = s.kategori;
    if (kat && typeof kat === "object") return String((kat as Record<string, unknown>).nama ?? "");
  }
  return "";
}

/** service.ikaral.id tidak punya field nama tunggal: rangkai dari relasi. */
function composedName(o: Record<string, unknown>): string {
  const model = o.modelHP && typeof o.modelHP === "object" ? String((o.modelHP as Record<string, unknown>).nama ?? "") : "";
  const sub = o.subKategori && typeof o.subKategori === "object" ? (o.subKategori as Record<string, unknown>) : null;
  const kat = sub?.kategori && typeof sub.kategori === "object" ? String((sub.kategori as Record<string, unknown>).nama ?? "") : "";
  const subNama = sub ? String(sub.nama ?? "") : "";
  return [model, kat, subNama].filter(Boolean).join(" ").trim();
}

function normalizeItems(raw: unknown): RawItem[] {
  let arr: unknown[] = [];
  const dig = (v: unknown): unknown[] | null => {
    if (Array.isArray(v)) return v;
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      for (const k of ["data", "items", "rows", "result", "harga", "barang", "jasa"]) {
        const got = dig(o[k]);
        if (got) return got;
      }
    }
    return null;
  };
  arr = dig(raw) ?? [];
  const out: RawItem[] = [];
  for (const it of arr) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const name = pickField(o, [
      "namaBarang", "nama_barang", "nama", "name", "namaJasa", "jenis", "layanan", "servis", "title", "item", "keterangan",
    ]) || composedName(o);
    const priceRaw = pickField(o, ["hargaJual", "harga_jual", "harga", "price", "selling_price", "hargaMulai", "harga_mulai"]);
    const price = parsePrice(priceRaw);
    if (name) out.push({ name, price, category: categoryOf(o) });
  }
  return out;
}

function applyFilters(items: RawItem[], allowCsv: string, blockApple: boolean): RawItem[] {
  const allow = String(allowCsv || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  return items.filter((it) => {
    const cat = String(it.category || "").toUpperCase();
    if (blockApple && APPLE_PART_RE.test(cat || it.name)) return false;
    if (allow.length) {
      const hay = `${cat} ${String(it.name).toUpperCase()}`;
      return allow.some((a) => hay.includes(a));
    }
    return true;
  });
}

function posHeaders(profile: Profile): Record<string, string> {
  const key = String(profile.source_pos_key || "").trim();
  const h: Record<string, string> = { Accept: "application/json" };
  if (key) {
    h["x-api-key"] = key;
    h["Authorization"] = `ApiKey ${key}`;
  }
  return h;
}

function posBase(profile: Profile): string {
  return String(profile.source_pos_url || "https://pos.ikaral.id").replace(/\/+$/, "");
}

/** Cari harga di pos.ikaral.id (pakai key; fallback endpoint publik kalau key kosong). */
export async function posPriceSearch(profile: Profile, queryText: string, limit = 60): Promise<RawItem[]> {
  const key = String(profile.source_pos_key || "").trim();
  const lim = Math.min(200, Math.max(5, limit));
  const q = String(queryText || "").trim();
  const url = key
    ? `${posBase(profile)}/api/v1/internal/harga?limit=${lim}&offset=0${q ? `&query=${encodeURIComponent(q)}` : ""}`
    : `${posBase(profile)}/api/public/harga?${q ? `search=${encodeURIComponent(q)}` : "limit=60"}`;
  const res = await fetch(url, { headers: posHeaders(profile), signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`pos HTTP ${res.status}`);
  const json = JSON.parse(await res.text()) as unknown;
  let items = normalizeItems(json);
  items = applyFilters(items, String(profile.source_allow_categories || ""), String(profile.source_block_apple_parts || "true") === "true");
  return items;
}

async function fetchServiceAll(profile: Profile): Promise<RawItem[]> {
  const base = String(profile.source_service_url || "").trim();
  if (!base) return [];
  const res = await fetch(base, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) return [];
  const json = JSON.parse(await res.text()) as unknown;
  return normalizeItems(json);
}

export type SourceResult = {
  ok: boolean;
  error?: string;
  count: number;
  sample: RawItem[];
  categories: string[];
};

/** Uji koneksi sumber harga (dipakai tombol "Uji Koneksi" di halaman training). */
export async function fetchSourcePrices(
  source: "pos" | "service",
  profile: Profile,
  limit = 2000
): Promise<SourceResult> {
  try {
    if (source === "service") {
      const items = await fetchServiceAll(profile);
      if (!items.length) return { ok: false, error: "Tidak ada data dari service.ikaral.id", count: 0, sample: [], categories: [] };
      return {
        ok: true,
        count: items.length,
        sample: items.slice(0, 8),
        categories: Array.from(new Set(items.map((i) => i.category).filter(Boolean))).sort().slice(0, 80),
      };
    }
    // pos: kalau ada API key → telusuri beberapa halaman lalu saring kategori.
    // Tanpa key → pakai endpoint publik dengan kata kunci aksesoris.
    const key = String(profile.source_pos_key || "").trim();
    const items: RawItem[] = [];
    if (key) {
      const perPage = 200;
      const pages = Math.max(1, Math.min(6, Math.ceil(limit / perPage)));
      for (let page = 0; page < pages; page++) {
        try {
          const url = `${posBase(profile)}/api/v1/internal/harga?limit=${perPage}&offset=${page * perPage}`;
          const res = await fetch(url, { headers: posHeaders(profile), signal: AbortSignal.timeout(25000) });
          if (!res.ok) throw new Error(`pos HTTP ${res.status}`);
          const got = normalizeItems(JSON.parse(await res.text()));
          if (!got.length) break;
          items.push(...got);
        } catch (e) {
          if (!items.length) return { ok: false, error: String((e as Error).message || e).slice(0, 200), count: 0, sample: [], categories: [] };
          break;
        }
      }
    } else {
      for (const probe of ["charger", "temper glass", "casing", "kabel data", "headset"]) {
        try {
          items.push(...(await posPriceSearch(profile, probe, 60)));
        } catch (e) {
          if (!items.length) return { ok: false, error: String((e as Error).message || e).slice(0, 200), count: 0, sample: [], categories: [] };
        }
      }
    }
    const filtered = applyFilters(items, String(profile.source_allow_categories || ""), String(profile.source_block_apple_parts || "true") === "true");
    const seen = new Set<string>();
    const uniq = filtered.filter((i) => (seen.has(i.name + i.category) ? false : (seen.add(i.name + i.category), true)));
    return {
      ok: true,
      count: uniq.length,
      sample: uniq.slice(0, 8),
      categories: Array.from(new Set(uniq.map((i) => i.category).filter(Boolean))).sort().slice(0, 80),
    };
  } catch (e) {
    return { ok: false, error: String((e as Error).message || e).slice(0, 200), count: 0, sample: [], categories: [] };
  }
}

/** Daftar kategori (untuk chip filter) — dari endpoint harga/kategori publik. */
export async function listSourceCategories(profile: Profile): Promise<string[]> {
  try {
    const base = posBase(profile);
    const res = await fetch(`${base}/api/public/jasa`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    if (res.ok) {
      const j = JSON.parse(await res.text()) as { kategori?: { nama?: string }[]; data?: { kategori?: { nama?: string }[] } };
      const arr = j.kategori ?? j.data?.kategori ?? [];
      const names = arr.map((k) => String(k?.nama || "")).filter(Boolean);
      if (names.length) return names.slice(0, 120);
    }
  } catch {
    /* diabaikan — fallback di bawah */
  }
  return [];
}

/** Teks daftar harga untuk prompt: item manual + (opsional) hasil API yang di-cache. */
export async function priceTextForPrompt(message: string, profile: Profile): Promise<{ text: string; source: string }> {
  const maxItems = Math.max(5, Number(profile.max_prices_in_prompt) || 40);
  const parts: string[] = [];
  const source = String(profile.price_source || "manual");

  const manual = listPriceItems().filter((i) => i.source === "manual");
  if (manual.length) {
    parts.push(manual.map((i) => `- ${i.name} — Rp${Number(i.price).toLocaleString("id-ID")}`).join("\n"));
  }

  if (source === "pos" || source === "both") {
    const key = String(profile.source_pos_key || "").trim();
    const cacheKey = `src_pos_${key ? "key" : "pub"}`;
    const maxAgeMs = Math.max(1, Number(profile.price_cache_minutes) || 30) * 60_000;
    let pool: RawItem[] | null = null;
    const cached = getCache(cacheKey);
    if (cached && Date.now() - new Date(cached.fetched_at).getTime() < maxAgeMs) {
      try {
        pool = JSON.parse(cached.value) as RawItem[];
      } catch {
        pool = null;
      }
    }
    const kw = keywordsFrom(message);
    if (!pool || !pool.length) {
      // kumpulkan beberapa pencarian populer → cache supaya prompt berikutnya cepat
      const probes = kw.length ? [kw[0], ...kw.slice(1, 3)] : ["lcd", "baterai", "kamera"];
      const acc: RawItem[] = [];
      for (const p of probes) {
        try {
          acc.push(...(await posPriceSearch(profile, p, 60)));
        } catch {
          /* lanjut */
        }
      }
      const seen = new Set<string>();
      pool = acc.filter((i) => (seen.has(i.name) ? false : (seen.add(i.name), true)));
      if (pool.length) setCache(cacheKey, JSON.stringify(pool.slice(0, 1500)));
    }
    if (pool.length) {
      const rel = relevantPrices(pool, message, maxItems);
      if (rel.length) parts.push(rel.map((i) => `- ${i.name} — Rp${i.price.toLocaleString("id-ID")}`).join("\n"));
    }
  }

  if (source === "service" || source === "both") {
    const cacheKey = "src_service";
    const maxAgeMs = Math.max(1, Number(profile.price_cache_minutes) || 30) * 60_000;
    let items: RawItem[] | null = null;
    const cached = getCache(cacheKey);
    if (cached && Date.now() - new Date(cached.fetched_at).getTime() < maxAgeMs) {
      try {
        items = JSON.parse(cached.value) as RawItem[];
      } catch {
        items = null;
      }
    }
    if (!items || !items.length) {
      items = await fetchServiceAll(profile);
      if (items.length) setCache(cacheKey, JSON.stringify(items.slice(0, 4000)));
    }
    if (items.length) {
      const rel = relevantPrices(items, message, maxItems);
      if (rel.length) parts.push(rel.map((i) => `- ${i.name} — Rp${i.price.toLocaleString("id-ID")}`).join("\n"));
    }
  }

  return { text: parts.join("\n"), source };
}

function keywordsFrom(message: string): string[] {
  const STOP = new Set(["kak", "halo", "hallo", "hai", "saya", "mau", "untuk", "yang", "berapa", "ganti", "bisa", "tidak", "dengan", "harga", "ini", "itu", "dan", "atau"]);
  return String(message || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .slice(0, 4);
}

function relevantPrices(items: RawItem[], message: string, maxItems: number): RawItem[] {
  const msg = String(message || "").toLowerCase();
  const words = keywordsFrom(message);
  const scored = items.map((it) => {
    const hay = `${it.name} ${it.category}`.toLowerCase();
    let score = 0;
    for (const w of words) if (hay.includes(w)) score += 3;
    if (/lcd|layar/.test(msg) && /lcd|layar/.test(hay)) score += 2;
    if (/baterai|battery|batrey|batre/.test(msg) && /baterai|battery|batrey|batre/.test(hay)) score += 2;
    if (/kamera|camera/.test(msg) && /kamera|camera/.test(hay)) score += 2;
    return { it, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter((s) => s.score > 0).slice(0, maxItems).map((s) => s.it);
  if (top.length) return top;
  return items.slice(0, Math.min(maxItems, 15));
}

/* ───────────────────────────── Guard fakta toko ──────────────────────────── */

// 30 Sep 2026 (perintah Kapten): sinkron dengan fact-guard.mjs — outlet resmi
// iKiko/Nevra (Palu H. Hayun, Palu Tadulako, Manado, Tondano).
export const ALLOWED_PLACES = [
  "hayun", "besusu", "upnormal", "cafe", "tadulako", "sentral", "sam",
  "ratulangi", "manado", "tondano", "kembuan", "luaan", "minahasa",
  "timur", "barat", "utara", "selatan", "tengah", "kab", "sulawesi",
  "palu", "ikaral",
  "instagram", "apple", "iphone", "ipad", "macbook", "whatsapp", "google maps",
];

const BRANCH_TRIGGER = /\b(cabang|outlet|toko|buka|tutup|pindah|alamat|lokasi|dimana|di mana)\b/i;
const PLACE_CAP =
  /\b(?:di|ke|dari|cabang|outlet|toko)\s+((?:Jl\.?\s*)?(?:[A-Z][\w'.’\-/]+|H\.)(?:\s+(?:[A-Z][\w'.’\-/]+|H\.))*)/g;

/** Sinkron dengan fact-guard.mjs — kembalikan alasan penolakan atau null kalau aman. */
export function guardReply(text: string): string | null {
  const t = String(text || "");
  if (!BRANCH_TRIGGER.test(t)) return null;
  const found: string[] = [];
  let m: RegExpExecArray | null;
  PLACE_CAP.lastIndex = 0;
  while ((m = PLACE_CAP.exec(t))) {
    const p = String(m[1] || "").trim().toLowerCase();
    if (p.length >= 3) found.push(p);
  }
  // 29 Sep 2026: diperketat PER-KATA (sinkron dengan fact-guard.mjs) —
  // "untad/tadulako" tidak boleh lolos hanya karena mengandung "untad".
  const UMUM = new Set(["jl", "j", "jalan", "h", "no", "blok", "kav", "rt", "rw", "samping", "depan", "belakang", "dekat", "seberang", "gang", "gg", "kota", "kec", "kel"]);
  for (const p of found) {
    const words = p.split(/[^a-z]+/).filter((w) => w.length >= 3 && !UMUM.has(w));
    for (const w of words) {
      if (ALLOWED_PLACES.some((a) => a.includes(w) || w.includes(a))) continue;
      return `fakta toko tidak terverifikasi (menyebut "${w}")`;
    }
  }
  return null;
}

/* ───────────────────────────── Prompt + model ─────────────────────────────── */

export type ChatTurn = { direction: string; body: string };

export function buildAgentPrompt(opts: {
  profile: Profile;
  knowledge: string;
  prices: string;
  history: ChatTurn[];
  customer?: string;
}): string {
  const p = opts.profile;
  const call = p.customer_call || "Kak";
  const toneMap: Record<string, string> = {
    "santai-ramah": "Bahasa Indonesia santai, hangat, ramah",
    "formal": "Bahasa Indonesia formal dan sopan",
    "profesional": "Bahasa Indonesia profesional, jelas, dan ringkas",
  };
  const list = opts.history
    .map((h) => `[${h.direction === "in" ? "PELANGGAN" : "KAMI"}] ${h.body || "[media]"}`)
    .join("\n");
  const rules = String(p.rules || "").split("\n").map((s) => s.trim()).filter(Boolean);
  const bans = String(p.bans || "").split("\n").map((s) => s.trim()).filter(Boolean);
  return `Kamu adalah "${p.agent_name}", ${p.role || "Customer Service"}.
Balas pesan DIRECT MESSAGE INSTAGRAM dari pelanggan.
Panggil pelanggan dengan sebutan "${call}".

KEPRIBADIAN: ${p.persona || "(tidak diisi)"}
GAYA BAHASA: ${toneMap[p.tone] || toneMap["santai-ramah"]}${String(p.use_emoji) === "true" ? ", boleh 1 emoji" : ", TANPA emoji"}.
PANJANG: maksimal ${p.max_sentences || "3"} kalimat.

ATURAN WAJIB:
${rules.map((r) => `- ${r}`).join("\n") || "- (tidak diisi)"}

LARANGAN:
${bans.map((r) => `- ${r}`).join("\n") || "- (tidak diisi)"}

KEBIJAKAN ALIH KE MANUSIA:
${p.handoff_policy || "-"}

FAKTA TOKO (satu-satunya kebenaran soal alamat/outlet/jam — JANGAN mengarang):
${String(p.store_facts || "").trim() || "(belum tersedia — jangan menjawab soal lokasi/jam; arahkan akan dicek tim)"}

DAFTAR HARGA (sebut angka HANYA jika persis ada di sini):
${opts.prices.trim() || "(belum tersedia — jangan sebut angka apa pun; minta detail lalu bilang teknisi cek)"}

PENGETAHUAN TAMBAHAN (dokumen yang diunggah owner; pakai kalau relevan):
${opts.knowledge.trim() || "(tidak ada)"}

RIWAYAT PERCAKAPAN TERAKHIR:
${list || "(belum ada)"}

Kalau tidak bisa dipastikan, gunakan kalimat aman: "${p.fallback || "akan kami cek dulu ya Kak"}"
Balas HANYA isi pesannya (tanpa tanda kutip/label). Kalau harus dialihkan ke manusia, balas PERSIS: HANDOFF

Sekarang tulis balasan chat untuk pesan terakhir pelanggan:`;
}

export function runAgentModel(prompt: string, modelOverride?: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  const model = modelOverride || process.env.AUTO_REPLY_MODEL || "deepseek/deepseek-flash";
  return new Promise((resolve) => {
    execFile(
      "openclaw",
      ["infer", "model", "run", "--json", "--model", model, "--prompt", prompt],
      { timeout: 180000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve({ ok: false, error: String(err.message || err).slice(0, 200) });
        try {
          const j = JSON.parse(stdout) as { outputs?: { text?: string }[]; output?: { text?: string }[]; text?: string };
          const outs = j.outputs || j.output || [];
          const text = String(outs?.[0]?.text ?? j.text ?? "").trim();
          if (!text) return resolve({ ok: false, error: "output model kosong" });
          return resolve({ ok: true, text });
        } catch {
          return resolve({ ok: false, error: "parse JSON model gagal" });
        }
      }
    );
  });
}

/** OCR / baca dokumen bergambar lewat model vision (OpenClaw, flag --file). */
export function ocrImage(filePath: string, modelOverride?: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  const model = modelOverride || "deepseek/deepseek-flash";
  const prompt =
    "Baca SEMUA teks pada gambar/dokumen ini apa adanya (OCR). " +
    "Pertahankan susunan baris, nama barang, dan angka harga. " +
    "Keluarkan hanya teks hasil bacaan, tanpa komentar tambahan.";
  return new Promise((resolve) => {
    execFile(
      "openclaw",
      ["infer", "model", "run", "--json", "--model", model, "--prompt", prompt, "--file", filePath],
      { timeout: 180000, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve({ ok: false, error: String(err.message || err).slice(0, 200) });
        try {
          const j = JSON.parse(stdout) as { outputs?: { text?: string }[]; output?: { text?: string }[]; text?: string };
          const outs = j.outputs || j.output || [];
          const text = String(outs?.[0]?.text ?? j.text ?? "").trim();
          if (!text) return resolve({ ok: false, error: "hasil OCR kosong" });
          return resolve({ ok: true, text });
        } catch {
          return resolve({ ok: false, error: "parse JSON OCR gagal" });
        }
      }
    );
  });
}
