/**
 * ── PENCARIAN FUZZY KATALOG (29 Agu 2026, perintah Kapten) ──
 * Nama barang TIDAK harus sama persis — skor dihitung dari:
 *  - token nama yang cocok (kata utuh / awalan mirip)
 *  - token kategori yang cocok (kategori = sinyal kuat)
 *  - pola model HP ("oppo a57", "iphone 12 pro max") diberi bobot ekstra
 * Dipakai oleh: konteks katalog AI agent + pencocokan foto (OCR+Gemini).
 */

import type { DatabaseSync } from "node:sqlite";

export interface ProductRow {
  id: string;
  sku?: string;
  name: string;
  price: number;
  stock: number;
  unit?: string;
  category: string;
  variant_group?: string;
}

export interface RankedProduct {
  product: ProductRow;
  score: number;
}

const STOPWORDS = new Set([
  "berapa", "harga", "harga nya", "stok", "ada", "tidak", "beli", "mau", "ingin",
  "pesan", "order", "kak", "bang", "min", "gan", "halo", "hai", "selamat", "siang",
  "pagi", "malam", "sore", "apakah", "yang", "untuk", "dengan", "saya", "bisa",
  "kamu", "anda", "tolong", "dong", "ya", "yaa", "kalo", "kalau", "gan", "bro",
  "sis", "kak", "om", "tante", "pak", "bu", "mas", "mba", "ganti", "suku",
  "cadang", "barang", "part", "sparepartnya", "kak", "berapa", "pcs", "ready",
  "jual", "dijual", "ready", "cek", "cari", "nyari", "minimal", "an", "nya",
]);

/**
 * ── SINONIM & KANONIKALISASI (08 Sep 2026, perintah Kapten) ──
 * Kata customer bahasa Indonesia vs nama produk katalog (Inggris/typo).
 * "baterai" ≠ "BATTREY" → keduanya dikonversi ke token kanonik yang sama,
 * sehingga pencarian fuzzy TIDAK lagi kosong untuk kata sehari-hari.
 */
const SYNONYM_CANON: Record<string, string> = {
  // baterai & variasi ejaan (katalog pakai BATTREY/BATT/BATTERY)
  baterai: "bat", batre: "bat", batere: "bat", batrai: "bat",
  bateray: "bat", battrey: "bat", battery: "bat", batterai: "bat",
  batt: "bat", bat: "bat", btr: "bat",
  // layar → lcd (katalog pakai LCD/INCELL)
  layar: "lcd", incell: "lcd", inceel: "lcd", lcd: "lcd",
  // kaca → glass (katalog: BACK GLASS/GLASS/KACA LENSA)
  kaca: "glass", glass: "glass", backglass: "glass", bg: "glass",
  // casing → case
  casing: "case", case: "case", softcase: "case", hardcase: "case",
  // anti gores (katalog: AG/ANTI GORES/TEMPER GLASS)
  antigores: "antigores", anti: "antigores", gores: "antigores",
  screenprotector: "antigores", ag: "antigores",
  // charger / casan / adapter
  charger: "charger", chager: "charger", casan: "charger", cas: "charger",
  adapter: "charger", adaptor: "charger",
  // konektor / port cas
  konektor: "con", con: "con", connector: "con", konek: "con",
  // headset / earphone / tws
  headset: "headset", earphone: "headset", handsfree: "headset",
  tws: "headset", pods: "headset", buds: "headset", dots: "headset",
  earbuds: "headset", airpods: "headset",
  // powerbank
  powerbank: "powerbank", pb: "powerbank",
  // tempel kaca
  temper: "temper", tempered: "temper",
  // kamera
  kamera: "kamera", cam: "kamera",
  // tombol
  tombol: "tombol",
  // kabel
  kabel: "kabel", cable: "kabel",
  // singkatan umum di nama katalog
  iph: "iphone", sam: "samsung", hp: "hp",
};

/** Kanonikalisasi satu token: buang sufiks umum + petakan sinonim. */
function canonToken(w: string): string {
  let t = w;
  if (t.length > 4 && t.endsWith("nya")) t = t.slice(0, -3);
  if (t.length > 4 && (t.endsWith("kah") || t.endsWith("lah"))) t = t.slice(0, -3);
  return SYNONYM_CANON[t] ?? t;
}

/** Normalisasi: huruf kecil, buang tanda baca (termasuk +), token ≥2 huruf, buang stopword, kanonikalisasi sinonim. */
export function normalizeTokens(s: string): string[] {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    .map(canonToken);
}

/**
 * Pola model HP dari teks bebas:
 * "oppo a57", "iphone 12 pro max", "samsung a52 5g", "realme c11 2021" → token majemuk.
 */
