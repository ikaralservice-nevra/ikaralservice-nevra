'use strict';

const crypto = require('node:crypto');
const { normalizePosImageUrl } = require('./pos-catalog-policy.cjs');

const MAX_ROWS_PER_BRANCH = 20_000;
const POS_BRANCHES = Object.freeze([
  { name: 'Palu', id: '5728ea6a-faee-4eb5-a40d-5211c6c2073b' },
  { name: 'Tondano', id: 'cabang-utama-ikaral' },
]);

function makeError(code, message, status = 502) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
}

function normalizePosBase(raw) {
  let url;
  try {
    url = new URL(String(raw || 'http://127.0.0.1:7100').trim());
  } catch {
    throw makeError('POS_CONFIG', 'Alamat API POS tidak valid.', 503);
  }
  const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '7100';
  const publicPos = url.protocol === 'https:' && url.hostname === 'pos.ikaral.id' && !url.port;
  if (!local && !publicPos) {
    throw makeError('POS_CONFIG', 'Host API POS tidak termasuk sumber yang diizinkan.', 503);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw makeError('POS_CONFIG', 'Alamat API POS tidak valid.', 503);
  }
  return url.origin;
}

async function requestBranchList({ baseUrl, apiKey, branch, fetchImpl }) {
  const url = new URL('/api/master/barang', baseUrl);
  url.searchParams.set('cabangId', branch.id);
  // POS pagination orders only by createdAt (not unique), so page boundaries
  // can repeat/skip rows. all=true returns the complete branch result in one
  // read-only response and is bounded below before any local write.
  url.searchParams.set('all', 'true');
  let response;
  try {
    response = await fetchImpl(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'iKARAL-Marketing-MasterSync/1.0',
        'X-Api-Key': apiKey,
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw makeError('POS_UNREACHABLE', 'API master POS tidak dapat dijangkau.');
  }
  if (!response.ok) {
    const status = response.status;
    const code = status === 401 || status === 403 ? 'POS_AUTH' : status === 429 ? 'POS_RATE_LIMIT' : 'POS_HTTP';
    throw makeError(code, `API master POS menolak sinkronisasi (HTTP ${status}).`, status === 429 ? 503 : 502);
  }
  let json;
  try {
    json = await response.json();
  } catch {
    throw makeError('POS_RESPONSE', 'Respons API master POS bukan JSON yang valid.');
  }
  if (json?.success !== true) {
    throw makeError('POS_RESPONSE', 'API master POS tidak mengembalikan hasil sukses.');
  }
  if (!Array.isArray(json?.data)) {
    throw makeError('POS_RESPONSE', 'API master POS tidak mengembalikan daftar barang lengkap.');
  }
  return json.data;
}

function normalizeMasterName(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/\b(SYX|GMX|TDC)\b/g, ' ')
    .replace(/\b(BATTREY|BATREY|BATRAI|BATERE|BATERAI|BATTERY)\b/g, 'BATTERY')
    .replace(/\b(HEADPHONE|EARPHONE|HEADSET)\b/g, 'HEADSET')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function textField(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return String(value.nama ?? value.name ?? '').trim();
  return String(value).trim();
}

function mapMasterRow(row, branch) {
  if (!row || typeof row !== 'object' || String(row.cabangId || '') !== branch.id) {
    throw makeError('POS_BRANCH_MISMATCH', 'Data API POS tidak sesuai dengan cabang yang diminta.', 502);
  }
  const sku = String(row.kodeBarang || '').trim();
  const name = String(row.namaBarang || '').trim();
  const price = Number(row.hargaJual);
  const stock = Number(row.stok);
  if (!sku || !name || !Number.isFinite(price) || !Number.isFinite(stock)) {
    throw makeError('POS_INVALID_ROW', 'Ada baris master POS yang tidak memiliki kode, nama, harga, atau stok valid.', 502);
  }
  const normName = normalizeMasterName(name);
  const rawPhoto = String(row.fotoUrl || '').trim();
  return {
    sku,
    name,
    category: textField(row.kategori),
    supplier: textField(row.supplier),
    cost: Number.isFinite(Number(row.hargaBeli)) ? Number(row.hargaBeli) : 0,
    margin: Number.isFinite(Number(row.nilaiMargin)) ? Number(row.nilaiMargin) : 0,
    price,
    stock: Math.trunc(stock),
    minStock: Number.isFinite(Number(row.stokMinimum)) ? Math.trunc(Number(row.stokMinimum)) : 0,
    barcode: String(row.barcode || '').trim(),
    photoUrl: normalizePosImageUrl(rawPhoto) || '',
    branch: branch.name,
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
    normName,
  };
}

async function fetchBranchRows({ baseUrl, apiKey, branch, fetchImpl = fetch }) {
  const rows = await requestBranchList({ baseUrl, apiKey, branch, fetchImpl });
  if (rows.length === 0) {
    throw makeError('POS_EMPTY_BRANCH', `Master POS cabang ${branch.name} kosong; sinkronisasi dibatalkan.`, 409);
  }
  if (rows.length > MAX_ROWS_PER_BRANCH) {
    throw makeError('POS_SIZE_LIMIT', 'Jumlah master POS melampaui batas aman sinkronisasi.', 502);
  }

  const mapped = rows.map((row) => mapMasterRow(row, branch));
  const seen = new Set();
  for (const row of mapped) {
    if (seen.has(row.sku)) {
      throw makeError('POS_DUPLICATE_SKU', 'POS mengembalikan SKU ganda pada cabang yang sama; sinkronisasi dibatalkan.', 409);
    }
    seen.add(row.sku);
  }
  return mapped;
}

async function fetchPosMasterRows({ baseUrl, apiKey, fetchImpl = fetch, branches = POS_BRANCHES }) {
  if (!String(apiKey || '').trim()) {
    throw makeError('POS_CONFIG', 'POS_API_KEY belum dikonfigurasi.', 503);
  }
  const safeBase = normalizePosBase(baseUrl);
  const byBranch = {};
  for (const branch of branches) {
    byBranch[branch.name] = await fetchBranchRows({
      baseUrl: safeBase,
      apiKey: String(apiKey).trim(),
      branch,
      fetchImpl,
    });
  }
  return byBranch;
}

function upsertPosMasterRows(db, rowsByBranch, importedAt = new Date().toISOString()) {
  const branches = Object.keys(rowsByBranch || {});
  const counts = {};
  const insert = db.prepare(`
    INSERT INTO master_items
      (id, kode_barang, nama, kategori, supplier, harga_beli, margin, harga_jual,
       stok, stok_min, barcode, cabang, foto_url, source_created_at, source_updated_at,
       imported_at, norm_name, name_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(kode_barang, cabang) DO UPDATE SET
      nama=excluded.nama, kategori=excluded.kategori, supplier=excluded.supplier,
      harga_beli=excluded.harga_beli, margin=excluded.margin, harga_jual=excluded.harga_jual,
      stok=excluded.stok, stok_min=excluded.stok_min, barcode=excluded.barcode,
      foto_url=excluded.foto_url, source_created_at=excluded.source_created_at,
      source_updated_at=excluded.source_updated_at, imported_at=excluded.imported_at,
      norm_name=excluded.norm_name, name_key=excluded.name_key
  `);
  const exists = db.prepare('SELECT id FROM master_items WHERE kode_barang = ? AND cabang = ?');
  const now = String(importedAt);
  let totalInserted = 0;
  let totalUpdated = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const branch of branches) {
      let inserted = 0;
      let updated = 0;
      for (const row of rowsByBranch[branch]) {
        const previous = exists.get(row.sku, branch);
        const id = previous?.id ? String(previous.id) : `mst_${crypto.randomUUID()}`;
        insert.run(
          id, row.sku, row.name, row.category, row.supplier, row.cost, row.margin,
          row.price, row.stock, row.minStock, row.barcode, branch, row.photoUrl,
          row.createdAt, row.updatedAt, now, row.normName, row.normName,
        );
        if (previous) updated++;
        else inserted++;
      }
      counts[branch] = { received: rowsByBranch[branch].length, inserted, updated };
      totalInserted += inserted;
      totalUpdated += updated;
    }
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
  return { total: totalInserted + totalUpdated, inserted: totalInserted, updated: totalUpdated, branches: counts };
}

async function syncPosMasterCatalog(db, options = {}) {
  const rows = await fetchPosMasterRows({
    baseUrl: options.baseUrl ?? process.env.POS_API_URL,
    apiKey: options.apiKey ?? process.env.POS_API_KEY,
    fetchImpl: options.fetchImpl ?? fetch,
    branches: options.branches ?? POS_BRANCHES,
  });
  return upsertPosMasterRows(db, rows, options.importedAt);
}

module.exports = {
  POS_BRANCHES,
  normalizePosBase,
  mapMasterRow,
  fetchBranchRows,
  fetchPosMasterRows,
  upsertPosMasterRows,
  syncPosMasterCatalog,
};
