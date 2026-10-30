/**
 * MASTER BARANG POS → GALERI → KATALOG (28 Okt 2026, perintah Kapten).
 *
 * Prinsip:
 *  1. Excel master (10.703 baris, 2 cabang) adalah SUMBER NAMA & HARGA.
 *     Agent TIDAK mengarang nama bila barang ada di master.
 *  2. Foto galeri dianalisis vision (OpenAI gpt-4o), lalu dicocokkan ke
 *     master (kode/barcode/nama fuzzy). Nama master + harga Palu/Tondano
 *     dipakai; deskripsi ditambahkan AI.
 *  3. Bila tidak ada di master → web search (OpenAI) → status "perlu review".
 *     Tidak pernah auto-publish barang yang tidak dikenal.
 *  4. Publishing membuat/memperbarui produk di katalog + harga per cabang.
 */

import { getDb, nowIso, logProductHistory } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { toJpegBase64 } from "@/lib/image";

export const BRANCHES = ["Palu", "Tondano"] as const;
export type Branch = (typeof BRANCHES)[number];

export interface MasterRow {
  id: string;
  kode_barang: string;
  nama: string;
  kategori: string;
  supplier: string;
  harga_beli: number;
  margin: number;
  harga_jual: number;
  stok: number;
  stok_min: number;
  barcode: string;
  cabang: string;
  foto_url: string;
  norm_name: string;
}

interface MasterGroup {
  norm: string;
  name: string;
  rows: MasterRow[];
}

let groupCache: { at: number; groups: MasterGroup[] } | null = null;

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 12)}`;
}

export function normalizeMasterName(value: string): string {
  return String(value || "")
    .toUpperCase()
    .replace(/\b(SYX|GMX|TDC)\b/g, " ")
    .replace(/\b(BATTREY|BATREY|BATRAI|BATERE|BATERAI|BATTERY)\b/g, "BATTERY")
    .replace(/\b(HEADPHONE|EARPHONE|HEADSET)\b/g, "HEADSET")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(value: string): Set<string> {
  const stop = new Set(["ACC", "ORI", "ORIGINAL", "PREMIUM", "SUPER", "FA", "TYPE", "BT"]);
  return new Set(
    normalizeMasterName(value)
      .split(" ")
      .filter((t) => t.length > 1 && !stop.has(t))
  );
}

/** Kemiripan nama 0–1 (Jaccard + containment). */
export function nameScore(a: string, b: string): number {
  const na = normalizeMasterName(a);
  const nb = normalizeMasterName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return 0.78 + ratio * 0.2;
  }
  const A = tokenSet(a);
  const B = tokenSet(b);
  if (!A.size || !B.size) return 0;
  let intersect = 0;
  for (const t of A) if (B.has(t)) intersect += 1;
  const jaccard = intersect / (A.size + B.size - intersect);
  const containment = intersect / Math.min(A.size, B.size);
  return jaccard * 0.55 + containment * 0.45;
}

export function invalidateMasterCache() {
  groupCache = null;
}

function loadGroups(): MasterGroup[] {
  if (groupCache && Date.now() - groupCache.at < 60_000) return groupCache.groups;
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, kode_barang, nama, kategori, supplier, harga_beli, margin, harga_jual,
              stok, stok_min, barcode, cabang, foto_url, norm_name
       FROM master_items ORDER BY nama ASC, cabang ASC`
    )
    .all() as unknown as MasterRow[];
  const map = new Map<string, MasterGroup>();
  for (const row of rows) {
    const norm = row.norm_name || normalizeMasterName(row.nama);
    if (!map.has(norm)) map.set(norm, { norm, name: row.nama, rows: [] });
    map.get(norm)!.rows.push({ ...row, norm_name: norm });
  }
  const groups = [...map.values()];
  groupCache = { at: Date.now(), groups };
  return groups;
}

export interface MasterMatch {
  group: MasterGroup;
  score: number;
  exactCode: boolean;
}

