const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.POS_API_URL = 'http://pos.test';
process.env.POS_API_KEY = 'test-only-key';
const {
  resolveCabangPos,
  sanitizeCatalogQuery,
  normalizePosImageUrl,
  indexPublicCatalogImages,
  mapPosRowsToItems,
} = require('../src/lib/pos-catalog-policy.cjs');
const { resolveBarangId, pushOrderToPos } = require('../src/lib/pos-bridge.cjs');

const PALU = '5728ea6a-faee-4eb5-a40d-5211c6c2073b';
const TONDANO = 'cabang-utama-ikaral';

test('store labels resolve only to the mapped POS branch', () => {
  assert.equal(resolveCabangPos('Palu'), PALU);
  assert.equal(resolveCabangPos('iKARAL Palu'), PALU);
  assert.equal(resolveCabangPos('Manado/Tondano'), TONDANO);
  assert.equal(resolveCabangPos('iKARAL Service'), null);
});

test('catalog query strips phone-like payload data', () => {
  assert.equal(sanitizeCatalogQuery('charger Samsung 0812-3456-7890'), 'charger Samsung');
  assert.equal(sanitizeCatalogQuery('case iPhone 11'), 'case iPhone 11');
});

test('image URL policy allows only public POS photo paths', () => {
  assert.equal(normalizePosImageUrl('/foto-barang/test.webp'), 'https://pos.ikaral.id/foto-barang/test.webp');
  assert.equal(normalizePosImageUrl('http://127.0.0.1:7100/foto-barang/test.webp'), 'https://pos.ikaral.id/foto-barang/test.webp');
  assert.equal(normalizePosImageUrl('https://produk.ikaral.id/foto-barang/test.webp'), null);
  assert.equal(normalizePosImageUrl('https://evil.example/foto-barang/test.webp'), null);
  assert.equal(normalizePosImageUrl('https://pos.ikaral.id/api/public/katalog'), null);
});

test('public POS catalog image index matches by SKU and normalized product name', () => {
  const index = indexPublicCatalogImages([
    { kodeBarang: 'SKU-1', namaBarang: 'Charger 20W', fotoUrl: 'https://pos.ikaral.id/foto-barang/a.webp' },
    { kodeBarang: 'SKU-2', namaBarang: 'blocked', fotoUrl: 'https://produk.ikaral.id/foto-barang/b.webp' },
  ]);
  assert.equal(index.get('SKU-1'), 'https://pos.ikaral.id/foto-barang/a.webp');
  assert.equal(index.get('name:charger 20w'), 'https://pos.ikaral.id/foto-barang/a.webp');
  assert.equal(index.has('SKU-2'), false);
});

test('POS price/stock selection is branch-scoped and rejects same-name price ambiguity', () => {
  const rows = [
    { cabangId: PALU, kodeBarang: 'CASE-PL', namaBarang: 'Case Phone X', hargaJual: 100000, stok: 1, kategori: { nama: 'Case' } },
    { cabangId: TONDANO, kodeBarang: 'CASE-TD', namaBarang: 'Case Phone X', hargaJual: 80000, stok: 5, kategori: { nama: 'Case' } },
    { cabangId: PALU, kodeBarang: 'CHG-A', namaBarang: 'Charger Model A', hargaJual: 50000, stok: 2 },
    { cabangId: PALU, kodeBarang: 'CHG-B', namaBarang: 'Charger Model A', hargaJual: 45000, stok: 2 },
  ];
  const palu = mapPosRowsToItems(rows, PALU, new Map(), 20);
  const tondano = mapPosRowsToItems(rows, TONDANO, new Map(), 20);
  assert.equal(palu.items.some((x) => x.name === 'Case Phone X' && x.price === 100000 && x.stock === 1), true);
  assert.equal(tondano.items.some((x) => x.name === 'Case Phone X' && x.price === 80000 && x.stock === 5), true);
  assert.equal(palu.items.some((x) => x.name === 'Charger Model A'), false);
  assert.equal(palu.ambiguousCount, 1);
});

test('POS bridge resolves an external SKU without requiring a local product row', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.match(String(url), /api\/master\/barang/);
    assert.match(String(url), /cabangId=branch-test/);
    assert.equal(options.headers['X-Api-Key'], 'test-only-key');
    return { ok: true, json: async () => ({ data: [{ id: 'pos-item-test', kodeBarang: 'SKU-EXTERNAL' }] }) };
  };
  const db = { exec() {}, prepare() { return { get() { return undefined; }, run() {} }; } };
  try {
    const id = await resolveBarangId({ db, sku: 'SKU-EXTERNAL', cabangId: 'branch-test', productId: '' });
    assert.equal(id, 'pos-item-test');
  } finally {
    global.fetch = originalFetch;
  }
});

test('POS bridge refuses partial order pushes when any item is unmapped', async () => {
  const originalFetch = global.fetch;
  let postCalled = false;
  global.fetch = async (url, options) => {
    if (options.method === 'POST') postCalled = true;
    return { ok: true, json: async () => ({ data: [{ id: 'pos-valid', kodeBarang: 'SKU-VALID' }] }) };
  };
  const db = { exec() {}, prepare() { return { get() { return undefined; }, run() {} }; } };
  try {
    const result = await pushOrderToPos({
      db,
      orderId: 'synthetic-order',
      code: 'TEST-ONLY',
      store: 'Palu',
      namaCustomer: 'Synthetic Test',
      nomorWa: '6200000000000',
      items: [
        { productId: '', sku: 'SKU-VALID', nama: 'Synthetic valid', qty: 1 },
        { productId: '', sku: '', nama: 'Synthetic unmapped', qty: 1 },
      ],
    });
    assert.equal(result.status, 'skip');
    assert.equal(postCalled, false);
  } finally {
    global.fetch = originalFetch;
  }
});
