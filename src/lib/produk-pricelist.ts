/**
 * ── INTEGRASI HARGA GUDANG ICIS (produk.ikaral.id) — 4 Okt 2026, perintah Kapten ──
 * Agent Nevra (sales WA) ambil HARGA JUAL dari sistem gudang produk.ikaral.id:
 *   1. /api/v1/public/search      → katalog (punya foto) → harga jual + foto
 *   2. /api/v1/public/master-data → stok internal tanpa foto → harga jual saja
 * YANG TIDAK DIAMBIL (sesuai perintah): pricelist service Apple/Android
 * (harga service iPhone/Apple devices TIDAK dipakai agent — tetap di sistem service).
 * Aksesoris boleh memakai harga jual; UNIT PERANGKAT UTUH (iPhone/iPad utuh, HP utuh)
 * dikecualikan — yang diambil hanya sparepart & aksesoris.
 * ISOLASI: data harga di-inject ke prompt, LINK TIDAK PERNAH dikirim ke customer.
 */
import { getDb } from "./db";
import { decryptSecret } from "./crypto";

const CACHE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 20000;

export interface ProdukItem {
  name: string;
  price: number;
  stock: number;
  imageUrl: string | null;
  description: string;
  formattedPrice: string;
}

/** Cache nama → URL foto (untuk direktif GAMBAR: dari AI). */
const imageMap = new Map<string, string>();
const queryCache = new Map<string, { at: number; items: ProdukItem[] }>();

export function getProdukConfig(): { base: string; token: string } {
  const row = getDb()
    .prepare(`SELECT produk_api_url, produk_api_token_enc FROM settings WHERE id = 'set'`)
    .get() as Record<string, unknown> | undefined;
  const base =
    String(row?.produk_api_url ?? "").trim().replace(/\/+$/, "") || "https://produk.ikaral.id";
  let token = "";
  try {
    const enc = row ? String(row.produk_api_token_enc ?? "") : "";
    token = enc ? decryptSecret(enc) : "";
  } catch {
    token = "";
  }
  return { base, token };
}

/* ── Filter: hanya sparepart & aksesoris (bukan unit perangkat utuh / jasa) ── */

const PART_WORDS =
  /(lcd|layar|screen|baterai|batre|battery|batt|kamera|camera|casing|case|tempered|glass|kaca|charger|kabel|cable|konektor|connector|port|speaker|mic|flexi|flexible|housing|frame|midframe|backdoor|sim\s?tray|antena|vibrator|receiver|buzzer|earpiece|powerbank|headphone|earphone|airpods|keyboard|touchpad|fan|heatsink|stylus|stand|holder|anti\s?gores|softcase|hardcase|cover|bumper|tempered glass|charging dock)/i;

const SERVICE_WORDS = /(^|[\s\-(])(service|servis|jasa|upgrade|ganti\s*lcd|ganti\s*baterai|perbaikan)([\s\-)\/]|$)/i;

/* ── Filter (perintah Kapten 9 Okt 2026): Nevra DILARANG menjual sparepart
   Apple/iPhone (LCD, baterai, kamera, flex, dll — itu ranah service).
   Yang boleh: sparepart Android + aksesoris semua brand. ── */
const APPLE_MARK = /(iphone|ip\s?\d{1,2}\b|ipad|ipod|iwatch|apple\s?watch|macbook|imac|\bapple\b)/i;
const ACCESSORY_SAFE =
  /(tempered|anti\s?gores|protector|guard|softcase|hardcase|casing|case|cover|bumper|holder|stand|stylus|strap|band|charger|kabel|cable|adapter|otg|powerbank|headphone|earphone|airpods|headset|tws|dock)/i;
const APPLE_REPAIR_PART =
  /(lcd|layar|screen|display|baterai|batre|battery|batt\b|kamera|camera|flex|konektor|connector|port\b|speaker|buzzer|mic\b|loudspeaker|receiver|housing|frame|midframe|backdoor|back\s?glass|sim\s?tray|antena|antenna|vibrator|getar|earpiece|digitizer|touchscreen|touch\s?screen|tombol|home\s?button|\bic\b|kaca\s?(kamera|belakang))/i;

/** Sparepart Apple/iPhone → diblokir dari katalog Nevra (ranah service). */
export function isAppleRepairPart(name: string): boolean {
  const n = String(name || "");
  if (!APPLE_MARK.test(n)) return false;
  if (ACCESSORY_SAFE.test(n)) return false;
  return APPLE_REPAIR_PART.test(n);
}

/** Unit perangkat utuh: nama hanya menyebut model perangkat tanpa kata sparepart. */
export function isDeviceUnit(name: string): boolean {
  const n = String(name || "");
  // Item jasa/service selalu diblokir DULU (jangan lolos karena mengandung kata sparepart).
  if (SERVICE_WORDS.test(n)) return true;
  if (PART_WORDS.test(n)) return false;
  return /^(hp|iphone|ipad|ipod|macbook|imac|macbook|mac\s?mini|mac\s?pro|apple\s?watch|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|infinix|nokia|poco|tecno|itel|sony|asus|rog|lenovo|thinkpad|acer|google\s?pixel|huawei|honor)\b[\s\w\d/+.-]*(?:\d{1,3}\s*(?:gb|g|ram|tb))?[\s\w\d/+.-]*$/i.test(n.trim());
}

