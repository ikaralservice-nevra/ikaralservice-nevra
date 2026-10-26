#!/usr/bin/env node
/**
 * J3 — Dry-run label AI untuk galeri (26 Okt 2026, perintah Kapten).
 * Hanya MENGISI kolom ai_* + review_status='pending'. TIDAK rename file/name.
 * Jalankan: node scripts/gallery-ai-label.cjs [--limit N] [--force] [--concurrency 2]
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const ROOT = path.resolve(__dirname, "..");
const DB_PATH = process.env.IKARAL_DATA_DIR
  ? path.join(process.env.IKARAL_DATA_DIR, "ikaral.db")
  : path.join(ROOT, ".data", "ikaral.db");

const env = Object.fromEntries(
  fs.readFileSync(path.join(ROOT, ".env"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")];
    })
);

const encKey = crypto.createHash("sha256").update(env.ENCRYPTION_SECRET || "").digest();
function dec(v) {
  try {
    const [a, b, c] = String(v || "").split(".");
    const d = crypto.createDecipheriv("aes-256-gcm", encKey, Buffer.from(a, "base64"));
    d.setAuthTag(Buffer.from(b, "base64"));
    return Buffer.concat([d.update(Buffer.from(c, "base64")), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}

const args = process.argv.slice(2);
const getArg = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const LIMIT = Number(getArg("--limit", "0")) || 0;
const FORCE = args.includes("--force");
const CONCURRENCY = Math.max(1, Math.min(4, Number(getArg("--concurrency", "2")) || 2));

const db = new DatabaseSync(DB_PATH);
const providers = Object.fromEntries(
  db.prepare("SELECT provider, api_key_enc, active FROM ai_providers").all().map((r) => [r.provider, r])
);
const settings = db.prepare("SELECT vision_provider, vision_model FROM settings LIMIT 1").get() || {};
const provider = String(settings.vision_provider || "gemini").toLowerCase();
const model = String(settings.vision_model || "gemini-3.5-flash-lite");
const providerRow = providers[provider];
const apiKey = providerRow ? dec(providerRow.api_key_enc) : "";
if (!apiKey || Number(providerRow?.active) !== 1) {
  console.error(`Provider vision ${provider} tidak aktif / key kosong.`);
  process.exit(1);
}

const PROMPT = `Kamu menganalisis foto produk toko sparepart/aksesoris HP iKARAL.
Balas HANYA JSON valid, tanpa markdown, dengan skema:
{"title":"nama produk paling spesifik yang terlihat","brand":"merek","category":"kategori ringkas","object_type":"jenis barang","key_text":"teks label yang terbaca","confidence":0.0}
Aturan:
- title = merek + tipe + varian/warna yang benar-benar terlihat. Jangan mengarang tipe jika tidak terbaca.
- category contoh: LCD, BATERAI, CHARGER, KABEL, CASING, TEMPERED GLASS, KAMERA, SPEAKER, FLEX, AKSESORIS, LAIN-LAIN.
- key_text = semua teks label yang terbaca, maksimal 200 karakter.
- confidence 0.0–1.0; turunkan bila gambar buram, bukan produk, atau tipe tidak yakin.
- Jika bukan produk, title deskriptif dan category "LAIN-LAIN".`;

async function callGemini(b64, mime) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ inline_data: { mime_type: mime, data: b64 } }, { text: PROMPT }] }],
        generationConfig: { maxOutputTokens: 400, temperature: 0.1, responseMimeType: "application/json" },
      }),
    }
  );
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error?.message || `Gemini ${r.status}`);
  return j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
}

async function callDeepSeek(b64, mime) {
  const row = providers.deepseek;
  const key = row ? dec(row.api_key_enc) : "";
  if (!key) throw new Error("DeepSeek key kosong");
  const r = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "deepseek-v4-flash-vision-exp",
      messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } }, { type: "text", text: PROMPT }] }],
      max_tokens: 2000,
      temperature: 0.1,
    }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error?.message || `DeepSeek ${r.status}`);
  return j?.choices?.[0]?.message?.content || "";
}

function parseLabel(raw) {
  let t = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("JSON label tidak ditemukan");
  const j = JSON.parse(t.slice(start, end + 1));
  const clip = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  return {
    title: clip(j.title, 140),
    brand: clip(j.brand, 60),
    category: clip(j.category, 60),
    objectType: clip(j.object_type, 60),
    keyText: clip(j.key_text, 300),
    confidence: Math.max(0, Math.min(1, Number(j.confidence) || 0)),
  };
}

const rows = db
  .prepare(
    `SELECT id, name, data, media_type, ai_processed_at FROM gallery
     WHERE media_type LIKE 'image/%' AND length(data) > 100
     ${FORCE ? "" : "AND (ai_processed_at IS NULL OR ai_processed_at = '')"}
     ORDER BY created_at ASC ${LIMIT > 0 ? `LIMIT ${LIMIT}` : ""}`
  )
  .all();

console.log(`J3 gallery AI label: ${rows.length} gambar · provider ${provider}/${model} · concurrency ${CONCURRENCY}`);

const update = db.prepare(
  `UPDATE gallery SET
     original_name = CASE WHEN original_name = '' THEN name ELSE original_name END,
     ai_name = ?, ai_brand = ?, ai_category = ?, ai_key_text = ?,
     ai_confidence = ?, ai_raw = ?, ai_model = ?, ai_processed_at = ?,
     review_status = 'pending',
     file_hash = CASE WHEN file_hash = '' THEN ? ELSE file_hash END
   WHERE id = ?`
);

let done = 0;
let failed = 0;
const stats = [];

async function work(row) {
  const b64 = String(row.data || "");
  const mime = String(row.media_type || "image/webp");
  const hash = crypto.createHash("sha256").update(b64).digest("hex");
  let lastErr = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      let raw;
      if (provider === "gemini") raw = await callGemini(b64, mime);
      else if (provider === "deepseek") raw = await callDeepSeek(b64, mime);
      else raw = await callGemini(b64, mime);
      const label = parseLabel(raw);
      update.run(
        label.title,
        label.brand,
        label.category,
        label.keyText,
        label.confidence,
        raw.slice(0, 4000),
        `${provider}/${model}`,
        new Date().toISOString(),
        hash,
        row.id
      );
      done++;
      stats.push({ id: row.id, name: row.name, ...label });
      console.log(`[${done}/${rows.length}] ${row.id} conf=${label.confidence.toFixed(2)} → ${label.title}`);
      return;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
      if (attempt < 2) await new Promise((r) => setTimeout(r, 800));
    }
  }
  failed++;
  console.log(`[FAIL] ${row.id} ${row.name}: ${lastErr}`);
}

(async () => {
  let idx = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (idx < rows.length) {
      const row = rows[idx++];
      await work(row);
    }
  });
  await Promise.all(workers);
  const avg = stats.length ? stats.reduce((a, b) => a + b.confidence, 0) / stats.length : 0;
  const low = stats.filter((s) => s.confidence < 0.7).length;
  console.log(`SELESAI: sukses=${done} gagal=${failed} avg_conf=${avg.toFixed(2)} low_conf=${low}`);
  db.close();
})();
