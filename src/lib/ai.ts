import { getDb } from "./db";
import { decryptSecret } from "./crypto";
import { extractOcrText, imageDataToBuffer } from "./ocr";
import type { Product } from "./types";
import {
  isProviderId,
  providerSupportsVision,
  type AiProviderId,
  type VisionImage,
} from "./ai-providers";

export type { AiProviderId, VisionImage } from "./ai-providers";
export { PROVIDERS, PROVIDER_BY_ID, isProviderId, providerSupportsVision, providerModels } from "./ai-providers";

function getProviderKey(provider: AiProviderId): string {
  const db = getDb();
  const row = db
    .prepare(`SELECT api_key_enc, active FROM ai_providers WHERE provider = ?`)
    .get(provider) as { api_key_enc: string; active: number } | undefined;
  if (!row || Number(row.active) !== 1) {
    throw new Error(`Provider ${provider} tidak aktif. Aktifkan di Pengaturan.`);
  }
  const key = decryptSecret(row.api_key_enc);
  if (!key) {
    throw new Error(`API key untuk ${provider} belum diisi di Pengaturan.`);
  }
  return key;
}

export interface ProductDraft {
  name: string;
  brand: string;
  category: string;
  description: string;
  sellingPoints: string[];
  suggestedPrice: number;
  /** 02 Sep 2026: OCR juga isi harga modal (cost) & stok bila terbaca dari foto/label. */
  cost: number;
  stock: number;
  sku: string;
  unit: string;
  ocrText: string;
}

export interface TextSuggestion {
  description: string;
  sellingPoints: string[];
  category: string;
  suggestedPrice: number;
}

export interface PriceHint {
  category: string;
  avgPrice: number;
  sampleNames: string[];
}

// gpt-5/gpt-6 = model REASONING: butuh budget completion token + reasoning_effort rendah.
// 2 Okt 2026 (B4, perintah Captain): 4000 -> 1200 — 4000 bikin balasan WA lambat
// (10-40 dtk). 1200 + reasoning_effort=low masih cukup utk balasan chat pendek;
// kalau content kosong, fallback berantai di baileys-sockets tetap menangani.
const GPT5_MIN_COMPLETION_TOKENS = 1200;

// deepseek-v4-flash / deepseek-v4-pro = model REASONING juga (balas reasoning_content).
// Budget max_tokens kecil bikin reasoning menghabiskan semua token -> content KOSONG
// (bug 30 Agu 2026: pelanggan tidak dibalas). Naikkan budget minimal biar ada sisa utk jawaban.
const DEEPSEEK_REASONING_MIN_TOKENS = 3500;

function extractJson(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  }
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function toDataUrl(image: VisionImage): string {
  if (image.data.startsWith("data:")) return image.data;
  return `data:${image.mediaType};base64,${image.data}`;
}

function geminiPartsFromDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(.+?);base64,(.+)$/);
  if (!match) throw new Error("Format gambar tidak valid");
  return { inline_data: { mime_type: match[1], data: match[2] } };
}