/** Cocokkan nama/kode/barcode ke master. */
export function matchMaster(input: {
  name?: string;
  keyText?: string;
  code?: string;
  barcode?: string;
}): MasterMatch | null {
  const db = getDb();
  const code = String(input.code ?? "").trim();
  const barcode = String(input.barcode ?? "").trim();
  const keyText = String(input.keyText ?? "").toUpperCase();

  if (code || barcode) {
    const row = db
      .prepare(
        `SELECT * FROM master_items
         WHERE (kode_barang <> '' AND kode_barang = ?) OR (barcode <> '' AND barcode = ?)
         LIMIT 1`
      )
      .get(code, barcode) as unknown as MasterRow | undefined;
    if (row) {
      const norm = row.norm_name || normalizeMasterName(row.nama);
      const group = loadGroups().find((g) => g.norm === norm) ?? { norm, name: row.nama, rows: [row] };
      return { group, score: 1, exactCode: true };
    }
  }

  // Barcode yang tertulis di label foto. HANYA barcode panjang (>=8 digit)
  // agar kode pendek seperti "H112"/"A13" tidak salah cocok ke barang lain.
  if (keyText) {
    const rows = db
      .prepare(
        `SELECT * FROM master_items
         WHERE barcode <> '' AND length(barcode) >= 8
           AND ? LIKE '%' || barcode || '%'
         LIMIT 1`
      )
      .get(keyText) as unknown as MasterRow | undefined;
    if (rows) {
      const norm = rows.norm_name || normalizeMasterName(rows.nama);
      const group = loadGroups().find((g) => g.norm === norm) ?? { norm, name: rows.nama, rows: [rows] };
      return { group, score: 0.98, exactCode: true };
    }
  }

  const name = String(input.name ?? "").trim();
  if (!name) return null;
  let best: MasterGroup | null = null;
  let bestScore = 0;
  for (const group of loadGroups()) {
    const score = nameScore(name, group.name);
    if (score > bestScore) {
      best = group;
      bestScore = score;
      if (score === 1) break;
    }
  }
  return best && bestScore >= 0.52 ? { group: best, score: bestScore, exactCode: false } : null;
}

export function rowsForBranch(group: MasterGroup, branch: string): MasterRow | undefined {
  const target = branch.toLowerCase();
  return group.rows.find((r) => r.cabang.toLowerCase().includes(target));
}

/** Merek tampilan untuk katalog. Prioritaskan hasil vision; fallback dari nama master. */
function inferBrand(name: string): string {
  const n = String(name || "").toUpperCase();
  const brands: [RegExp, string][] = [
    [/\bBT-ACC\b|\bBT ACC\b/, "BT-ACC"],
    [/\bPAPADA\b/, "PAPADA"],
    [/\b(IPHONE|IPAD|MACBOOK|AIRPODS|APPLE)\b/, "Apple"],
    [/\bSAMSUNG\b|\bSAM\b/, "Samsung"],
    [/\bOPPO\b/, "OPPO"],
    [/\bVIVO\b/, "Vivo"],
    [/\bREALME\b/, "Realme"],
    [/\bXIAOMI\b|\bREDMI\b|\bPOCO\b/, "Xiaomi"],
    [/\bINFINIX\b/, "Infinix"],
    [/\bTECNO\b/, "Tecno"],
    [/\bITEL\b/, "Itel"],
    [/\bNOKIA\b/, "Nokia"],
    [/\bHUAWEI\b/, "Huawei"],
    [/\bHONOR\b/, "Honor"],
    [/\bBLACK SHARK\b|\bBLACKSHARK\b/, "Black Shark"],
  ];
  for (const [re, brand] of brands) if (re.test(n)) return brand;
  return "";
}

function canonicalBrand(value: string): string {
  const v = String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  const map: Record<string, string> = {
    "bt-acc": "BT-ACC",
    "bt acc": "BT-ACC",
    papada: "PAPADA",
    apple: "Apple",
    iphone: "Apple",
    samsung: "Samsung",
    sam: "Samsung",
    oppo: "OPPO",
    vivo: "Vivo",
    realme: "Realme",
    xiaomi: "Xiaomi",
    redmi: "Xiaomi",
    poco: "Xiaomi",
    infinix: "Infinix",
    tecno: "Tecno",
    itel: "Itel",
    nokia: "Nokia",
    huawei: "Huawei",
    honor: "Honor",
    "black shark": "Black Shark",
    blackshark: "Black Shark",
  };
  return map[v] || String(value || "").trim();
}

function brandFor(name: string, aiBrand: string): string {
  const n = String(name || "").toUpperCase();
  if (/\bBT-ACC\b|\bBT ACC\b/.test(n)) return "BT-ACC";
  if (/\bPAPADA\b/.test(n)) return "PAPADA";
  if (/\b(IPHONE|IPAD|MACBOOK|AIRPODS|APPLE)\b/.test(n)) return "Apple";
  const fromAi = canonicalBrand(aiBrand);
  if (fromAi) return fromAi;
  return inferBrand(name);
}

function defaultBranch(): string {
  const db = getDb();
  const row = db.prepare(`SELECT default_price_branch FROM settings WHERE id = 'set'`).get() as
    | { default_price_branch?: string }
    | undefined;
  return row?.default_price_branch || "Palu";
}

