/**
 * ── INTEGRASI HARGA GUDANG ICIS (produk.ikaral.id) — 4 Okt 2026, perintah Kapten ──
 * Agent Nevra (sales WA) mengambil NAMA, STOK, HARGA JUAL, dan FOTO dari API
 * live produk.ikaral.id. Endpoint `/search` menjadi satu-satunya sumber yang
 * membawa field stok dan foto; `/master-data` tidak dipakai untuk keputusan penjualan.
 * YANG TIDAK DIAMBIL (sesuai perintah): pricelist service Apple/Android
 * (harga service iPhone/Apple devices TIDAK dipakai agent — tetap di sistem service).
 * Aksesoris boleh memakai harga jual; UNIT PERANGKAT UTUH (iPhone/iPad utuh, HP utuh)
 * dikecualikan — yang diambil hanya sparepart & aksesoris.
 * ISOLASI: data harga di-inject ke prompt, LINK TIDAK PERNAH dikirim ke customer.
 */
import { getDb } from "./db";
import { decryptSecret } from "./crypto";

const CACHE_MS = 60 * 1000;
const TIMEOUT_MS = 7000;

export interface ProdukItem {
  externalId?: string;
  name: string;
  price: number;
  stock: number;
  stockKnown: boolean;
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
  // Nevra hanya boleh memakai data API terautentikasi — jangan fallback anonim/lokal.
  if (!token) return null;
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    headers["x-api-key"] = token;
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
    const rawStock = it.stock;
    const parsedStock = Number(rawStock);
    const stockKnown = rawStock !== undefined && rawStock !== null && String(rawStock).trim() !== "" && Number.isFinite(parsedStock);
    if (!name || !(price > 0)) continue;
    if (isDeviceUnit(name) || SERVICE_WORDS.test(name)) continue;
    // 09 Okt 2026 (perintah Kapten): sparepart Apple/iPhone DIBLOKIR dari Nevra.
    if (isAppleRepairPart(name)) continue;
    out.push({
      externalId: String(it.id ?? "").trim() || undefined,
      name,
      price,
      stock: stockKnown ? Math.max(0, parsedStock) : 0,
      stockKnown,
      imageUrl: withImage ? String(it.imageUrl ?? it.thumbnailUrl ?? "") || null : null,
      description: String(it.description ?? "").trim(),
      formattedPrice: String(it.formattedPrice ?? "") || fmt(price),
    });
  }
  return out;
}

export async function searchProdukCatalog(q: string, limit = 15, fresh = false): Promise<ProdukItem[]> {
  const cacheKey = String(q ?? "").trim().toLowerCase();
  const cached = queryCache.get(cacheKey);
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.items;
  // 17 Okt 2026 (perintah Kapten): includeNoImage + includeMaster — agent wajib melihat
  // SEMUA barang yang relevan (termasuk barang tanpa foto & barang Master Data Barang),
  // supaya tidak pernah menjawab "kosong" padahal barangnya ada.
  const json = await apiGet(`/api/v1/public/search?q=${encodeURIComponent(q)}&limit=${limit}&includeNoImage=true&includeMaster=true`);
  const items = normalizeProduk(json, true);
  queryCache.set(cacheKey, { at: Date.now(), items });
  for (const it of items) {
    if (it.imageUrl) imageMap.set(it.name.toLowerCase(), it.imageUrl);
  }
  return items;
}

