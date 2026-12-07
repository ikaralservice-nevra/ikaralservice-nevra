/**
 * Nevra catalog source: POS branch-scoped master data for name/price/stock;
 * photos are accepted only from the approved public POS photo route.
 * The old external product/ICIS endpoint is intentionally not used here.
 */
const {
  mapPosRowsToItems,
  indexPublicCatalogImages,
  sanitizeCatalogQuery,
  normalizePosImageUrl,
} = require("./pos-catalog-policy.cjs") as typeof import("./pos-catalog-policy.cjs");
import { getDb } from "./db";

const CACHE_MS = 60 * 1000;
const POS_PUBLIC_BASE = "https://pos.ikaral.id";

export interface ProdukItem {
  externalId?: string;
  /** SKU/kode barang — dipakai untuk mapping order dan foto publik POS. */
  sku?: string;
  name: string;
  price: number;
  stock: number;
  stockKnown: boolean;
  imageUrl: string | null;
  description: string;
  formattedPrice: string;
}

/** Cache nama/SKU → URL foto POS (untuk direktif GAMBAR: dari AI). */
const imageMap = new Map<string, string>();
const queryCache = new Map<string, { at: number; items: ProdukItem[] }>();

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

/* ── POS = sumber tunggal harga/stok; foto hanya dari katalog publik POS. ── */
const POS_TIMEOUT_MS = 7000;

export function getPosBase(): string {
  return String(process.env.POS_API_URL || "http://127.0.0.1:7100").trim().replace(/\/+$/, "");
}

interface PosRow {
  cabangId?: string;
  kodeBarang?: string;
  namaBarang?: string;
  hargaJual?: string | number;
  stok?: string | number;
  kategori?: { nama?: string } | null;
}

const imageIndexCache = new Map<string, { at: number; images: Map<string, string> }>();

async function searchPosImages(q: string, fresh = false): Promise<Map<string, string>> {
  const query = sanitizeCatalogQuery(q);
  if (!query) return new Map();
  const cacheKey = query.toLowerCase();
  const cached = imageIndexCache.get(cacheKey);
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.images;
  try {
    const url = new URL("/api/public/katalog", POS_PUBLIC_BASE);
    url.searchParams.set("search", query);
    url.searchParams.set("limit", "100");
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "iKARAL-Agent/1.0" },
      signal: AbortSignal.timeout(POS_TIMEOUT_MS),
    });
    if (!res.ok) return new Map();
    const json = (await res.json()) as { data?: Record<string, unknown>[] };
    const images = indexPublicCatalogImages(Array.isArray(json?.data) ? json.data : []);
    imageIndexCache.set(cacheKey, { at: Date.now(), images });
    return images;
  } catch {
    return new Map();
  }
}

async function fetchPosRows(q: string, cabangId: string | null): Promise<PosRow[]> {
  const query = sanitizeCatalogQuery(q);
  if (!query || !cabangId) return [];
  try {
    const key = String(process.env.POS_API_KEY || "").trim();
    // Fail closed: the public price endpoint is not branch-scoped. Without the
    // master.read key, do not mix Palu/Tondano prices or stock.
    if (!key) return [];
    const url = `${getPosBase()}/api/master/barang?search=${encodeURIComponent(query)}&cabangId=${encodeURIComponent(cabangId)}&all=true`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "iKARAL-Agent/1.0",
        "X-Api-Key": key,
      },
      signal: AbortSignal.timeout(POS_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: PosRow[] | { data?: PosRow[] } };
    const arr = Array.isArray(json?.data)
      ? json.data
      : Array.isArray((json?.data as { data?: PosRow[] })?.data)
        ? (json.data as { data: PosRow[] }).data
        : [];
    return arr;
  } catch {
    return [];
  }
}

/** Terjemahan jenis barang ke istilah yang dipakai POS (nama POS memakai singkatan). */
function posTypeQuery(q: string): string {
  const t = String(q ?? "").toLowerCase();
  const map: Array<[RegExp, string]> = [
    [/(baterai|battery|batre|batt|accu)/, "BATT"],
    [/(charger|casan|adapter|adaptor)/, "ADAPTER"],
    [/(tempered|anti\s?gores|kaca)/, "TEMPERED"],
    [/(lcd|layar|screen|touchscreen)/, "LCD"],
    [/(casing|case|cover|sarung|bumper)/, "CASE"],
    [/(kabel|cable)/, "KABEL"],
    [/(speaker|buzzer|mic|earpiece)/, "SPEAKER"],
    [/(kamera|camera|lensa)/, "CAMERA"],
    [/(flexi|flexible|flex)/, "FLEX"],
  ];
  for (const [re, word] of map) if (re.test(t)) return word;
  return "";
}

