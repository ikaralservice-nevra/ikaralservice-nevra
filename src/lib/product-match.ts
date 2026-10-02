/**
 * ── PENCocokan FOTO PRODUK: OCR + Gemini → katalog (29 Agu 2026) ──
 * Alur per foto produk dari Kapten:
 *  1. OCR lokal (Tesseract) baca teks label/kode/model.
 *  2. Gemini vision identifikasi barang + kata kunci + model HP.
 *  3. Fuzzy match ke katalog (5.116 produk) — nama tidak harus persis.
 *  4. Skor dominan → AUTO-LINK: foto tersimpan ke kolom products.image.
 *     Tidak yakin → kembalikan 5 kandidat untuk dipilih manual.
 */
import { getDb } from "./db";
import { callVision, getProductAiConfig, type VisionImage } from "./ai";
import { extractOcrText, imageDataToBuffer } from "./ocr";
import { fuzzySearchDb, type RankedProduct } from "./fuzzy";

export interface MatchCandidate {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  score: number;
}

export interface MatchResult {
  linked: boolean;
  product?: MatchCandidate;
  candidates: MatchCandidate[];
  ocrText: string;
  geminiText: string;
  error?: string;
}

function extractJson(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      /* jatuh ke bawah */
    }
  }
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const GEMINI_MATCH_SYSTEM = `Kamu identifikasi barang sparepart/aksesoris/komponen handphone dari foto.
Perhatikan: teks label/kemasan, bentuk komponen, konektor, warna, dan model HP yang tertera.
Kembalikan HANYA JSON valid (tanpa komentar):
{
  "name": "string — nama barang, mis. LCD+TS OPPO A57, Flexi Charging Samsung A52, Back Glass iPhone 11",
  "category": "string — kategori singkat, mis. OPPO LCD+TS INCELL SYX",
  "keywords": ["string"] — 3-6 kata kunci pencarian penting,
  "modelPhone": "string — model HP utama terkait, mis. OPPO A57 / kosongkan jika tidak ada"
}`;

function toCandidate(r: RankedProduct): MatchCandidate {
  return {
    id: r.product.id,
    sku: String(r.product.sku ?? ""),
    name: r.product.name,
    category: r.product.category,
    price: r.product.price,
    score: r.score,
  };
}

export async function matchProductFromPhoto(images: VisionImage[]): Promise<MatchResult> {
  const db = getDb();
  const img0 = images[0];
  const result: MatchResult = { linked: false, candidates: [], ocrText: "", geminiText: "" };

  // 1. OCR lokal — gratis & cepat.
  try {
    result.ocrText = (await extractOcrText(imageDataToBuffer(img0?.data ?? ""))).trim();
  } catch {
    result.ocrText = "";
  }

  // 2. Gemini vision — identifikasi barang.
  let gi: Record<string, unknown> = {};
  try {
    const cfg = getProductAiConfig();
    const raw = await callVision(
      cfg.visionProvider,
      cfg.visionModel,
      GEMINI_MATCH_SYSTEM,
      "Identifikasi barang di foto ini. Kembalikan JSON saja.",
      images,
      500,
      0.2
    );
    gi = extractJson(raw);
    result.geminiText = raw.trim().slice(0, 800);
  } catch (e) {
    result.geminiText = `gagal: ${(e as Error).message}`.slice(0, 300);
  }

  // 3. Gabung sinyal: OCR + nama Gemini + model HP + kata kunci.
  const kw = Array.isArray(gi.keywords) ? gi.keywords.map(String) : [];
  const query = [result.ocrText, String(gi.name ?? ""), String(gi.modelPhone ?? ""), ...kw]
    .filter((s) => s && s.trim().length >= 2)
    .join(" ");

  const ranked = fuzzySearchDb(db, query, 10);
  result.candidates = ranked.slice(0, 5).map(toCandidate);
  if (!ranked.length) {
    result.error = "Tidak ada kandidat yang cocok di katalog.";
    return result;
  }

  // 4. Auto-link bila skor dominan (top ≥12 dan ≥1.6× skor kedua).
  const top = ranked[0];
  const second = ranked[1];
  const dominant = top.score >= 12 && (!second || top.score >= second.score * 1.6);
  if (dominant) {
    try {
      const buf = Buffer.from(String(img0.data).replace(/^data:[^;]+;base64,/, ""), "base64");
      let stored: Buffer;
      try {
        const sharp = (await import("sharp")).default;
        stored = await sharp(buf)
          .rotate()
          .resize({ width: 800, height: 800, fit: "inside" })
          .jpeg({ quality: 80 })
          .toBuffer();
      } catch {
        stored = buf;
      }
      db.prepare(`UPDATE products SET image = ? WHERE id = ?`).run(stored.toString("base64"), top.product.id);
      result.linked = true;
      result.product = toCandidate(top);
    } catch (e) {
      result.error = `Pencocokan ditemukan tapi simpan foto gagal: ${(e as Error).message}`;
    }
  }
  return result;
}

/**
 * Mode manual: Kapten memilih produk dari kandidat → tautkan foto langsung.
 */
export function linkPhotoToProduct(image: VisionImage, productId: string): { ok: boolean; error?: string } {
  try {
    const db = getDb();
    const prod = db.prepare(`SELECT id FROM products WHERE id = ?`).get(productId);
    if (!prod) return { ok: false, error: "Produk tidak ditemukan" };
    const buf = Buffer.from(String(image.data).replace(/^data:[^;]+;base64,/, ""), "base64");
    db.prepare(`UPDATE products SET image = ? WHERE id = ?`).run(buf.toString("base64"), productId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