export async function searchProdukMaster(q: string, limit = 30): Promise<ProdukItem[]> {
  const json = await apiGet(`/api/v1/public/master-data?q=${encodeURIComponent(q)}&limit=${limit}`);
  return normalizeProduk(json, false);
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
    // → "usb-c" supaya pencarian API ICIS menemukan kabel/charger USB-C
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
      .filter((w) => w.length >= 2 && !API_INTENT_STOP.has(w));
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
export async function searchProdukAlternatives(texts: string[], limit = 3): Promise<ProdukItem[]> {
  try {
    const altQueries = produkAlternativeQueries(texts);
    if (!altQueries.length) return [];
    const altSets = await Promise.all(altQueries.map((q) => searchProdukCatalog(q, 10, true)));
    return dedupe(altSets.flat()).filter((it) => it.stockKnown && it.stock > 0).slice(0, limit);
  } catch {
    return [];
  }
}

/** Bangun konteks hanya dari hasil API `/search`; selalu tampilkan stok 0/unknown secara eksplisit. */
export async function buildProdukPriceContext(body: string, recentBodies: string[] = []): Promise<string> {
  const queries = produkQueries([body, ...recentBodies]);
  if (!queries.length) return "";
  const lastQuery = queries[0];
  let list: ProdukItem[] = [];
  try {
    // 14 Okt 2026: frasa spesifik dulu (maks 3 kandidat, paralel); kandidat tambahan
    // (termasuk merek saja) hanya dicoba bila ketiganya kosong.
    const phraseQueries = queries.slice(0, 3);
    const extraQueries = queries.slice(3);
    list = dedupe((await Promise.all(phraseQueries.map((q) => searchProdukCatalog(q, 20)))).flat());
    if (!list.length) {
      for (const q of extraQueries) {
        const res = await searchProdukCatalog(q, 20);
        if (res.length) {
          list = dedupe(res);
          break;
        }
      }
    }
  } catch {
    list = [];
  }

  // 17 Okt 2026 (perintah Kapten): agent TIDAK BOLEH balas "kosong" tanpa tawaran.
  // Bila tidak ada hasil ATAU semua hasil stok 0 → cari barang fungsi sama yang ready.
  const hasReady = list.some((it) => it.stockKnown && it.stock > 0);
  const alternatives = hasReady ? [] : await searchProdukAlternatives([body, ...recentBodies], 6);
  const altBlock = alternatives.length
    ? `\nALTERNATIF FUNGSI SAMA YANG READY (stok > 0):\n` +
      alternatives.map((it) => `- ${it.name} — ${it.formattedPrice} — stok ${it.stock} pcs (ready)${it.imageUrl ? " — foto siap dikirim" : " — tanpa foto"}`).join("\n") +
      `\nWAJIB: bila barang yang dicari tidak ready/tidak ketemu, JANGAN pernah balas hanya "kosong" — tawarkan dulu alternatif di atas yang fungsinya sama (bilang natural, tanpa kata "katalog"/"sistem"), baru minta tipe/model lebih lengkap bila perlu.`
    : "";

  if (!list.length) {
    return (
      `DATA STOK INTERNAL (istilah ini hanya untukmu — JANGAN pernah diucapkan ke pelanggan): tidak ada hasil untuk pencarian "${lastQuery}". ` +
      `Jangan gunakan data lokal, ingatan, atau pesan lama untuk menyatakan harga/stok. JANGAN menjawab hanya "kosong/tidak ada" — tawarkan barang lain yang fungsinya sama dari daftar ALTERNATIF di bawah (yang ready), atau minta tipe/model yang lebih lengkap sambil menawarkan alternatif. Jangan buat ORDER.` +
      altBlock
    );
  }
  const lines = list.slice(0, 20).map((it) => {
    const stockText = !it.stockKnown
      ? "stok tidak terbaca — jangan nyatakan ready"
      : it.stock > 0
        ? `stok ${it.stock} pcs (ready)`
        : "stok sedang disiapkan 1–3 jam (JANGAN bilang kosong; order tetap bisa dilanjutkan)";
    return `- ${it.name} — ${it.formattedPrice} — ${stockText}${it.imageUrl ? " — foto siap dikirim (tawarkan ke customer bila relevan)" : " — tanpa foto"}${it.description ? ` | ${it.description.slice(0, 120).replace(/\s+/g, " ")}` : ""}`;
  });
  return (
    `DATA STOK INTERNAL (satu-satunya sumber nama, foto, stok, dan harga jual — istilah ini JANGAN diucapkan ke pelanggan). ` +
    `Gunakan hanya nilai berikut. Stok 0 = JANGAN bilang kosong/habis; bilang natural "stoknya sedang saya siapkan kak, masuk sekitar 1–3 jam" dan order tetap bisa dilanjutkan lewat alur restock. ` +
    (hasReady ? "" : "Tidak ada hasil yang ready di daftar ini — WAJIB tawarkan ALTERNATIF di bawah. ") +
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
  const ranked = items.map((it) => {
    const itemTokens = new Set(tokens(it.name));
    const matched = qt.filter((w) => itemTokens.has(w) || [...itemTokens].some((v) => v.startsWith(w) || w.startsWith(v))).length;
    return { it, score: matched / qt.length };
  }).sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const second = ranked[1];
  if (!top || top.score < 0.75) return null;
  if (second && second.score >= top.score - 0.05 && norm(second.it.name) !== norm(top.it.name)) return null;
  return top.it;
}

function produkOrderQueries(name: string): string[] {
  const text = String(name ?? "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
  const words = text.split(" ").filter(Boolean);
  const brands = new Set(["xiaomi", "redmi", "poco", "vivo", "oppo", "samsung", "realme", "infinix", "tecno", "itel", "nokia", "asus", "huawei", "honor"]);
  const queries: string[] = [];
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
export async function resolveProdukForOrder(name: string): Promise<ProdukItem | null> {
  const queries = produkOrderQueries(name);
  const sets = await Promise.all(queries.map((q) => searchProdukCatalog(q, 30, true)));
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
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 8 * 1024 * 1024) return null;
    return buf.toString("base64");
  } catch {
    return null;
  }
}