export async function searchProdukCatalog(
  q: string,
  limit = 15,
  fresh = false,
  cabangId: string | null = null
): Promise<ProdukItem[]> {
  const query = sanitizeCatalogQuery(q);
  if (!query || !cabangId) return [];
  const cacheKey = `${cabangId}|${query.toLowerCase()}`;
  const cached = queryCache.get(cacheKey);
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.items;
  // Price/stock and photo metadata are read from the approved POS API only.
  const [rows, images] = await Promise.all([fetchPosRows(query, cabangId), searchPosImages(query, fresh)]);
  let posItems = mapPosRowsToItems(rows, cabangId, images, limit).items;
  // POS search uses abbreviated type names (BATT/ADAPTER/…); retry the same branch only.
  if (!posItems.length) {
    const alt = sanitizeCatalogQuery(posTypeQuery(query));
    if (alt) {
      const [altRows, altImages] = await Promise.all([fetchPosRows(alt, cabangId), searchPosImages(alt, fresh)]);
      posItems = mapPosRowsToItems(altRows, cabangId, altImages, limit).items;
    }
  }
  const items = posItems.filter((it) => !isDeviceUnit(it.name) && !SERVICE_WORDS.test(it.name) && !isAppleRepairPart(it.name));
  queryCache.set(cacheKey, { at: Date.now(), items });
  for (const it of items) {
    if (it.imageUrl) {
      imageMap.set(it.name.toLowerCase(), it.imageUrl);
      if (it.sku) imageMap.set(it.sku.toLowerCase(), it.imageUrl);
    }
  }
  return items;
}

/* ── Query API dari pesan customer: jangan buang merek/model/kode pendek seperti BT/BP42. ── */
const API_INTENT_STOP = new Set([
  "saya", "aku", "mau", "ingin", "beli", "order", "pesan", "kak", "bang", "min", "gan",
  "berapa", "harga", "stok", "ready", "tersedia", "cek", "cekkan", "info", "tolong", "dong", "ya",
  "apakah", "bisa", "boleh", "coba", "maksud", "maaf", "salah", "iya", "ok", "oke", "cod", "lihat", "lihatkan", "kirim", "gambar", "foto", "nya", "yang", "untuk", "dan",
  "dengan", "ada", "tidak", "merk", "merek", "brand", "produk", "barang", "saja", "dulu", "nih", "sudah", "udah", "saya",
  // 14 Okt 2026 (fix pencarian): basa-basi & singkatan umum — jangan sampai ikut jadi query API.
  "mw", "ta", "tanya", "tny", "tnya", "nanya", "nyk", "mnta", "donk", "dunk", "brp", "brpa", "dgn", "dng", "utk", "yg", "sy", "sya", "bs", "bsa", "gmn",
  "gimana", "klo", "kalo", "kalau", "msh", "msih", "masi", "masih", "tdk", "ga", "gak", "ngga", "nggak",
  "engga", "bgt", "banget", "sdh", "blm", "belum", "udh", "dah", "deh", "sih", "lah", "kah", "kok",
  "pasang", "sekalian", "mohon", "kk", "dek", "mas", "mbak", "pak", "om", "tante", "semua", "apa",
  "juga", "kayak", "kaya", "gitu", "gini", "yah", "yaa", "sherlok", "serlok", "shareloc", "sherlock",
  "lokasi", "alamat", "ongkir", "sampai", "sini", "situ", "sana", "bantu", "bantuin", "kasi", "kasih",
]);
const API_PRODUCT_TYPES = new Set([
  "battery", "baterai", "batre", "batt", "lcd", "layar", "screen", "charger", "casan", "casing",
  "case", "tempered", "glass", "kabel", "cable", "adapter", "adaptor", "speaker", "kamera", "camera",
  // 12 Nov 2026 (GO LIVE): tipe produk populer yang dulu tidak dikenali → konteks kosong.
  "tws", "headset", "earphone", "earbuds", "airpods", "powerbank", "hp", "handphone", "tablet",
  "laptop", "notebook", "macbook", "keyboard", "mouse", "stylus", "tombol", "flexible", "flexi",
  "housing", "frame", "backdoor", "buzzer", "mic", "konektor", "port", "sim", "tray", "antena",
  "vibrator", "getar", "lensa", "bazel", "bezel", "glass", "anti", "gores", "otg", "dongle",
]);
const API_SPELLING: Record<string, string> = {
  battrey: "battery", batrey: "battery", batterai: "battery", batrai: "battery", batre: "battery",
  batery: "battery", bateray: "battery", batrei: "battery",
  // 17 Okt 2026 (fix salah ketik charger — sering jadi penyebab pencarian kosong)
  cahrger: "charger", carjer: "charger", chager: "charger", chrger: "charger", charge: "charger",
  casan: "charger", cas: "charger", chargeran: "charger", chas: "charger",
  adaptor: "adapter",
};
const API_BRANDS = new Set(["xiaomi", "redmi", "poco", "vivo", "oppo", "samsung", "realme", "infinix", "tecno", "itel", "nokia", "asus", "huawei", "honor", "iphone", "ipad", "macbook", "apple", "bt"]);