export function extractModelPatterns(q: string): string[] {
  const t = String(q ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const out: string[] = [];
  // iphone + angka (+ pro/max/plus/mini)
  const ip = t.match(/\bip(?:hone)?\s?\d{1,2}\s*(?:pro\s*max|pro|plus|mini|max)?\b/g);
  if (ip) out.push(...ip.map((x) => x.replace(/\s+/g, " ").trim()));
  // merek + model: xiaomi redmi note 10, samsung galaxy a52 5g, oppo a57 ...
  const brandModel = t.match(/\b(?:oppo|vivo|samsung|sam|xiaomi|redmi|poco|realme|infinix|tecno|itel|nokia|sony|huawei|honor|oneplus|iphone|ipad|macbook|imac|iwatch)\b[^\n]*?\b[a-z]?\d{1,3}\s?[a-z]?\s?(?:pro|plus|ultra|lite|max|mini|5g|4g|note|prime|neo)?\b/g);
  if (brandModel) out.push(...brandModel.map((x) => x.replace(/\s+/g, " ").trim().slice(0, 40)));
  return [...new Set(out)];
}

/** Skor satu produk terhadap token query. */
export function scoreProductTokens(name: string, category: string, tokens: string[]): number {
  const nt = normalizeTokens(name);
  const ct = normalizeTokens(category);
  let s = 0;
  for (const tok of tokens) {
    if (tok.length < 2) continue;
    if (nt.includes(tok)) s += 12;
    else if (nt.some((w) => w.startsWith(tok) || (w.length >= 3 && tok.startsWith(w)))) s += 5;
    if (ct.includes(tok)) s += 4;
  }
  return s;
}

/** Ranking produk in-memory (sudah difilter scope) terhadap query. */
export function rankProducts(products: ProductRow[], query: string): RankedProduct[] {
  // 5 Nov 2026 (perintah Kapten): normalisasi frasa "tipe c/type c/port c" →
  // "usb-c" supaya katalog lokal ikut menemukan kabel/charger USB-C
  // (sebelumnya "tipe c" pecah jadi "tipe" + "c" dan hasilnya kosong).
  const q = String(query ?? "")
    .replace(/\b(?:tipe|type|kepala|colokan|port|slot)\s*c\b/gi, "usb-c")
    .replace(/\bc\s*type\b/gi, "usb-c");
  const tokens = [...new Set(normalizeTokens(q))];
  const patterns = [...new Set(extractModelPatterns(q))];
  const skuSet = new Set(tokens.map((t) => t.toLowerCase()));
  const rawLower = q.toLowerCase();
  if (!tokens.length && !patterns.length) return [];
  return products
    .map((p) => {
      let score = scoreProductTokens(p.name, p.category, tokens);
      // Bonus pola model: "oppo a57" harus menang atas sekadar "oppo"/"a57".
      for (const pat of patterns) {
        const pt = normalizeTokens(pat);
        if (pt.length >= 2 && pt.every((t) => normalizeTokens(p.name).includes(t))) score += 15;
      }
      // KODE SKU persis (dari OCR label/foto) = sinyal terkuat → auto-link yakin.
      // Hanya SKU bermakna (≥4 karakter) — hindari sku pendek seperti "2" yang
      // cocok dengan angka mana pun.
      if (
        p.sku &&
        String(p.sku).length >= 4 &&
        (skuSet.has(String(p.sku).toLowerCase()) || rawLower.includes(String(p.sku).toLowerCase()))
      ) {
        score += 100;
      }
      return { product: p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.product.price - b.product.price);
}

/**
 * Ambil kecocokan terbaik dari DB (untuk pencocokan foto & pencarian global).
 * Kembalikan maks 20 kandidat unik (termasuk ekspansi grup varian), urut harga.
 */
export function fuzzySearchDb(
  db: DatabaseSync,
  query: string,
  limit = 20
): RankedProduct[] {
  const all = db
    .prepare(`SELECT id, sku, name, price, stock, unit, category, variant_group FROM products WHERE active = 1`)
    .all() as unknown as ProductRow[];
  if (!all.length) return [];
  const ranked = rankProducts(all, query);
  const out: RankedProduct[] = [];
  const seen = new Set<string>();
  for (const r of ranked) {
    if (!seen.has(r.product.id)) {
      seen.add(r.product.id);
      out.push(r);
    }
    const g = String(r.product.variant_group ?? "").trim();
    if (g) {
      for (const y of all) {
        if (String(y.variant_group ?? "").trim() === g && !seen.has(y.id)) {
          seen.add(y.id);
          out.push({ product: y, score: r.score });
        }
      }
    }
  }
  out.sort((a, b) => b.score - a.score || a.product.price - b.product.price);
  return out.slice(0, limit);
}