/** Simpan hasil impor Excel ke master_items (upsert per kode+cabang). */
export function importMasterRows(rows: Record<string, unknown>[]): {
  total: number;
  inserted: number;
  updated: number;
  skipped: number;
  branches: Record<string, number>;
} {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO master_items
      (id, kode_barang, nama, kategori, supplier, harga_beli, margin, harga_jual,
       stok, stok_min, barcode, cabang, foto_url, source_created_at, source_updated_at,
       imported_at, norm_name, name_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(kode_barang, cabang) DO UPDATE SET
       nama = excluded.nama, kategori = excluded.kategori, supplier = excluded.supplier,
       harga_beli = excluded.harga_beli, margin = excluded.margin, harga_jual = excluded.harga_jual,
       stok = excluded.stok, stok_min = excluded.stok_min, barcode = excluded.barcode,
       foto_url = excluded.foto_url, source_updated_at = excluded.source_updated_at,
       imported_at = excluded.imported_at, norm_name = excluded.norm_name, name_key = excluded.name_key`
  );

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  const branches: Record<string, number> = {};
  const importedAt = nowIso();
  const hist: import("@/lib/db").HistoryEntryInput[] = [];

  db.exec("BEGIN");
  try {
    for (const raw of rows) {
      const nama = String(raw.namaBarang ?? raw.nama ?? raw.name ?? "").trim();
      const kode = String(raw.kodeBarang ?? raw.kode ?? raw.sku ?? "").trim();
      const cabang = String(raw.cabang ?? raw.branch ?? "").trim();
      if (!nama || !cabang) {
        skipped += 1;
        continue;
      }
      const existed = db
        .prepare(`SELECT id FROM master_items WHERE kode_barang = ? AND cabang = ?`)
        .get(kode, cabang) as { id: string } | undefined;
      const norm = normalizeMasterName(nama);
      const rowId = existed ? String(existed.id) : uid("mst");
      stmt.run(
        rowId,
        kode,
        nama,
        String(raw.kategori ?? raw.category ?? "").trim(),
        String(raw.supplier ?? "").trim(),
        Number(raw.hargaBeli ?? raw.cost ?? 0) || 0,
        Number(raw.nilaiMargin ?? raw.margin ?? 0) || 0,
        Number(raw.hargaJual ?? raw.price ?? 0) || 0,
        Number(raw.stok ?? raw.stock ?? 0) || 0,
        Number(raw.stokMinimum ?? raw.minStock ?? 0) || 0,
        String(raw.barcode ?? "").trim(),
        cabang,
        String(raw.fotoUrl ?? raw.image ?? "").trim(),
        String(raw.createdAt ?? "").trim(),
        String(raw.updatedAt ?? "").trim(),
        importedAt,
        norm,
        norm
      );
      branches[cabang] = (branches[cabang] ?? 0) + 1;
      if (existed) updated += 1;
      else inserted += 1;
      hist.push({
        masterItemId: rowId,
        field: existed ? "master_import_update" : "import_master",
        oldValue: existed ? "data sebelumnya" : null,
        newValue: `${nama} · ${cabang} · beli ${Number(raw.hargaBeli ?? raw.cost ?? 0) || 0} · jual ${Number(raw.hargaJual ?? raw.price ?? 0) || 0} · stok ${Number(raw.stok ?? raw.stock ?? 0) || 0}`,
        source: "import_excel",
        actor: "Master Import",
        createdAt: importedAt,
      });
    }
    logProductHistory(hist);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  invalidateMasterCache();
  return { total: rows.length, inserted, updated, skipped, branches };
}

export function listMasterItems(input: {
  q?: string;
  branch?: string;
  limit?: number;
}): { rows: MasterRow[]; total: number; branches: Record<string, number> } {
  const db = getDb();
  const q = String(input.q ?? "").trim();
  const branch = String(input.branch ?? "").trim();
  const limit = Math.min(500, Math.max(1, Number(input.limit ?? 50) || 50));
  const where: string[] = [];
  const params: string[] = [];
  if (q) {
    where.push(`(nama LIKE ? OR kode_barang LIKE ? OR barcode LIKE ? OR kategori LIKE ?)`);
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (branch) {
    where.push(`cabang LIKE ?`);
    params.push(`%${branch}%`);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = Number(
    (db.prepare(`SELECT count(*) AS n FROM master_items ${clause}`).get(...params) as { n: number }).n
  );
  const rows = db
    .prepare(
      `SELECT id, kode_barang, nama, kategori, supplier, harga_beli, margin, harga_jual,
              stok, stok_min, barcode, cabang, foto_url, norm_name
       FROM master_items ${clause} ORDER BY nama ASC LIMIT ?`
    )
    .all(...params, limit) as unknown as MasterRow[];
  const branchRows = db
    .prepare(`SELECT cabang, count(*) AS n FROM master_items GROUP BY cabang`)
    .all() as unknown as { cabang: string; n: number }[];
  return {
    rows,
    total,
    branches: Object.fromEntries(branchRows.map((r) => [r.cabang, Number(r.n)])),
  };
}

/* ------------------------------------------------------------------ */
/* Vision + web search                                                 */
/* ------------------------------------------------------------------ */

function openAiKey(): string {
  const db = getDb();
  const row = db
    .prepare(`SELECT api_key_enc FROM ai_providers WHERE provider = 'openai' AND active = 1`)
    .get() as { api_key_enc?: string } | undefined;
  return decryptSecret(String(row?.api_key_enc ?? ""));
}

function parseJson(text: string): Record<string, unknown> {
  const clean = String(text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("JSON tidak ditemukan");
  return JSON.parse(clean.slice(start, end + 1)) as Record<string, unknown>;
}

export interface VisionDraft {
  title: string;
  brand: string;
  category: string;
  keyText: string;
  description: string;
  confidence: number;
  model: string;
}

/** Baca satu foto galeri → judul/merek/kategori/teks label/deskripsi. */
export async function callVision(model: string, key: string, base64: string, mime: string): Promise<VisionDraft> {
  const prompt = `Anda petugas master barang toko sparepart HP & aksesoris iKaral.

Baca foto produk ini. Balas HANYA JSON valid:
{
 "title":"nama produk paling spesifik yang terlihat",
 "brand":"merek",
 "category":"kategori ringkas",
 "key_text":"semua teks label yang terbaca, maks 300 karakter",
 "description":"deskripsi faktual 1-2 kalimat (bentuk, fungsi, kelengkapan)",
 "confidence":0.0
}

Aturan:
- title = merek + tipe + varian/warna yang benar-benar terlihat. Jangan mengarang tipe.
- category contoh: LCD, BATERAI, CHARGER, KABEL, CASING, TEMPERED GLASS, KAMERA, SPEAKER, FLEX, AKSESORIS, LAIN-LAIN.
- Jangan menebak harga.
- Turunkan confidence bila gambar buram/bukan produk.`;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${mime};base64,${base64}`, detail: "high" } },
            { type: "text", text: prompt },
          ],
        },
      ],
      max_tokens: 900,
      temperature: 0.1,
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } })?.error?.message ?? `HTTP ${res.status}`;
    throw new Error(`Vision gagal: ${msg}`);
  }
  const text = String(
    ((json as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? "")
  );
  const data = parseJson(text);
  const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  return {
    title: clip(data.title, 160),
    brand: clip(data.brand, 60),
    category: clip(data.category, 60),
    keyText: clip(data.key_text, 300),
    description: clip(data.description, 700),
    confidence: Math.max(0, Math.min(1, Number(data.confidence) || 0)),
    model: String(model),
  };
}

