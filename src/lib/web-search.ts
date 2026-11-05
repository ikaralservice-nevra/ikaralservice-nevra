import { getDb } from "./db";

/**
 * ── PENCARIAN SUMBER EKSTERNAL (08 Sep 2026, perintah Kapten) ──
 * iKiko "mencari sumber di luar" untuk EDUKASI penyebab kerusakan.
 * Memakai SearXNG (mesin pencari self-hosted, TANPA API key) — URL dari settings.knowledge_search_url.
 * Hasil dipakai HANYA sebagai konteks pengetahuan; harga/part tetap dari data resmi IKARAL.
 */

interface SearchResult {
  title: string;
  content: string;
  url: string;
}

function baseSearchUrl(): string {
  try {
    const db = getDb();
    const row = db
      .prepare(`SELECT knowledge_search_url, knowledge_search_enabled FROM settings LIMIT 1`)
      .get() as { knowledge_search_url?: string; knowledge_search_enabled?: number } | undefined;
    const url = String(row?.knowledge_search_url ?? "").trim();
    if (!url) return "";
    return url.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function isKnowledgeSearchEnabled(): boolean {
  try {
    const db = getDb();
    const row = db
      .prepare(`SELECT knowledge_search_enabled FROM settings LIMIT 1`)
      .get() as { knowledge_search_enabled?: number } | undefined;
    return Number(row?.knowledge_search_enabled ?? 0) === 1;
  } catch {
    return false;
  }
}

function isEducationQuery(body: string): boolean {
  // Hanya cari untuk pertanyaan tipe "kenapa / penyebab / kok gak bisa / gejala".
  return /(kenapa|mengapa|penyebab|kok |gak bisa|ga bisa|tidak bisa|nggak bisa|mati total|mati sendiri|tidak nyala|gak nyala|kenapa gak|kenapa ga|kenapa tidak|anjir|jebol|eror|error|rusak|kenapa lampu|boros|panas|lemot|kamera|wifi|ngecas|charge|baterai|layar|speaker|suara|sinyal|getar|bootloop|boot loop|restart sendiri)/i.test(
    String(body)
  );
}

function isPriceSourcingQuery(body: string): boolean {
  // 1 Nov 2026 (perintah Kapten): rumus harga Android butuh harga part & nilai
  // second HARI INI dari internet. Hanya untuk perangkat NON-Apple / nilai second,
  // karena harga Apple tetap dari pricelist resmi service.ikaral.id.
  const b = String(body);
  const android = /(oppo|vivo|xiaomi|redmi|poco|samsung|realme|infinix|tecno|itel|huawei|honor|nokia|pixel|oneplus|motorola|asus|android)/i.test(b);
  const partOrPrice = /(harga|berapa|biaya|estimasi|part|sparepart|lcd|layar|touchscreen|baterai|batre|kamera|flex|konektor|mesin|board|ic\b|mati total|mati|bootloop)/i.test(b);
  const second = /(nilai second|harga second|harga bekas|harga hp bekas|jual rusak|harga rusak)/i.test(b);
  return second || (android && partOrPrice);
}

/** Ambil hasil pencarian & ringkas jadi blok teks utk prompt (tanpa link wajib). */
export async function searchKnowledge(body: string): Promise<string> {
  if (!isKnowledgeSearchEnabled()) return "";
  const priceMode = isPriceSourcingQuery(body);
  if (!priceMode && !isEducationQuery(body)) return "";
  const base = baseSearchUrl();
  if (!base) return "";
  const q = String(body).trim().slice(0, 160);
  try {
    const res = await fetch(
      `${base}/search?q=${encodeURIComponent(q)}&format=json&language=id-ID`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return "";
    const json = (await res.json().catch(() => null)) as { results?: SearchResult[] } | null;
    if (!json?.results?.length) return "";
    const top = json.results.slice(0, 5).map((r) => ({
      title: String(r.title ?? "").trim(),
      content: String(r.content ?? "").trim().replace(/\\s+/g, " ").slice(0, 220),
    }));
    const lines = top
      .filter((r) => r.title || r.content)
      .map((r) => `- ${r.title}${r.content ? ": " + r.content : ""}`)
      .slice(0, 5);
    if (!lines.length) return "";
    return (
      (priceMode
        ? `REFERENSI HARGA EKSTERNAL (hasil pencarian internet HARI INI — BUKAN harga resmi IKARAL; pakai hanya untuk estimasi harga part HP Android & nilai second pada rumus harga; JANGAN beri link, JANGAN sebut website, angka wajib disebut estimasi & dikonfirmasi teknisi):\n`
        : `REFERENSI EKSTERNAL (dari pencarian internet — untuk EDUKASI penyebab kerusakan, JANGAN sebut sebagai kutipan/website, JANGAN beri link, JANGAN pakai utk harga):\n`) +
      lines.join("\n")
    );
  } catch {
    return "";
  }
}