// ------------------------------------------------------------
// Text chat (single provider)
// ------------------------------------------------------------
export interface ChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export async function callChat(
  provider: AiProviderId,
  model: string,
  system: string,
  userText: string,
  maxTokens = 900,
  temperature = 0.3,
  history?: ChatHistoryItem[]
): Promise<string> {
  if (!isProviderId(provider)) throw new Error(`Provider "${provider}" tidak dikenal.`);

  // ── OpenClaw Agent (22 Agu 2026): aplikasi memanggil agent OpenClaw via
  //    gateway lokal (VPS 212) sebagai mesin penggerak. model = agentId.
  if (provider === "openclaw") {
    return callOpenClawHttp(model, system, userText, history);
  }

  const key = getProviderKey(provider);
  const prior = (history ?? [])
    .filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string" && h.content.trim())
    .slice(-16);

  if (provider === "deepseek" || provider === "openai") {
    const baseUrl =
      provider === "deepseek" ? "https://api.deepseek.com" : "https://api.openai.com/v1";
    const isGpt5 = provider === "openai" && /^gpt-(5|6)/.test(model);
    // 20 Okt 2026 (perintah Kapten): deepseek-v4-flash-vision-exp juga model
    // REASONING (mengembalikan reasoning_content). Sebelumnya tidak masuk pola →
    // budget token terlalu kecil (400 / 120) habis untuk reasoning, content
    // kosong/terpotong: balasan aneh & follow-up nudge tidak pernah terkirim.
    const isDsReasoning =
      provider === "deepseek" &&
      /^(deepseek-flash|deepseek-v4-(flash|pro|flash-vision-exp))$/.test(model);
    const messages: { role: string; content: string }[] = [
      { role: "system", content: system },
      ...prior.map((h) => ({ role: h.role, content: h.content })),
      { role: "user", content: userText },
    ];
    // 2 Okt 2026 (B4): SATU panggilan per balasan — retry 1,5x budget dihapus
    // (bikin 2x panggilan API = 2x latency saat model reasoning balas kosong).
    // Kegagalan/balasan kosong ditangani fallback berantai di pemanggil.
    const completionTokens = isGpt5
      ? Math.max(maxTokens, GPT5_MIN_COMPLETION_TOKENS)
      : isDsReasoning
        ? Math.max(maxTokens, DEEPSEEK_REASONING_MIN_TOKENS)
        : maxTokens;
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages,
        ...(isGpt5
          ? { max_completion_tokens: completionTokens, reasoning_effort: "low" }
          : { max_tokens: completionTokens, temperature }),
      }),
    });
    const raw = await res.text();
    const json = (() => {
      try {
        return JSON.parse(raw) as {
          choices?: { message?: { content?: string } ; finish_reason?: string }[];
          error?: { message?: string };
        } | null;
      } catch {
        return null;
      }
    })();
    if (res.ok && json?.choices?.[0]?.message?.content) {
      return json.choices[0].message.content;
    }
    throw new Error(json?.error?.message || `${provider} error ${res.status}`);
  }

  // gemini
  const contents: { role: string; parts: { text: string }[] }[] = [
    { role: "user", parts: [{ text: system }] },
    ...prior.map((h) => ({ role: h.role, parts: [{ text: h.content }] })),
    { role: "user", parts: [{ text: userText }] },
  ];
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents,
        generationConfig: { maxOutputTokens: maxTokens, temperature },
      }),
    }
  );
  const json = (await res.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.candidates?.length) {
    throw new Error(json?.error?.message || `Gemini error ${res.status}`);
  }
  return json.candidates[0].content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

/**
 * OpenClaw Agent via HTTP gateway (07 Des 2026, perintah Kapten).
 * Model = agentId (mkt-sales / mkt-cs / mkt-complain). Aplikasi tetap pemilik
 * riwayat percakapan + data katalog; gateway hanya menghasilkan balasan.
 * Session key selalu agent-scoped dan unik per panggilan agar tidak ada
 * kebocoran konteks antar pelanggan.
 */