/**
 * 28 Okt 2026 (audit hemat): rantai model — coba model murah dulu (gpt-4o-mini),
 * lanjut gpt-4o hanya bila confidence < 0.8 / error. Biaya turun ±5x, akurasi terjaga.
 * Override: env GALLERY_VISION_MODEL.
 */
export async function visionExtract(base64: string, mime: string): Promise<VisionDraft> {
  const key = openAiKey();
  if (!key) throw new Error("API key OpenAI belum diisi.");
  const primary = process.env.GALLERY_VISION_MODEL || "gpt-4o-mini";
  const models = primary === "gpt-4o" ? ["gpt-4o"] : [primary, "gpt-4o"];
  let best: VisionDraft | null = null;
  let lastErr: Error | null = null;
  for (const model of models) {
    try {
      const draft = await callVision(model, key, base64, mime);
      if (!best || draft.confidence > best.confidence) best = draft;
      if (draft.confidence >= 0.8) return draft; // cukup yakin — hemat, stop
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }
  if (best) return best;
  throw lastErr ?? new Error("Vision gagal");
}

function extractResponseText(payload: Record<string, unknown>): string {
  const output = (payload.output ?? []) as Array<Record<string, unknown>>;
  let text = "";
  for (const item of output) {
    if (item.type !== "message") continue;
    for (const part of (item.content ?? []) as Array<Record<string, unknown>>) {
      if (part.type === "output_text" && typeof part.text === "string") text += part.text;
    }
  }
  return text;
}

/** Fallback: cari produk yang tidak ada di master lewat web search. */
export async function callWeb(model: string, key: string, query: string): Promise<{
  name: string;
  brand: string;
  category: string;
  description: string;
  sourceUrl: string;
  confidence: number;
  model: string;
}> {
  const prompt = `Cari produk berikut di internet (prioritas toko sparepart/aksesoris HP Indonesia).

PRODUK: ${query}

Aturan:
- Identifikasi nama produk yang baku & spesifik.
- Sertakan URL sumber yang benar-benar Anda buka.
- Jangan mengarang harga; harga tidak diperlukan.
- Bila tidak yakin, confidence rendah.

Balas HANYA JSON valid:
{"name":"nama baku","brand":"merek","category":"kategori","description":"1-2 kalimat","source_url":"https://...","confidence":0.0}`;

  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      tools: [{ type: "web_search_preview" }],
      input: prompt,
      max_output_tokens: 1200,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const msg = (payload as { error?: { message?: string } })?.error?.message ?? `HTTP ${res.status}`;
    throw new Error(`Web search gagal: ${msg}`);
  }
  const text = extractResponseText(payload ?? {});
  const data = parseJson(text);
  const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  return {
    name: clip(data.name, 180),
    brand: clip(data.brand, 60),
    category: clip(data.category, 60),
    description: clip(data.description, 700),
    sourceUrl: clip(data.source_url, 500),
    confidence: Math.max(0, Math.min(1, Number(data.confidence) || 0.5)),
    model: String(model),
  };
}