function produkQueries(texts: string[]): string[] {
  const out: string[] = [];
  const pushQ = (q: string) => {
    const s = q.trim();
    if (s && !out.includes(s) && out.length < 7) out.push(s);
  };
  for (const raw0 of texts) {
    // 5 Nov 2026 (perintah Kapten): normalisasi frasa "tipe c/type c/port c"
    // → "usb-c" supaya pencarian master POS menemukan kabel/charger USB-C
    // (sebelumnya "tipe c" dipecah jadi "tipe"+"c" dan hasilnya kosong).
    const raw = String(raw0 ?? "")
      .replace(/\b(?:tipe|type|kepala|colokan|port|slot)\s*c\b/gi, "usb-c")
      .replace(/\bc\s*type\b/gi, "usb-c");
    const words = String(raw ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => {
        const simple = w.replace(/(?:nya|kah|kan)$/i, "");
        return API_SPELLING[simple] ?? simple;
      })
      // Angka model 1 digit (iPhone 9? Redmi 9, Note 8) HARUS dipertahankan.
      .filter((w) => !/^\d{10,}$/.test(w) && (w.length >= 2 || /^\d+$/.test(w)) && !API_INTENT_STOP.has(w));
    if (!words.length) continue;
    // Abaikan kalimat basa-basi/follow-up ("boleh lihat fotonya?", "maksud saya", "COD bisa?");
    // hanya cari jika ada tipe produk, merek, atau token model/SKU.
    if (!words.some((w) => API_PRODUCT_TYPES.has(w) || API_BRANDS.has(w) || /\d/.test(w))) continue;
    // 17 Okt 2026 (perintah Kapten): frasa UTUH dgn kata tipe produk diikutkan lebih dulu
    // ("charger iphone" harus ketemu, bukan dipecah jadi "iphone" saja) — perbaikan kasus
    // agent menjawab "kosong" padahal barangnya ada di katalog/master.
    pushQ(words.slice(0, 5).join(" "));
    // Buang kata kategori agar frasa makin cocok: "baterai Vivo S1 Pro" → "vivo s1 pro".
    const identity = words.filter((w) => !API_PRODUCT_TYPES.has(w));
    const anchor = identity.length ? identity : words;
    // 14 Okt 2026 (fix API string utuh): coba beberapa variasi frasa — panjang → pendek.
    // API mencocokkan substring utuh, jadi frasa panjang yang "putus" (mis. "...pro k3...")
    // sering kosong; frasa pendek memastikan minimal "merek + model" tetap ketemu.
    pushQ(anchor.slice(0, 4).join(" "));
    pushQ(anchor.slice(0, 3).join(" "));
    pushQ(anchor.slice(0, 2).join(" "));
    pushQ(anchor.slice(-3).join(" "));
    pushQ(anchor.slice(-2).join(" "));
    // Cadangan terakhir: merek saja (hasil luas bila frasa spesifik tidak menemukan apa pun).
    const brand = words.find((w) => API_BRANDS.has(w));
    if (brand && brand.length >= 3) pushQ(brand);
    // 12 Nov 2026 (GO LIVE): fallback token tunggal — frasa dua kata yang tidak ada
    // di nama barang (mis. "tws papada") dulu menghasilkan konteks kosong.
    for (const t of [...words].sort((a, b) => b.length - a.length)) {
      if (out.length >= 7) break;
      if (t.length >= 4) pushQ(t);
    }
    if (out.length >= 7) break;
  }
  return out;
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

/* ── RANKING RELEVANSI (12 Nov 2026, perintah Kapten) ──────────────────────
   API master POS mencocokkan substring dengan urutan database, sehingga
   query "charger samsung 25w" mengembalikan flexi cable / board+C/C / anti gores
   dan agent tidak berani menyebut harga. Di sini hasil diurutkan: tipe produk,
   merek, model, stok siap, ketersediaan foto. Barang yang tidak relevan turun. */
const TYPE_SYNONYMS: string[][] = [
  ["baterai", "battery", "batt", "batre", "batrey", "batery", "accu"],
  ["lcd", "layar", "screen", "touchscreen", "ts"],
  ["charger", "adapter", "adaptor", "casan", "fullset", "kepala"],
  ["kabel", "cable"],
  ["headset", "earphone", "tws", "airpods", "earbuds", "handsfree"],
  ["powerbank", "power"],
  ["casing", "case", "housing", "cover", "bumper", "softcase", "hardcase"],
  ["tempered", "glass", "kaca", "gores", "protector"],
  ["kamera", "camera", "lensa"],
  ["flexi", "flexible", "flex"],
  ["speaker", "buzzer", "mic", "earpiece", "receiver"],
  ["konektor", "connector", "port", "board"],
  ["tombol", "onoff", "volume"],
  ["backdoor", "backglass", "bezel", "bazel", "frame", "middle"],
];
const TYPE_PATTERNS: RegExp[] = [
  /(baterai|battery|batt|batre|batrey|accu)/i,
  /(lcd|layar|touchscreen|\bts\b)/i,
  /(charger|adapter|adaptor|fullset|casan)/i,
  /(kabel|cable)/i,
  /(headset|earphone|tws|airpods|earbuds|handsfree)/i,
  /(powerbank|power\s?bank)/i,
  /(casing|case|housing|cover|bumper)/i,
  /(tempered|anti\s?gores|glass|kaca)/i,
  /(kamera|camera|lensa)/i,
  /(flexi|flexible)/i,
  /(speaker|buzzer|\bmic\b|earpiece|receiver)/i,
  /(konektor|connector|port\b|board)/i,
  /(tombol|on\s?off|volume)/i,
  /(backdoor|backglass|bezel|bazel|frame|middle)/i,
];

function queryWords(texts: string[]): string[] {
  const out: string[] = [];
  for (const raw of texts) {
    const words = String(raw ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.replace(/(?:nya|kah|kan)$/i, ""))
      .map((w) => API_SPELLING[w] ?? w)
      .filter((w) => !/^\d{10,}$/.test(w) && (w.length >= 2 || /^\d+$/.test(w)) && !API_INTENT_STOP.has(w));
    for (const w of words) if (!out.includes(w)) out.push(w);
  }
  return out;
}

function relevanceScore(item: ProdukItem, tokens: string[]): number {
  const n = String(item.name || "").toLowerCase();
  let score = 0;
  for (const t of tokens) {
    if (t.length < 2 && !/^\d+$/.test(t)) continue;
    if (n.includes(t)) {
      score += API_BRANDS.has(t) ? 4 : 3;
      continue;
    }
    const groups = TYPE_SYNONYMS.map((g, i) => (g.includes(t) ? i : -1)).filter((i) => i >= 0);
    if (groups.some((i) => TYPE_PATTERNS[i].test(n))) score += 3;
  }
  if (item.stockKnown && item.stock > 0) score += 6;
  if (item.imageUrl) score += 2;
  // 29 Nov 2026: bila customer menyebut JENIS barang (baterai/charger/LCD/…),
  // jenis itu harus menang atas merek. Tanpa ini "baterai redmi 9" bisa
  // memunculkan anti gores Redmi 9 di baris pertama.
  const askedGroups = new Set<number>();
  for (const t of tokens) {
    TYPE_SYNONYMS.forEach((g, i) => {
      if (g.includes(t)) askedGroups.add(i);
    });
  }
  if (askedGroups.size) {
    const match = [...askedGroups].some((i) => TYPE_PATTERNS[i].test(n));
    score += match ? 8 : -8;
  }
  // Anti gores / case hanya dinaikkan bila customer memang mencarinya.
  const asksProtection = tokens.some((t) => /(tempered|glass|kaca|gores|case|casing|cover|sarung)/.test(t));
  if (!asksProtection && /(anti\s?gores|tempered|\bcase\b|softcase|hardcase|casing)/i.test(n)) score -= 6;
  return score;
}

/** Filter jenis: bila customer menyebut jenis (baterai/charger/LCD/…), buang
 *  barang jenis lain dari konteks — mencegah "baterai" dijawab anti gores. */
function filterByTypeIntent(items: ProdukItem[], texts: string[]): ProdukItem[] {
  const tokens = queryWords(texts);
  const asked = new Set<number>();
  for (const t of tokens) {
    TYPE_SYNONYMS.forEach((g, i) => {
      if (g.includes(t)) asked.add(i);
    });
  }
  if (!asked.size) return items;
  const matching = items.filter((it) => [...asked].some((i) => TYPE_PATTERNS[i].test(String(it.name || ""))));
  return matching.length ? matching : items;
}

/** Urutkan hasil pencarian sesuai relevansi + buang duplikat nama. */
function rankItems(items: ProdukItem[], texts: string[]): ProdukItem[] {
  const tokens = queryWords(texts);
  const seen = new Set<string>();
  const unique = items.filter((it) => {
    const key = String(it.name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const scored = unique.map((it) => ({ it, s: relevanceScore(it, tokens) }));
  scored.sort((a, b) => b.s - a.s);
  return scored.map((x) => x.it);
}

/** Deskripsi hanya dipakai bila topiknya cocok dengan nama barang.
 *  Deskripsi katalog dapat keliru, jadi deskripsi yang tidak nyambung JANGAN dimasukkan ke prompt agent. */
const BRAND_WORDS = ["iphone", "ipad", "macbook", "apple", "samsung", "xiaomi", "redmi", "poco", "oppo", "vivo", "realme", "infinix", "tecno", "itel", "asus", "nokia", "honor", "huawei", "vgen", "papada", "lenovo", "sony"];

function brandSet(text: string): Set<string> {
  const n = String(text || "").toLowerCase();
  const out = new Set<string>();
  for (const b of BRAND_WORDS) if (n.includes(b)) out.add(b === "iphone" || b === "ipad" || b === "macbook" ? "apple" : b);
  return out;
}

function typeGroups(text: string): Set<number> {
  const n = String(text || "").toLowerCase();
  const out = new Set<number>();
  TYPE_PATTERNS.forEach((re, i) => { if (re.test(n)) out.add(i); });
  return out;
}

/** Jenis barang UTAMA = pola yang paling awal muncul (nama POS menaruh kata inti di depan:
 *  "BATT ...", "LCD+TS ...", "ADAPTER ..."). Dipakai menolak deskripsi yang topiknya beda. */
function primaryGroup(text: string): number {
  const n = String(text || "").toLowerCase();
  let best = -1;
  let bestPos = Number.POSITIVE_INFINITY;
  TYPE_PATTERNS.forEach((re, i) => {
    const m = re.exec(n);
    if (m && m.index < bestPos) { bestPos = m.index; best = i; }
  });
  return best;
}

function safeDescription(name: string, desc: string): string {
  const d = String(desc || "").trim();
  if (!d) return "";
  // (1) merek tidak boleh bertentangan
  const nb = brandSet(name);
  const dbrand = brandSet(d);
  for (const b of dbrand) if (nb.size && !nb.has(b)) return "";
  // (2) topik/jenis barang tidak boleh bertentangan (bandingkan jenis UTAMA)
  const np = primaryGroup(name);
  const dp = primaryGroup(d);
  if (np >= 0 && dp >= 0 && np !== dp) return "";
  const nt = typeGroups(name);
  const dt = typeGroups(d);
  if (nt.size && dt.size) {
    let overlap = 0;
    for (const g of dt) if (nt.has(g)) overlap++;
    if (!overlap) return "";
  }
  // (3) minimal ada kesamaan kata nyata
  const words = (v: string) =>
    new Set(
      String(v || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 3)
    );
  const nw = words(name);
  let common = 0;
  for (const w of words(d)) if (nw.has(w)) common++;
  if (common < 1) return "";
  return d.slice(0, 80).replace(/\s+/g, " ");
}

/** Kata kunci alternatif (fungsi sama) dari pesan customer: tipe produk dulu, lalu merek. */
function produkAlternativeQueries(texts: string[]): string[] {
  const types: string[] = [];
  const brands: string[] = [];
  for (const raw of texts) {
    const words = String(raw ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    for (const w of words) {
      const simple = w.replace(/(?:nya|kah|kan)$/i, "");
      const fixed = API_SPELLING[simple] ?? simple;
      if (API_PRODUCT_TYPES.has(fixed) && !types.includes(fixed)) types.push(fixed);
      else if (API_BRANDS.has(fixed) && !brands.includes(fixed)) brands.push(fixed);
    }
  }
  return [...types, ...brands].slice(0, 3);
}

/** 17 Okt 2026: barang pengganti (fungsi sama) yang ready — untuk anti-jawaban-kosong. */
export async function searchProdukAlternatives(
  texts: string[],
  limit = 3,
  cabangId: string | null = null
): Promise<ProdukItem[]> {
  try {
    const altQueries = produkAlternativeQueries(texts);
    if (!altQueries.length || !cabangId) return [];
    const altSets = await Promise.all(altQueries.map((q) => searchProdukCatalog(q, 10, true, cabangId)));
    return dedupe(altSets.flat()).filter((it) => it.stockKnown && it.stock > 0).slice(0, limit);
  } catch {
    return [];
  }
}

/** Cek foto lokal terverifikasi (produk/gallery marketing) untuk satu item POS. */
function localPhotoAvailable(sku: string | undefined, name: string): boolean {
  try {
    const db = getDb();
    const row = db
      .prepare(`SELECT id, image FROM products WHERE active = 1 AND (sku = ? OR lower(name) = lower(?)) LIMIT 1`)
      .get(String(sku || "").trim(), String(name || "").trim()) as { id?: string; image?: string } | undefined;
    if (!row) return false;
    if (String(row.image || "").trim()) return true;
    const gal = db.prepare(`SELECT 1 FROM gallery WHERE product_id = ? AND data != '' LIMIT 1`).get(String(row.id));
    return !!gal;
  } catch {
    return false;
  }
}

/** Bangun konteks hanya dari POS cabang aktif; stok 0/unknown selalu eksplisit. */
export async function buildProdukPriceContext(
  body: string,
  recentBodies: string[] = [],
  cabangId: string | null = null
): Promise<string> {
  const queries = produkQueries([body, ...recentBodies]);
  if (!queries.length) return "";
  const lastQuery = queries[0];
  let list: ProdukItem[] = [];
  if (!cabangId) {
    return "DATA STOK INTERNAL: cabang POS untuk percakapan ini belum terpetakan. Jangan sebut harga/stok atau membuat order; minta admin memeriksa cabang toko.";
  }
  try {
    // 14 Okt 2026: frasa spesifik dulu (maks 3 kandidat, paralel); kandidat tambahan
    // (termasuk merek saja) hanya dicoba bila ketiganya kosong.
    const phraseQueries = queries.slice(0, 3);
    const extraQueries = queries.slice(3);
    list = dedupe((await Promise.all(phraseQueries.map((q) => searchProdukCatalog(q, 20, false, cabangId)))).flat());
    if (!list.length) {
      for (const q of extraQueries) {
        const res = await searchProdukCatalog(q, 20, false, cabangId);
        if (res.length) {
          list = dedupe(res);
          break;
        }
      }
    }
    // 12 Nov 2026: urutkan menurut relevansi (tipe/merek/model/stok/foto) + buang duplikat.
    list = rankItems(list, [body, ...recentBodies]);
    list = filterByTypeIntent(list, [body, ...recentBodies]);
  } catch {
    list = [];
  }

  // 17 Okt 2026 (perintah Kapten): agent TIDAK BOLEH balas "kosong" tanpa tawaran.
  // Bila tidak ada hasil ATAU semua hasil stok 0 → cari barang fungsi sama yang ready.
  const hasReady = list.some((it) => it.stockKnown && it.stock > 0);
  const alternatives = hasReady ? [] : await searchProdukAlternatives([body, ...recentBodies], 6, cabangId);
  const altBlock = alternatives.length
    ? `\nALTERNATIF FUNGSI SAMA YANG READY (stok > 0):\n` +
      alternatives.map((it) => `- ${it.name} — ${it.formattedPrice} — stok ${it.stock} pcs (ready)${it.imageUrl || localPhotoAvailable(it.sku, it.name) ? " — foto siap dikirim" : " — tanpa foto"}`).join("\n") +
      `\nWAJIB: bila barang yang dicari tidak ready/tidak ketemu, JANGAN pernah balas hanya "kosong" — tawarkan dulu alternatif di atas yang fungsinya sama (bilang natural, tanpa kata "katalog"/"sistem"), baru minta tipe/model lebih lengkap bila perlu.`
    : "";

  if (!list.length) {
    return (
      `DATA STOK INTERNAL (istilah ini hanya untukmu — JANGAN pernah diucapkan ke pelanggan): tidak ada hasil untuk pencarian "${lastQuery}". ` +
      `Jangan gunakan data lokal, ingatan, atau pesan lama untuk menyatakan harga/stok. Jangan menjanjikan stok, waktu restock, atau membuat ORDER tanpa hasil POS yang valid. Tawarkan hanya alternatif ready di bawah; bila kosong, minta tipe/model lebih lengkap.` +
      altBlock
    );
  }
  const lines = list.slice(0, 8).map((it) => {
    const stockText = !it.stockKnown
      ? "stok tidak terbaca — jangan nyatakan ready"
      : it.stock > 0
        ? `stok ${it.stock} pcs (ready)`
        : "stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock";
    const desc = safeDescription(it.name, it.description);
    const photo = it.imageUrl || localPhotoAvailable(it.sku, it.name);
    return `- ${it.name} — ${it.formattedPrice} — ${stockText}${photo ? " — foto siap dikirim (tawarkan ke customer bila relevan)" : " — tanpa foto"}${desc ? ` | ${desc}` : ""}`;
  });
  return (
    `DATA STOK INTERNAL (satu-satunya sumber nama, harga jual, dan stok cabang — istilah ini JANGAN diucapkan ke pelanggan). ` +
    `Gunakan hanya nilai berikut. Stok 0/tidak terbaca = jangan menyatakan ready, menjanjikan waktu restock, atau membuat ORDER. ` +
    (hasReady ? "" : "Tidak ada hasil yang ready di daftar ini — tawarkan hanya ALTERNATIF POS yang ready; jangan buat ORDER. ") +
    `JANGAN menunda respons dengan janji pengecekan manual; jawab singkat dengan bahasa toko santai:\n` +
    lines.join("\n") +
    altBlock
  );
}

function matchProdukName(query: string, items: ProdukItem[]): ProdukItem | null {
  const norm = (s: string) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  const q = norm(query);
  if (!q) return null;
  const exact = items.find((it) => norm(it.name) === q);
  if (exact) return exact;
  const ignored = new Set(["battery", "baterai", "battrey", "batre", "batt", "part", "parts", "accessories", "accessory", "ori", "syx", "gmx", "incell", "oem", "for", "dan", "untuk", "dengan"]);
  const tokens = (s: string) =>
    norm(s)
      .split(" ")
      .filter((w) => w.length >= 2 && !ignored.has(w) && !/^\d{3,5}mah$/.test(w));
  const qt = [...new Set(tokens(q))];
  if (!qt.length) return null;
  // Token lengkap (TANPA ignore) untuk membedakan grade: GMX vs SYX vs INCEL.
  const qtAll = [...new Set(tokens(q).concat(q.split(" ").filter((w) => w.length >= 2)))];
  const ranked = items.map((it) => {
    const itemTokens = new Set(tokens(it.name));
    const matched = qt.filter((w) => itemTokens.has(w) || [...itemTokens].some((v) => v.startsWith(w) || w.startsWith(v))).length;
    const allTokens = new Set(norm(it.name).split(" ").filter(Boolean));
    const matchedAll = qtAll.filter((w) => allTokens.has(w)).length;
    return { it, score: matched / qt.length, scoreAll: qtAll.length ? matchedAll / qtAll.length : 0 };
  }).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // 12 Nov 2026 (GO LIVE): dulu hasil seri → null (order gagal padahal barang ada).
    // Sekarang: grade yang paling cocok dulu, lalu stok ready, lalu nama terpendek.
    if (b.scoreAll !== a.scoreAll) return b.scoreAll - a.scoreAll;
    const as = a.it.stockKnown && a.it.stock > 0 ? 1 : 0;
    const bs = b.it.stockKnown && b.it.stock > 0 ? 1 : 0;
    if (bs !== as) return bs - as;
    return String(a.it.name).length - String(b.it.name).length;
  });
  const top = ranked[0];
  if (!top || top.score < 0.75) return null;
  return top.it;
}

function produkOrderQueries(name: string): string[] {
  const text = String(name ?? "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
  const words = text.split(" ").filter(Boolean);
  const brands = new Set(["xiaomi", "redmi", "poco", "vivo", "oppo", "samsung", "realme", "infinix", "tecno", "itel", "nokia", "asus", "huawei", "honor"]);
  const queries: string[] = [];
  // 12 Nov 2026 (GO LIVE): nama UTUH dari data agent dicoba lebih dulu — API mencocokkan
  // substring, jadi nama persis hampir selalu ketemu (dulu order gagal walau barang ada).
  if (text.length >= 4) queries.push(String(name ?? "").trim());
  const bi = words.findIndex((w) => brands.has(w));
  if (bi >= 0) {
    const next = words.slice(bi + 1).filter((w) => !["battery", "baterai", "battrey", "batre", "bt-accessories", "ori", "premium", "syx"].includes(w));
    if (next.length >= 2) queries.push([words[bi], ...next.slice(0, 2)].join(" "));
    else if (next.length) queries.push([words[bi], ...next].join(" "));
  }
  const codes = words.filter((w) => /^[a-z]{1,6}[a-z0-9-]*\d[a-z0-9-]*$/i.test(w) && w.length >= 2);
  for (const code of codes.slice(0, 1)) if (!queries.includes(code)) queries.push(code);
  // 14 Okt 2026: variasi frasa bersih (merek+model dst) + cadangan — validasi order jangan zonk.
  for (const q of produkQueries([name])) {
    if (!queries.includes(q) && queries.length < 5) queries.push(q);
  }
  return [...new Set(queries)].slice(0, 5);
}

/** Validasi order ulang terhadap API fresh; katalog lokal hanya dipakai untuk productId internal kasir. */
export async function resolveProdukForOrder(name: string, cabangId: string | null = null): Promise<ProdukItem | null> {
  if (!cabangId) return null;
  const queries = produkOrderQueries(name);
  const sets = await Promise.all(queries.map((q) => searchProdukCatalog(q, 30, true, cabangId)));
  return matchProdukName(name, dedupe(sets.flat()));
}

/* ── Foto produk (direktif GAMBAR:) ── */

export function lookupProdukImage(name: string): string | null {
  const n = String(name || "").toLowerCase().trim();
  if (!n) return null;
  if (imageMap.has(n)) return imageMap.get(n)!;
  for (const [key, url] of imageMap.entries()) {
    if (key.includes(n) || n.includes(key)) return url;
  }
  // 16 Okt 2026 (perintah Kapten): fuzzy per-kata — nama di direktif GAMBAR AI
  // jarang persis dengan nama produk API (panjang). Cocokkan semua kata kunci.
  const words = n.split(/\s+/).filter((w) => w.length > 2);
  if (words.length >= 2) {
    for (const [key, url] of imageMap.entries()) {
      if (words.every((w) => key.includes(w))) return url;
    }
  }
  return null;
}

export async function fetchProdukImageBase64(url: string): Promise<string | null> {
  try {
    const safeUrl = normalizePosImageUrl(url);
    if (!safeUrl) return null;
    const res = await fetch(safeUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 8 * 1024 * 1024) return null;
    return buf.toString("base64");
  } catch {
    return null;
  }
}