async function callOpenClawHttp(
  agentId: string,
  system: string,
  userText: string,
  history?: ChatHistoryItem[]
): Promise<string> {
  const base = (process.env.OPENCLAW_BASE_URL || process.env.OPENCLAW_URL || "http://127.0.0.1:18789").replace(/\/$/, "");
  const token = process.env.OPENCLAW_TOKEN || "";
  if (!token) throw new Error("OPENCLAW_TOKEN belum diisi di .env aplikasi.");
  const prior = (history ?? [])
    .filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string" && h.content.trim())
    .slice(-10);
  const messages = [
    { role: "system", content: system },
    ...prior.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: userText },
  ];
  const sessionKey = `agent:${agentId}:wa:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 75000);
  try {
    const res = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "x-openclaw-session-key": sessionKey,
      },
      body: JSON.stringify({ model: `openclaw/${agentId}`, stream: false, messages }),
      signal: ctrl.signal,
    });
    const raw = await res.text();
    const json = (() => { try { return JSON.parse(raw); } catch { return null; } })() as
      | { choices?: { message?: { content?: string } }[]; error?: { message?: string } }
      | null;
    const text = json?.choices?.[0]?.message?.content;
    if (!res.ok || !text || !String(text).trim()) {
      throw new Error(json?.error?.message || `OpenClaw agent error ${res.status}`);
    }
    return String(text).trim();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * OpenClaw Agent (22 Agu 2026): panggil gateway OpenClaw lokal via CLI.
 * model = agentId (mis. ikaral-wa-engine). System prompt aplikasi + riwayat
 * percakapan + pesan baru dikirim sebagai satu pesan agar agent mengikuti
 * aturan aplikasi (gerbang isolasi) sekaligus konteks percakapan.
 * Fallback lokasi CLI: /usr/bin/openclaw → openclaw.
 */
async function callOpenClawAgent(
  agentId: string,
  system: string,
  userText: string,
  history?: ChatHistoryItem[]
): Promise<string> {
  const { execFile } = await import("node:child_process");
  const os = await import("node:os");
  const fs = await import("node:fs");
  const path = await import("node:path");

  const prior = (history ?? [])
    .filter(
      (h) =>
        h && (h.role === "user" || h.role === "assistant") &&
        typeof h.content === "string" &&
        h.content.trim()
    )
    .slice(-16);

  const lines = [
    "[SISTEM / ATURAN AGENT — dari aplikasi iKARAL Command Center]",
    system,
    "",
    "[RIWAYAT PERCAKAPAN]",
    ...prior.map((h) => `${h.role}: ${h.content}`),
    "",
    "[PESAN BARU DARI PELANGGAN — balas pesan ini]",
    userText,
  ];

  const file = path.join(os.tmpdir(), `oc-agent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`);
  fs.writeFileSync(file, lines.join("\n"), "utf8");
  try {
    const out = await new Promise<string>((resolve, reject) => {
      execFile(
        "/usr/bin/openclaw",
        ["agent", "--agent", agentId, "--message-file", file, "--json"],
        { timeout: 90000, maxBuffer: 8 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err) {
            const detail = String(stderr || err.message || "").slice(0, 300);
            return reject(new Error(`OpenClaw CLI gagal: ${detail}`));
          }
          resolve(stdout);
        }
      );
    });
    const parsed = JSON.parse(out) as {
      status?: string;
      result?: { payloads?: { text?: string }[] };
      error?: string;
    };
    if (parsed.status !== "ok") {
      throw new Error(`OpenClaw run ${parsed.status ?? "error"}: ${parsed.error ?? ""}`);
    }
    const text = parsed.result?.payloads?.[0]?.text;
    if (!text || !String(text).trim()) {
      throw new Error("OpenClaw: agent tidak memberikan balasan.");
    }
    return String(text).trim();
  } finally {
    try {
      fs.unlinkSync(file);
    } catch {
      /* ignore */
    }
  }
}

// ------------------------------------------------------------
// Vision (single provider; deepseek is rejected)
// ------------------------------------------------------------
export async function callVision(
  provider: AiProviderId,
  model: string,
  system: string,
  userText: string,
  images: VisionImage[],
  maxTokens = 1000,
  temperature = 0.3
): Promise<string> {
  if (!isProviderId(provider)) throw new Error(`Provider "${provider}" tidak dikenal.`);
  if (!providerSupportsVision(provider)) {
    throw new Error(`Provider ${provider} tidak mendukung analisa gambar. Pilih OpenAI atau Gemini di Pengaturan.`);
  }
  const key = getProviderKey(provider);

  if (provider === "openai") {
    const content: unknown[] = images.map((img) => ({
      type: "image_url",
      image_url: { url: toDataUrl(img) },
    }));
    content.push({ type: "text", text: userText });
    const isGpt5 = /^gpt-(5|6)/.test(model);
    const completionTokens = isGpt5 ? Math.max(maxTokens, GPT5_MIN_COMPLETION_TOKENS) : maxTokens;
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content },
        ],
        ...(isGpt5
          ? { max_completion_tokens: completionTokens, reasoning_effort: "low" }
          : { max_tokens: completionTokens, temperature }),
      }),
    });
    const json = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: string } }[];
      error?: { message?: string };
    } | null;
    if (!res.ok || !json?.choices?.[0]?.message?.content) {
      throw new Error(json?.error?.message || `OpenAI error ${res.status}`);
    }
    return json.choices[0].message.content;
  }

  // DeepSeek: utamakan OCR lokal (baca teks nota/label/struk) → model teks DeepSeek (hemat & andal).
  // Kalau gambar tidak punya teks, fallback ke vision-exp dengan format OpenAI-compatible
  // (bug #2: `image: [b64]` DiDeepSeek abaikan gambar).
  if (provider === "deepseek") {
    let ocrText = "";
    try {
      ocrText = await extractOcrText(imageDataToBuffer(images[0]?.data || ""));
    } catch {
      ocrText = "";
    }
    const hasOcr = ocrText && ocrText.trim().length >= 8;
    const res = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: hasOcr ? "deepseek-v4-flash" : "deepseek-v4-flash-vision-exp",
        messages: hasOcr
          ? [
              { role: "system", content: system },
              { role: "user", content: `${userText}\n\n[TEKS HASIL OCR DARI GAMBAR]:\n${ocrText.trim()}` },
            ]
          : [
              {
                role: "user",
                content: [
                  { type: "image_url", image_url: { url: toDataUrl(images[0]) } },
                  { type: "text", text: `${system}\n\n${userText}` },
                ],
              },
            ],
        ...(hasOcr
          ? { max_tokens: maxTokens, temperature }
          : { max_tokens: Math.max(maxTokens, 2000), temperature }),
      }),
    });
    const json = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: string } }[];
      error?: { message?: string };
    } | null;
    if (!res.ok || !json?.choices?.[0]?.message?.content) {
      throw new Error(json?.error?.message || `DeepSeek error ${res.status}`);
    }
    return json.choices[0].message.content;
  }

  // gemini
  const parts: Record<string, unknown>[] = images.map((img) =>
    geminiPartsFromDataUrl(toDataUrl(img))
  );
  parts.push({ text: userText });
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        systemInstruction: { parts: [{ text: system }] },
        generationConfig: { maxOutputTokens: maxTokens, temperature },
      }),
    }
  );
  const json = (await res.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.candidates?.length) {
    throw new Error(json?.error?.message || `Gemini error ${res.status}`);
  }
  return json.candidates[0].content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

// ------------------------------------------------------------
// Product features (provider+model taken from settings)
// ------------------------------------------------------------
export function getProductAiConfig(): {
  visionProvider: AiProviderId;
  visionModel: string;
  textProvider: AiProviderId;
  textModel: string;
} {
  const db = getDb();
  const row = db.prepare(
    `SELECT vision_provider, vision_model, text_provider, text_model FROM settings LIMIT 1`
  ).get() as
    | { vision_provider: string; vision_model: string; text_provider: string; text_model: string }
    | undefined;
  const visionProvider = isProviderId(row?.vision_provider ?? "") ? (row!.vision_provider as AiProviderId) : "openai";
  const textProvider = isProviderId(row?.text_provider ?? "") ? (row!.text_provider as AiProviderId) : "deepseek";
  return {
    visionProvider,
    visionModel: row?.vision_model || "gpt-5-nano",
    textProvider,
    textModel: row?.text_model || "deepseek-chat",
  };
}

export async function analyzeProductVision(
  images: VisionImage[],
  categories: string[],
  priceHints: PriceHint[]
): Promise<ProductDraft> {
  const cfg = getProductAiConfig();
  const system = `Kamu adalah AI katalog produk IKARAL Professional Service — toko sparepart & aksesori ponsel (Apple & Android) di Palu & Manado.