/**
 * 28 Okt 2026 (audit hemat): rantai model web — gpt-4o-mini dulu, fallback gpt-4o
 * bila error / nama kosong. Override: env GALLERY_WEB_MODEL.
 */
export async function webIdentify(query: string): Promise<{
  name: string;
  brand: string;
  category: string;
  description: string;
  sourceUrl: string;
  confidence: number;
  model: string;
}> {
  const key = openAiKey();
  if (!key) throw new Error("API key OpenAI belum diisi.");
  const primary = process.env.GALLERY_WEB_MODEL || "gpt-4o-mini";
  const models = primary === "gpt-4o" ? ["gpt-4o"] : [primary, "gpt-4o"];
  let lastErr: Error | null = null;
  for (const model of models) {
    try {
      const r = await callWeb(model, key, query);
      if (r.name) return r;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw lastErr ?? new Error("Web search gagal");
}

/* ------------------------------------------------------------------ */
/* Publish ke katalog                                                  */
/* ------------------------------------------------------------------ */

/**
 * Cari master yang masih valid untuk sebuah foto.
 * Sejak master Palu dihapus (perintah Kapten 30 Okt 2026), sebagian
 * gallery.master_item_id menunjuk baris yang sudah tidak ada. Pulihkan lewat
 * norm_name arsip / nama master, lalu fallback fuzzy yang aman.
 */
function resolveMasterRow(
  db: ReturnType<typeof getDb>,
  gallery: Record<string, unknown>
): MasterRow | undefined {
  const masterId = String(gallery.master_item_id ?? "");
  if (masterId) {
    const direct = db.prepare(`SELECT * FROM master_items WHERE id = ?`).get(masterId) as
      | MasterRow
      | undefined;
    if (direct) return direct;
  }

  if (masterId) {
    const old = db
      .prepare(`SELECT norm_name FROM master_items_archive_20261028 WHERE id = ?`)
      .get(masterId) as { norm_name?: string } | undefined;
    const oldNorm = String(old?.norm_name ?? "");
    if (oldNorm) {
      const row = db
        .prepare(`SELECT * FROM master_items WHERE norm_name = ? LIMIT 1`)
        .get(oldNorm) as MasterRow | undefined;
      if (row) return row;
    }
  }

  const query = String(gallery.ai_name || gallery.external_name || gallery.name || "").trim();
  if (!query) return undefined;
  const exact = db
    .prepare(`SELECT * FROM master_items WHERE norm_name = ? LIMIT 1`)
    .get(normalizeMasterName(query)) as MasterRow | undefined;
  if (exact) return exact;

  const match = matchMaster({
    name: query,
    keyText: String(gallery.ai_key_text ?? ""),
    code: String(gallery.external_sku ?? ""),
  });
  if (match && match.score >= 0.85) {
    return rowsForBranch(match.group, defaultBranch()) ?? match.group.rows[0];
  }
  return undefined;
}

/** Buat/perbarui produk dari foto galeri + simpan harga dua cabang. */
export async function publishGalleryItem(galleryId: string, actor = "Galeri AI"): Promise<{
  productId: string;
  productName: string;
  created: boolean;
}> {
  const db = getDb();
  const gallery = db.prepare(`SELECT * FROM gallery WHERE id = ?`).get(galleryId) as
    | Record<string, unknown>
    | undefined;
  if (!gallery) throw new Error("Foto tidak ditemukan.");
  const master = resolveMasterRow(db, gallery);
  if (!master) throw new Error("Foto belum punya pasangan master yang valid.");

  const norm = master.norm_name || normalizeMasterName(master.nama);
  const groupRows = db
    .prepare(`SELECT * FROM master_items WHERE norm_name = ? ORDER BY cabang ASC`)
    .all(norm) as unknown as MasterRow[];
  const branch = defaultBranch();
  const primary =
    groupRows.find((r) => r.cabang.toLowerCase().includes(branch.toLowerCase())) ?? master;

  const dataB64 = String(gallery.data ?? "");
  if (!dataB64) throw new Error("File foto kosong.");
  let imageJpeg: string;
  try {
    imageJpeg = await toJpegBase64(Buffer.from(dataB64, "base64"), { maxDim: 900, quality: 82 });
  } catch {
    throw new Error("Gagal mengubah foto ke JPEG — foto tidak dipublikasikan.");
  }
  if (!imageJpeg) throw new Error("Foto kosong setelah dikonversi — tidak dipublikasikan.");

  const bySku = db
    .prepare(`SELECT id, image FROM products WHERE sku = ?`)
    .get(primary.kode_barang) as { id: string; image: string | null } | undefined;
  const existing =
    bySku ??
    (db.prepare(`SELECT id, image, name FROM products`).all() as { id: string; image: string | null; name: string }[]).find(
      (p) => normalizeMasterName(p.name) === norm
    );

  const productId = existing?.id ?? uid("prod");
  const brand = brandFor(master.nama, String(gallery.ai_brand ?? ""));
  // Ambil deskripsi faktual dari hasil vision/web (ai_raw), lalu caption.
  let aiDescription = "";
  try {
    const raw = JSON.parse(String(gallery.ai_raw ?? "{}")) as {
      vision?: { description?: string };
      web?: { description?: string };
    };
    aiDescription = String(raw.vision?.description ?? raw.web?.description ?? "").trim();
  } catch {
    /* ai_raw bukan JSON valid — abaikan */
  }
  const description = [
    aiDescription,
    String(gallery.caption ?? "").trim(),
    "Sumber: Master Barang POS 2026-10-26.",
  ].filter(Boolean).join(" ");

  if (existing) {
    db.prepare(
      `UPDATE products SET name = ?, brand = CASE WHEN ? <> '' THEN ? ELSE brand END,
         category = ?, cost = ?, price = ?, margin = ?,
         description = CASE WHEN description = '' THEN ? ELSE description END,
         image = CASE WHEN image IS NULL OR image = '' THEN ? ELSE image END
       WHERE id = ?`
    ).run(
      master.nama,
      brand,
      brand,
      master.kategori || "Umum",
      primary.harga_beli,
      primary.harga_jual,
      master.margin ?? master.margin ?? 0,
      description,
      imageJpeg || null,
      productId
    );
  } else {
    db.prepare(
      `INSERT INTO products
        (id, sku, name, description, price, cost, brand, stock, category, active, image, sold, created_at, selling_points, unit, margin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, '', 'pcs', ?)`
    ).run(
      productId,
      primary.kode_barang || `MST-${Date.now().toString(36).toUpperCase()}`,
      master.nama,
      description,
      primary.harga_jual,
      primary.harga_beli,
      brand,
      primary.stok,
      master.kategori || "Umum",
      imageJpeg || null,
      nowIso(),
      master.margin ?? master.margin ?? 0
    );
  }

  const upsertBranch = db.prepare(
    `INSERT INTO product_branch_prices (product_id, branch, cost, price, stock, margin, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(product_id, branch) DO UPDATE SET
       cost = excluded.cost, price = excluded.price, stock = excluded.stock,
       margin = excluded.margin, updated_at = excluded.updated_at`
  );
  for (const row of groupRows) {
    const label = row.cabang.toLowerCase().includes("tondano") || row.cabang.toLowerCase().includes("tdc")
      ? "Tondano"
      : row.cabang.toLowerCase().includes("palu")
        ? "Palu"
        : row.cabang;
    upsertBranch.run(productId, label, row.harga_beli, row.harga_jual, row.stok, row.margin, nowIso());
  }

  db.prepare(
    `UPDATE gallery SET product_id = ?, master_item_id = ?, master_branch = ?,
       ai_name = ?, ai_category = ?, ai_source = 'master',
       review_status = 'published', published_at = ?, ai_processed_at = COALESCE(ai_processed_at, ?)
     WHERE id = ?`
  ).run(
    productId,
    master.id,
    primary.cabang,
    master.nama,
    master.kategori,
    nowIso(),
    nowIso(),
    galleryId
  );

  logProductHistory([
    {
      productId,
      masterItemId: master.id,
      field: "publish",
      oldValue: existing ? "produk sudah ada — diperbarui dari galeri" : null,
      newValue: `${master.nama} (dari galeri, master ${primary.cabang})`,
      source: "gallery",
      actor,
    },
    {
      productId,
      masterItemId: master.id,
      field: "cost",
      oldValue: null,
      newValue: primary.harga_beli,
      source: "gallery",
      actor,
    },
    {
      productId,
      masterItemId: master.id,
      field: "price",
      oldValue: null,
      newValue: primary.harga_jual,
      source: "gallery",
      actor,
    },
  ]);

  return { productId, productName: master.nama, created: !existing };
}

/* ------------------------------------------------------------------ */
/* Batch auto-name                                                     */
/* ------------------------------------------------------------------ */

export interface AutoNameResult {
  id: string;
  name: string;
  status: "master" | "web" | "review" | "failed";
  score: number;
  branch: string;
  productId?: string;
  error?: string;
}

/** Proses beberapa foto: vision → master → publish (bila yakin). */
export async function autoNameGallery(input: {
  ids?: string[];
  limit?: number;
  publish?: boolean;
}): Promise<{ results: AutoNameResult[]; processed: number; published: number }> {
  const db = getDb();
  const limit = Math.min(10, Math.max(1, Number(input.limit ?? 3) || 3));
  let rows: Record<string, unknown>[];
  if (input.ids?.length) {
    const marks = input.ids.map(() => "?").join(",");
    rows = db
      .prepare(`SELECT * FROM gallery WHERE id IN (${marks}) AND media_type LIKE 'image/%' LIMIT ?`)
      .all(...input.ids, limit) as unknown as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(
        `SELECT * FROM gallery
         WHERE media_type LIKE 'image/%'
           AND (ai_processed_at IS NULL OR ai_processed_at = '' OR ai_source = '')
         ORDER BY created_at ASC LIMIT ?`
      )
      .all(limit) as unknown as Record<string, unknown>[];
  }

  const results: AutoNameResult[] = [];
  let published = 0;

  for (const row of rows) {
    const id = String(row.id);
    try {
      const data = String(row.data ?? "");
      if (!data) throw new Error("File foto kosong.");
      const vision = await visionExtract(data, String(row.media_type || "image/webp"));
      const match = matchMaster({
        name: vision.title,
        keyText: vision.keyText,
        code: String(row.external_sku ?? ""),
      });

      if (match) {
        const primary =
          rowsForBranch(match.group, defaultBranch()) ?? match.group.rows[0]!;
        const exactName =
          normalizeMasterName(vision.title) === normalizeMasterName(match.group.name) ||
          normalizeMasterName(String(row.external_name ?? "")) === normalizeMasterName(match.group.name);
        const effectiveScore = exactName ? 1 : match.score;
        const confident = match.exactCode || exactName || effectiveScore >= 0.9;
        // 28 Okt 2026 (audit): nama file galeri ikut diganti — utamakan nama master.
        const extMatch = String(row.name ?? "").match(/\.[A-Za-z0-9]{2,5}$/);
        const extSuffix = extMatch ? extMatch[0] : ".webp";
        db.prepare(
          `UPDATE gallery SET name = ?, ai_name = ?, ai_brand = ?, ai_category = ?, ai_key_text = ?,
             ai_confidence = ?, ai_raw = ?, ai_model = ?, ai_processed_at = ?, ai_source = 'master',
             review_status = ?, master_item_id = ?, master_score = ?, master_branch = ?
           WHERE id = ?`
        ).run(
          `${match.group.name}${extSuffix}`,
          match.group.name,
          vision.brand || "",
          primary.kategori || vision.category || "",
          vision.keyText,
          Math.max(vision.confidence, effectiveScore),
          JSON.stringify({ vision, matchScore: effectiveScore, exactCode: match.exactCode, exactName }),
          `${vision.model} + master`,
          nowIso(),
          confident ? "siap" : "pending",
          primary.id,
          effectiveScore,
          primary.cabang,
          id
        );

        let productId: string | undefined;
        let publishError = "";
        if (input.publish && confident) {
          try {
            const pub = await publishGalleryItem(id, "Galeri AI");
            productId = pub.productId;
            published += 1;
          } catch (e) {
            publishError = e instanceof Error ? e.message : "Gagal publish";
            db.prepare(`UPDATE gallery SET review_status = 'siap' WHERE id = ?`).run(id);
          }
        }
        results.push({
          id,
          name: match.group.name,
          status: "master",
          score: Number(effectiveScore.toFixed(2)),
          branch: primary.cabang,
          productId,
          ...(publishError ? { error: publishError } : {}),
        });
        continue;
      }

      // Tidak ada di master → web search. Simpan sebagai draft review.
      let web: Awaited<ReturnType<typeof webIdentify>> | null = null;
      let webError = "";
      try {
        web = await webIdentify(
          [vision.title, vision.brand, vision.keyText].filter(Boolean).join(" ")
        );
      } catch (e) {
        webError = e instanceof Error ? e.message : "web gagal";
      }
      const finalName = web?.name || vision.title || "Produk tanpa nama";
      const extMatch2 = String(row.name ?? "").match(/\.[A-Za-z0-9]{2,5}$/);
      const extSuffix2 = extMatch2 ? extMatch2[0] : ".webp";
      db.prepare(
        `UPDATE gallery SET name = ?, ai_name = ?, ai_brand = ?, ai_category = ?, ai_key_text = ?,
           ai_confidence = ?, ai_raw = ?, ai_model = ?, ai_processed_at = ?, ai_source = ?,
           review_status = 'pending'
         WHERE id = ?`
      ).run(
        `${finalName}${extSuffix2}`,
        finalName,
        web?.brand || vision.brand || "",
        web?.category || vision.category || "",
        vision.keyText,
        web?.confidence ?? vision.confidence,
        JSON.stringify({ vision, web, webError }),
        web?.model || vision.model,
        nowIso(),
        web ? "web" : "vision",
        id
      );
      results.push({
        id,
        name: finalName,
        status: web ? "web" : "review",
        score: Number((web?.confidence ?? vision.confidence).toFixed(2)),
        branch: "",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Analisis gagal";
      db.prepare(
        `UPDATE gallery SET ai_source = 'failed', ai_raw = ?, ai_processed_at = ?, review_status = 'pending' WHERE id = ?`
      ).run(JSON.stringify({ error: message }), nowIso(), id);
      results.push({ id, name: "", status: "failed", score: 0, branch: "", error: message });
    }
  }

  return { results, processed: results.length, published };
}

/**
 * Perbaiki master_item_id galeri yang menunjuk baris master lama (mis. Palu
 * yang sudah dihapus). Cocokkan ulang lewat norm_name resmi, lalu fuzzy aman.
 * Tidak memanggil AI / tidak mengubah foto — hanya metadata master.
 */
export function rematchGalleryMaster(): {
  scanned: number;
  exact: number;
  fuzzy: number;
  unmatched: number;
  updated: number;
} {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, ai_name, external_name, name, master_item_id, master_score, review_status,
              product_id, ai_key_text, external_sku
       FROM gallery WHERE media_type LIKE 'image/%' ORDER BY created_at ASC`
    )
    .all() as Record<string, unknown>[];
  const masterRows = db
    .prepare(`SELECT id, nama, norm_name, cabang FROM master_items`)
    .all() as { id: string; nama: string; norm_name: string; cabang: string }[];
  const byNorm = new Map(masterRows.map((m) => [m.norm_name || normalizeMasterName(m.nama), m]));

  let exact = 0;
  let fuzzy = 0;
  let unmatched = 0;
  let updated = 0;
  const upd = db.prepare(
    `UPDATE gallery SET master_item_id = ?, master_branch = ?, master_score = ?,
       ai_source = 'master',
       review_status = CASE
         WHEN review_status = 'published' THEN 'published'
         WHEN ? >= 0.9 THEN 'siap'
         ELSE review_status
       END
     WHERE id = ?`
  );

  db.exec("BEGIN");
  try {
    for (const row of rows) {
      const query = String(row.ai_name || row.external_name || row.name || "").trim();
      if (!query) {
        unmatched += 1;
        continue;
      }
      const nq = normalizeMasterName(query);
      let master = byNorm.get(nq);
      let score = 1;
      if (!master) {
        const m = matchMaster({
          name: query,
          keyText: String(row.ai_key_text ?? ""),
          code: String(row.external_sku ?? ""),
        });
        if (m && m.score >= 0.85) {
          master = byNorm.get(m.group.norm) ?? {
            id: m.group.rows[0]!.id,
            nama: m.group.name,
            norm_name: m.group.norm,
            cabang: m.group.rows[0]!.cabang,
          };
          score = m.score;
        }
      }
      if (!master) {
        unmatched += 1;
        continue;
      }
      if (score === 1) exact += 1;
      else fuzzy += 1;
      const oldId = String(row.master_item_id ?? "");
      const oldScore = Number(row.master_score ?? 0);
      if (oldId !== master.id || Math.abs(oldScore - score) > 0.001) updated += 1;
      upd.run(master.id, master.cabang, score, score, String(row.id));
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  invalidateMasterCache();
  return { scanned: rows.length, exact, fuzzy, unmatched, updated };
}

/**
 * Publish massal foto yang sudah punya identitas master lengkap.
 * Semua field yang dibutuhkan (nama, merek, harga jual, foto) berasal dari
 * master + foto galeri; harga modal hanya disimpan ke products.cost dan
 * TIDAK pernah masuk konteks agent.
 */
export async function publishPendingMasterGallery(input?: {
  limit?: number;
  minScore?: number;
}): Promise<{
  processed: number;
  published: number;
  created: number;
  updated: number;
  failed: number;
  errors: { id: string; error: string }[];
}> {
  const db = getDb();
  const limit = Math.min(500, Math.max(1, Number(input?.limit ?? 500) || 500));
  const minScore = Math.min(1, Math.max(0, Number(input?.minScore ?? 0.9) || 0.9));
  const rows = db
    .prepare(
      `SELECT id FROM gallery
       WHERE media_type LIKE 'image/%'
         AND (product_id IS NULL OR product_id = '')
         AND master_item_id <> ''
         AND master_score >= ?
         AND review_status IN ('pending', 'siap')
       ORDER BY master_score DESC, created_at ASC
       LIMIT ?`
    )
    .all(minScore, limit) as { id: string }[];

  let published = 0;
  let created = 0;
  let updated = 0;
  const errors: { id: string; error: string }[] = [];
  for (const row of rows) {
    try {
      const pub = await publishGalleryItem(row.id, "Galeri AI (bulk)");
      published += 1;
      if (pub.created) created += 1;
      else updated += 1;
    } catch (e) {
      errors.push({ id: row.id, error: e instanceof Error ? e.message : "Gagal publish" });
    }
  }
  return {
    processed: rows.length,
    published,
    created,
    updated,
    failed: errors.length,
    errors: errors.slice(0, 20),
  };
}

export function getBranchPrices(productIds: string[]): Record<string, Record<string, { cost: number; price: number; stock: number }>> {
  const db = getDb();
  if (!productIds.length) return {};
  const marks = productIds.map(() => "?").join(",");
  const rows = db
    .prepare(`SELECT product_id, branch, cost, price, stock FROM product_branch_prices WHERE product_id IN (${marks})`)
    .all(...productIds) as unknown as { product_id: string; branch: string; cost: number; price: number; stock: number }[];
  const out: Record<string, Record<string, { cost: number; price: number; stock: number }>> = {};
  for (const row of rows) {
    out[row.product_id] ??= {};
    out[row.product_id]![row.branch] = { cost: row.cost, price: row.price, stock: row.stock };
  }
  return out;
}