const fmt = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;

/* ── Panggilan API ICIS ── */

async function apiGet(path: string): Promise<any | null> {
  const { base, token } = getProdukConfig();
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers["x-api-key"] = token;
    const res = await fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function normalizeProduk(json: any, withImage: boolean): ProdukItem[] {
  const arr = Array.isArray(json?.data) ? json.data : [];
  const out: ProdukItem[] = [];
  for (const it of arr) {
    if (!it || typeof it !== "object") continue;
    const name = String(it.name ?? "").trim();
    const price = Number(it.sellPrice ?? 0);
    if (!name || !(price > 0)) continue;
    if (isDeviceUnit(name) || SERVICE_WORDS.test(name)) continue;
    // 09 Okt 2026 (perintah Kapten): sparepart Apple/iPhone DIBLOKIR dari Nevra.
    if (isAppleRepairPart(name)) continue;
    out.push({
      name,
      price,
      stock: Number(it.stock ?? 0) || 0,
      imageUrl: withImage ? String(it.imageUrl ?? it.thumbnailUrl ?? "") || null : null,
      description: String(it.description ?? "").trim(),
      formattedPrice: String(it.formattedPrice ?? "") || fmt(price),
    });
  }
  return out;
}

export async function searchProdukCatalog(q: string, limit = 15): Promise<ProdukItem[]> {
  const cached = queryCache.get(q);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.items;
  const json = await apiGet(`/api/v1/public/search?q=${encodeURIComponent(q)}&limit=${limit}`);
  const items = normalizeProduk(json, true);
  queryCache.set(q, { at: Date.now(), items });
  for (const it of items) {
    if (it.imageUrl) imageMap.set(it.name.toLowerCase(), it.imageUrl);
  }
  return items;
}

export async function searchProdukMaster(q: string, limit = 30): Promise<ProdukItem[]> {
  const json = await apiGet(`/api/v1/public/master-data?q=${encodeURIComponent(q)}&limit=${limit}`);
  return normalizeProduk(json, false);
}

/* ── Kata kunci dari pesan customer ── */

const KW_STOP = new Set([
  "harga", "berapa", "ganti", "service", "servis", "lcd", "layar", "baterai", "batre",
  "battery", "kaca", "back", "glass", "kamera", "speaker", "konektor", "charger",
  "kabel", "tombol", "home", "flexi", "housing", "kak", "bang", "min", "gan", "saya",
  "mau", "ingin", "beli", "estimasi", "biaya", "ongkos", "pasang", "perbaiki", "yang",
  "untuk", "dan", "dengan", "ada", "tidak", "stok", "ready", "readykah", "readykah",
  "cek", "cekkan", "info", "jual", "sparepart", "aksesoris", "hp", "iphone", "samsung",
  "android", "apple", "xiaomi", "oppo", "vivo", "realme", "infinix",
]);

function produkKeywords(body: string): string[] {
  const t = String(body || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const words = t.split(/\s+/).filter((w) => w.length >= 3 && !KW_STOP.has(w));
  return [...new Set(words)].slice(0, 4);
}

function dedupe(items: ProdukItem[]): ProdukItem[] {
  const seen = new Set<string>();
  const out: ProdukItem[] = [];
  for (const it of items) {
    const key = it.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

/** Bangun blok konteks harga gudang untuk prompt Nevra (tanpa link ke customer). */
export async function buildProdukPriceContext(body: string): Promise<string> {
  const keywords = produkKeywords(body);
  if (!keywords.length) return "";
  try {
    let items: ProdukItem[] = [];
    let fromCatalog = false;
    for (const kw of keywords.slice(0, 2)) {
      items.push(...(await searchProdukCatalog(kw, 15)));
    }
    let list = dedupe(items);
    if (list.length) fromCatalog = true;
    if (!list.length) {
      for (const kw of keywords.slice(0, 2)) {
        items.push(...(await searchProdukMaster(kw, 30)));
      }
      list = dedupe(items);
    }
    if (!list.length) return "";
    const lines = list.slice(0, 20).map(
      (it) =>
        `- ${it.name} — ${it.formattedPrice}${fromCatalog && it.imageUrl ? " (ada foto)" : ""}${it.stock > 0 ? ` (stok ${it.stock})` : ""}${it.description ? ` | ${it.description.slice(0, 120).replace(/\s+/g, " ")}` : ""}`
    );
    return (
      `KATALOG PRODUK iKARAL (harga jual resmi dari sistem gudang — sebut harga HANYA yang ada di daftar ini, JANGAN mengarang):\n` +
      lines.join("\n")
    );
  } catch {
    return "";
  }
}

/* ── Foto produk (direktif GAMBAR:) ── */

export function lookupProdukImage(name: string): string | null {
  const n = String(name || "").toLowerCase().trim();
  if (!n) return null;
  if (imageMap.has(n)) return imageMap.get(n)!;
  for (const [key, url] of imageMap.entries()) {
    if (key.includes(n) || n.includes(key)) return url;
  }
  return null;
}

export async function fetchProdukImageBase64(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 8 * 1024 * 1024) return null;
    return buf.toString("base64");
  } catch {
    return null;
  }
}