POSISI & KONTEKS: Pahami bahwa produk yang dianalisa adalah sparepart/aksesori ponsel (LCD, baterai, IC, charger, casing, kamera, flexible, etc.) atau part serupa — bukan produk umum. Gunakan istilah yang dipakai pasar sparepart Indonesia (mis. "LCD iPhone 11 Super", "Baterai iPhone 13", "Charger Type-C"). Nama produk harus natural & familiar bagi penjual sparepart.

Kembalikan HANYA JSON valid dengan skema berikut:
{
  "name": "string — NAMA WAJIB mengikuti pola penamaan produk yang SUDAH ADA di katalog (lihat contoh nama di Referensi harga di bawah). Cari contoh dengan brand sama, tulis ulang polanya persis — huruf besar, urutan segmen, akhiran — cukup ganti bagian tipe/model. Contoh: katalog punya 'BATT SAM BT J7PRO/HQ-50S ORI PREMIUM' dan fotonya baterai Samsung A02S/A03/A03S seri HQ-50S → tulis 'BATT SAM BT A02S/A03/A03S/HQ-50S ORI PREMIUM'. JANGAN membuat format/urutan nama baru buatanmu. JANGAN tambahkan kode suplier di akhir nama (SYX, GMX, dsb)",
  "brand": "string — merek/merk produk bila terlihat di foto/label, kosongkan jika tidak ada",
  "category": "string — kategori paling cocok dari daftar berikut [${categories.join(", ") || "Umum"}], jika tidak ada yang cocok sarankan kategori baru yang singkat",
  "description": "string — deskripsi singkat 1-2 kalimat",
  "sellingPoints": ["string"] — 3-5 keunggulan/poin jual",
  "suggestedPrice": number — estimasi harga jual dalam Rupiah (bulat, tanpa simbol/desimal); bila ada label harga pakai angka itu",
  "cost": number — harga modal/beli dalam Rupiah bila terbaca dari label/nota/foto; 0 jika tidak ada",
  "stock": number — perkiraan jumlah stok bila tertera di foto (mis. jumlah, berat, isi kemasan); 0 jika tidak ada",
  "sku": "string — kode barang/SKU bila terlihat di barcode/label; kosongkan jika tidak ada",
  "unit": "string — satuan seperti pcs, box, ml, gr, set",
  "ocrText": "string — semua teks terbaca dari label/kemasan/nota, kosongkan jika tidak ada"
}

