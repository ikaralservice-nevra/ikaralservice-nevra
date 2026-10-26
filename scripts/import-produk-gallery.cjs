#!/usr/bin/env node
/**
 * Impor SEMUA foto produk dari produk.ikaral.id ke galeri marketing.ikaral.id.
 * 26 Okt 2026 (perintah Kapten): pakai gambar WATERMARK (_wm.webp), simpan
 * external_id/SKU untuk matching ke katalog lokal nanti. Tidak menimpa foto
 * yang sudah ada — dedupe via SHA-256. Jalankan: node scripts/import-produk-gallery.cjs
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

const db = new DatabaseSync(DB_PATH);
const s = db.prepare("SELECT produk_api_url, produk_api_token_enc FROM settings LIMIT 1").get() || {};
const base = String(s.produk_api_url || "https://produk.ikaral.id").replace(/\/+$/, "");
const token = dec(s.produk_api_token_enc);
if (!token) {
  console.error("Token produk API kosong.");
  process.exit(1);
}

const localRows = db.prepare("SELECT id, sku, name FROM products").all();
const bySku = new Map(localRows.map((r) => [String(r.sku).trim().toLowerCase(), r]));
const byName = new Map(localRows.map((r) => [String(r.name).trim().toLowerCase(), r]));
const existsHash = db.prepare("SELECT id, external_sku FROM gallery WHERE file_hash = ? LIMIT 1");
const updateExisting = db.prepare(
  `UPDATE gallery SET external_id = ?, external_sku = ?, external_name = ?,
     product_id = CASE WHEN product_id IS NULL OR product_id = '' THEN ? ELSE product_id END
   WHERE id = ?`
);
const insert = db.prepare(
  `INSERT INTO gallery
   (id, product_id, name, caption, data, thumb, media_type, width, height, size_bytes,
    original_bytes, source, created_at, file_name, file_path, original_name, review_status,
    file_hash, external_id, external_sku, external_name)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'produk-api', ?, ?, '', ?, 'pending', ?, ?, ?, ?)`
);

const sharp = (() => { try { return require("sharp"); } catch { return null; } })();
const uid = () => `gal_${Math.random().toString(36).slice(2, 10)}`;
const iso = () => new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getBuf(url, tries = 5) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) {
        const retryAfter = Number(r.headers.get("retry-after") || 0) * 1000;
        if (r.status === 429 && i < tries) {
          const wait = retryAfter || 3000 * i;
          console.log(`429 rate-limit → tunggu ${Math.round(wait / 1000)}s`);
          await sleep(wait);
          continue;
        }
        throw new Error(`HTTP ${r.status}`);
      }
      const ab = await r.arrayBuffer();
      if (!ab.byteLength) throw new Error("buffer kosong");
      return Buffer.from(ab);
    } catch (e) {
      lastErr = e;
      if (i < tries) await sleep(500 * i);
    }
  }
  throw lastErr;
}

async function fetchCatalog() {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    let r;
    for (let attempt = 1; attempt <= 6; attempt++) {
      r = await fetch(`${base}/api/v1/public/catalog?limit=50&page=${page}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30000),
      });
      if (r.ok) break;
      if (r.status === 429 && attempt < 6) {
        const wait = Math.min(120000, 15000 * attempt);
        console.log(`catalog 429 → tunggu ${Math.round(wait / 1000)}s (percobaan ${attempt}/6)`);
        await sleep(wait);
        continue;
      }
      throw new Error(`catalog HTTP ${r.status}`);
    }
    const j = await r.json();
    const data = Array.isArray(j?.data) ? j.data : [];
    out.push(...data);
    const totalPages = Number(j?.pagination?.totalPages || 1);
    console.log(`catalog page ${page}/${totalPages} → ${data.length} produk`);
    if (!data.length || page >= totalPages) break;
  }
  return out;
}

function localMatch(p) {
  const sku = String(p.sku || "").trim().toLowerCase();
  if (sku && bySku.has(sku)) return bySku.get(sku);
  const name = String(p.name || "").trim().toLowerCase();
  if (name && byName.has(name)) return byName.get(name);
  return null;
}

let inserted = 0, dup = 0, failed = 0, linked = 0;

async function importOne(p, im, idx) {
  try {
    const full = await getBuf(im.imageUrl);
    const hash = crypto.createHash("sha256").update(full).digest("hex");
    const local = localMatch(p);
    const existing = existsHash.get(hash);
    // Duplikat hanya dilewati bila gambar itu memang milik produk yang sama.
    // Kalau gambar yang sama dipakai produk lain, tetap buat baris galeri untuk
    // produk tersebut agar external_sku tidak hilang.
    if (existing && String(existing.external_sku || "") === String(p.sku || "")) {
      updateExisting.run(String(p.id || ""), String(p.sku || ""), String(p.name || ""), local?.id || "", existing.id);
      dup++;
      if (local) linked++;
      return;
    }
    let thumbBuf;
    try {
      thumbBuf = await getBuf(im.thumbnailUrl);
    } catch {
      thumbBuf = null;
    }
    if (!thumbBuf && sharp) {
      try {
        thumbBuf = await sharp(full).resize({ width: 320, height: 320, fit: "inside" }).webp({ quality: 72 }).toBuffer();
      } catch { thumbBuf = Buffer.alloc(0); }
    }
    if (!thumbBuf) thumbBuf = full;
    let width = 0, height = 0;
    if (sharp) {
      try { const m = await sharp(full).metadata(); width = Number(m.width || 0); height = Number(m.height || 0); } catch {}
    }
    const remoteName = String(im.imageUrl || "").split("/").pop() || `${p.sku || "produk"}.webp`;
    const nm = String(p.name || "Produk") + (idx > 0 ? ` (${idx + 1})` : "");
    const caption = [p.brand, p.category, p.sku].filter(Boolean).join(" · ");
    insert.run(
      uid(),
      local?.id || null,
      nm,
      caption,
      full.toString("base64"),
      thumbBuf.toString("base64"),
      String(im.mimeType || "image/webp"),
      width,
      height,
      full.byteLength,
      full.byteLength,
      iso(),
      remoteName,
      remoteName,
      hash,
      String(p.id || ""),
      String(p.sku || ""),
      String(p.name || "")
    );
    inserted++;
    if (local) linked++;
    if ((inserted + dup) % 10 === 0) console.log(`progress: ${inserted} baru, ${dup} duplikat`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${p.sku || p.id} ${p.name}: ${e instanceof Error ? e.message : e}`);
  }
}

(async () => {
  const products = await fetchCatalog();
  console.log(`produk dari API: ${products.length}`);
  const jobs = [];
  const countBySku = db.prepare("SELECT COUNT(*) c FROM gallery WHERE external_sku = ? AND source = 'produk-api'");
  let skipped = 0;
  for (const p of products) {
    const images = Array.isArray(p.images) && p.images.length ? p.images : p.imageUrl ? [{ imageUrl: p.imageUrl, thumbnailUrl: p.thumbnailUrl }] : [];
    const already = Number(countBySku.get(String(p.sku || "")).c || 0);
    if (images.length > 0 && already >= images.length) { skipped++; continue; }
    images.forEach((im, idx) => { if (im?.imageUrl) jobs.push({ p, im, idx }); });
  }
  console.log(`sudah lengkap (skip): ${skipped} produk`);
  console.log(`foto (watermark): ${jobs.length}`);
  let cursor = 0;
  const workers = Array.from({ length: 2 }, async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      await importOne(job.p, job.im, job.idx);
    }
  });
  await Promise.all(workers);
  const total = db.prepare("SELECT COUNT(*) c FROM gallery").get().c;
  const apiRows = db.prepare("SELECT COUNT(*) c FROM gallery WHERE source='produk-api'").get().c;
  console.log(`SELESAI: baru=${inserted} duplikat=${dup} gagal=${failed} linked_lokal=${linked} total_gallery=${total} source_produk_api=${apiRows}`);
  db.close();
})();
