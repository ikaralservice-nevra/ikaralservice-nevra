'use strict';

const { resolveCabangPos } = require('./pos-bridge.cjs');
const POS_PUBLIC_ORIGIN = 'https://pos.ikaral.id';
const PRODUCT_PHOTO_PREFIX = '/foto-barang/';

function normalizeProductName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function sanitizeCatalogQuery(raw) {
  return String(raw ?? '')
    // Phone-like numbers are not product attributes and must not go to POS logs.
    .replace(/(?:\+?62|0)\s*(?:\d[\s-]*){8,}/g, ' ')
    .replace(/\b\d{10,}\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s.+-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/** Accept only product photos served through the approved POS vhost. */
function normalizePosImageUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  let url;
  try {
    url = new URL(value, POS_PUBLIC_ORIGIN);
  } catch {
    return null;
  }
  if (!url.pathname.startsWith(PRODUCT_PHOTO_PREFIX)) return null;
  if (url.username || url.password) return null;
  if (url.hostname === 'pos.ikaral.id' && url.protocol === 'https:') {
    return `${POS_PUBLIC_ORIGIN}${url.pathname}`;
  }
  // The marketing service calls the POS backend on loopback. Rewrite only its
  // known public-photo path to the verified POS vhost; never fetch loopback.
  if ((url.hostname === '127.0.0.1' || url.hostname === 'localhost') && url.port === '7100' && url.protocol === 'http:') {
    return `${POS_PUBLIC_ORIGIN}${url.pathname}`;
  }
  return null;
}

function indexPublicCatalogImages(rows) {
  const index = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    const url = normalizePosImageUrl(row.fotoUrl);
    if (!url) continue;
    const sku = String(row.kodeBarang || '').trim().toUpperCase();
    if (sku) {
      index.set(sku, url);
      if (sku.endsWith('-PL')) index.set(sku.slice(0, -3), url);
    }
    const name = normalizeProductName(row.namaBarang);
    if (name) index.set(`name:${name}`, url);
  }
  return index;
}

/**
 * Keep only the requested POS branch. If the same name has conflicting prices
 * inside that branch, omit it rather than choosing an arbitrary price.
 */
function mapPosRowsToItems(rows, cabangId, imageIndex = new Map(), limit = 15) {
  if (!cabangId || !Array.isArray(rows)) return { items: [], ambiguousCount: 0 };
  const groups = new Map();
  for (const row of rows) {
    if (!row || typeof row !== 'object' || String(row.cabangId || '') !== String(cabangId)) continue;
    const name = String(row.namaBarang || '').trim();
    const price = Number(row.hargaJual);
    if (!name || !Number.isFinite(price) || price <= 0) continue;
    const key = normalizeProductName(name);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ row, name, price });
  }

  const items = [];
  let ambiguousCount = 0;
  for (const group of groups.values()) {
    const prices = new Set(group.map((x) => x.price));
    if (prices.size > 1) {
      ambiguousCount++;
      continue;
    }
    group.sort((a, b) => Number(b.row.stok || 0) - Number(a.row.stok || 0));
    const { row, name, price } = group[0];
    const rawStock = row.stok;
    const parsedStock = Number(rawStock);
    const stockKnown = rawStock !== undefined && rawStock !== null && String(rawStock).trim() !== '' && Number.isFinite(parsedStock);
    const sku = String(row.kodeBarang || '').trim();
    const imageUrl = (sku ? imageIndex.get(sku.toUpperCase()) || (sku.toUpperCase().endsWith('-PL') ? imageIndex.get(sku.slice(0, -3).toUpperCase()) : undefined) : undefined)
      || imageIndex.get(`name:${normalizeProductName(name)}`)
      || null;
    items.push({
      externalId: sku || undefined,
      sku: sku || undefined,
      name,
      price,
      stock: stockKnown ? Math.max(0, parsedStock) : 0,
      stockKnown,
      imageUrl,
      description: String(row.kategori?.nama || '').trim(),
      formattedPrice: `Rp${Math.round(price).toLocaleString('id-ID')}`,
    });
    if (items.length >= Math.max(1, Number(limit) || 15)) break;
  }
  return { items, ambiguousCount };
}

module.exports = { resolveCabangPos, normalizeProductName, sanitizeCatalogQuery, normalizePosImageUrl, indexPublicCatalogImages, mapPosRowsToItems };