Kalau ragu antara dua nama produk, pilih nama yang paling umum dipakai toko/toko sparepart (bukan kata generik seperti "produk"). Jika brand produk di foto ada di katalog, NAMA WAJIB meniru pola nama produk brand itu (lihat Referensi harga).`;
  const hintText = priceHints.length
    ? `Referensi harga menurut kategori yang sudah ada:\n${priceHints
        .map((h) => `- ${h.category}: rata-rata Rp${h.avgPrice} (contoh: ${h.sampleNames.join(", ")})`)
        .join("\n")}`
    : "";

  // 02 Sep 2026: fallback berurutan. Provider utama dicoba lebih dulu, lalu
  // OpenAI dan Gemini tanpa mengulang provider yang sama. Kegagalan satu
  // provider tidak boleh membuat analisa produk langsung berhenti.
  const visionAttempts = [
    { provider: cfg.visionProvider, model: cfg.visionModel },
    { provider: "openai" as const, model: "gpt-5-nano" },
    { provider: "gemini" as const, model: "gemini-3.5-flash-lite" },
  ].filter((attempt, index, all) =>
    all.findIndex((x) => x.provider === attempt.provider && x.model === attempt.model) === index
  );
  const visionPrompt = `${hintText}\n\nAnalisa foto produk di atas dan isi skema JSON sesuai instruksi.`;
  let raw: string | null = null;
  let lastVisionError: unknown = null;
  for (const attempt of visionAttempts) {
    try {
      raw = await callVision(attempt.provider, attempt.model, system, visionPrompt, images, 1000, 0.3);
      break;
    } catch (error) {
      lastVisionError = error;
    }
  }
  if (raw === null) {
    throw lastVisionError instanceof Error ? lastVisionError : new Error("Semua provider vision gagal.");
  }
  const parsed = extractJson(raw);
  return {
    name: String(parsed.name ?? ""),
    brand: String(parsed.brand ?? ""),
    category: String(parsed.category ?? "Umum"),
    description: String(parsed.description ?? ""),
    sellingPoints: Array.isArray(parsed.sellingPoints)
      ? parsed.sellingPoints.map((x) => String(x))
      : [],
    suggestedPrice: Number(parsed.suggestedPrice ?? 0) || 0,
    cost: Number(parsed.cost ?? 0) || 0,
    stock: Number(parsed.stock ?? 0) || 0,
    sku: String(parsed.sku ?? ""),
    unit: String(parsed.unit ?? "pcs"),
    ocrText: String(parsed.ocrText ?? ""),
  };
}

export async function generateProductText(
  name: string,
  category: string,
  priceHints: PriceHint[]
): Promise<TextSuggestion> {
  const cfg = getProductAiConfig();
  const hintText = priceHints.length
    ? `\nReferensi harga:\n${priceHints
        .map((h) => `- ${h.category}: rata-rata Rp${h.avgPrice}`)
        .join("\n")}`
    : "";
  const system = `Kamu adalah copywriter katalog produk IKARAL Professional Service — toko sparepart & aksesori ponsel (Apple & Android) di Palu & Manado.

POSISI & KONTEKS: Produk yang kamu tulis adalah sparepart/aksesori ponsel (LCD, baterai, IC, charger, casing, kamera, flexible, dll). Deskripsi harus berbicara bahasa toko sparepart Indonesia yang natural (kualitas, kompatibilitas, kondisi), bukan bahasa produk kosmetik. Target pembaca: teknisi & pemilik HP yang cari pengganti part.

Kembalikan HANYA JSON valid dengan skema:
{
  "category": "string — kategori paling cocok (atau kategori baru singkat)",
  "description": "string — deskripsi menarik 1-2 kalimat bahasa Indonesia",
  "sellingPoints": ["string"] — 3-4 keunggulan produk",
  "suggestedPrice": number — estimasi harga Rupiah (bulat)
}`;
  const raw = await callChat(
    cfg.textProvider,
    cfg.textModel,
    system,
    `Nama produk: ${name}\nKategori awal: ${category || "Umum"}${hintText}\n\nBuat konten produk sesuai skema JSON.`,
    900,
    0.3
  );
  const parsed = extractJson(raw);
  return {
    category: String(parsed.category ?? category ?? "Umum"),
    description: String(parsed.description ?? ""),
    sellingPoints: Array.isArray(parsed.sellingPoints)
      ? parsed.sellingPoints.map((x) => String(x))
      : [],
    suggestedPrice: Number(parsed.suggestedPrice ?? 0) || 0,
  };
}

export async function chatComplete(
  provider: AiProviderId,
  model: string,
  system: string,
  userText: string
): Promise<string> {
  return callChat(provider, model, system, userText, 700, 0.3);
}

export function getPriceHints(products: Product[]): PriceHint[] {
  const byCat = new Map<string, { total: number; count: number; names: string[] }>();
  for (const p of products) {
    const cur = byCat.get(p.category) ?? { total: 0, count: 0, names: [] };
    cur.total += p.price;
    cur.count += 1;
    if (cur.names.length < 3) cur.names.push(p.name);
    byCat.set(p.category, cur);
  }
  return [...byCat.entries()].map(([category, v]) => ({
    category,
    avgPrice: Math.round(v.total / v.count),
    sampleNames: v.names,
  }));
}
