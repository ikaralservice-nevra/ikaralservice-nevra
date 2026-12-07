const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const {
  fetchPosMasterRows,
  upsertPosMasterRows,
} = require('../src/lib/pos-master-sync.cjs');

const branches = [
  { name: 'Palu', id: 'palu-id' },
  { name: 'Tondano', id: 'tondano-id' },
];

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function row(branchId, sku, price) {
  return {
    cabangId: branchId,
    kodeBarang: sku,
    namaBarang: `Barang ${sku}`,
    kategori: { nama: 'Aksesoris' },
    supplier: { nama: 'Supplier rahasia' },
    hargaBeli: 20,
    nilaiMargin: 50,
    hargaJual: price,
    stok: 8,
    stokMinimum: 2,
    barcode: `BC-${sku}`,
    fotoUrl: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

test('POS full-list fetch keeps region-specific prices separate without unstable pagination', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const cabangId = u.searchParams.get('cabangId');
    const branch = branches.find((x) => x.id === cabangId);
    calls.push({ branch: branch.name, all: u.searchParams.get('all') });
    return response(200, {
      success: true,
      data: [row(branch.id, 'SKU-1', branch.name === 'Palu' ? 100 : 120)],
    });
  };

  const result = await fetchPosMasterRows({
    baseUrl: 'http://127.0.0.1:7100',
    apiKey: 'test-key',
    fetchImpl,
    branches,
  });
  assert.equal(result.Palu[0].price, 100);
  assert.equal(result.Tondano[0].price, 120);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.all === 'true'));
  assert.ok(result.Palu[0].photoUrl === '');
});

test('POS row with wrong branch is rejected before any write', async () => {
  const fetchImpl = async () => response(200, {
    success: true,
    data: [row('wrong-branch', 'SKU-1', 100)],
  });
  await assert.rejects(
    fetchPosMasterRows({ baseUrl: 'http://127.0.0.1:7100', apiKey: 'test-key', fetchImpl, branches: [branches[0]] }),
    { code: 'POS_BRANCH_MISMATCH' },
  );
});

test('master sync upserts only master_items and leaves product catalog/branch prices untouched', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE master_items (
      id TEXT PRIMARY KEY, kode_barang TEXT NOT NULL DEFAULT '', nama TEXT NOT NULL,
      kategori TEXT NOT NULL DEFAULT '', supplier TEXT NOT NULL DEFAULT '',
      harga_beli REAL NOT NULL DEFAULT 0, margin REAL NOT NULL DEFAULT 0,
      harga_jual REAL NOT NULL DEFAULT 0, stok INTEGER NOT NULL DEFAULT 0,
      stok_min INTEGER NOT NULL DEFAULT 0, barcode TEXT NOT NULL DEFAULT '',
      cabang TEXT NOT NULL DEFAULT '', foto_url TEXT NOT NULL DEFAULT '',
      source_created_at TEXT NOT NULL DEFAULT '', source_updated_at TEXT NOT NULL DEFAULT '',
      imported_at TEXT NOT NULL, norm_name TEXT NOT NULL DEFAULT '', name_key TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX idx_master_kode_cabang ON master_items(kode_barang,cabang);
    CREATE TABLE products(id TEXT PRIMARY KEY, price REAL NOT NULL DEFAULT 0);
    CREATE TABLE product_branch_prices(product_id TEXT, branch TEXT, price REAL);
  `);
  const data = {
    Palu: [{ sku: 'SKU-1', name: 'Barang SKU-1', branch: 'Palu', category: 'Aksesoris', supplier: 'Supplier', cost: 20, margin: 50, price: 100, stock: 8, minStock: 2, barcode: 'BC-SKU-1', photoUrl: '', createdAt: '', updatedAt: '', normName: 'BARANG SKU 1' }],
    Tondano: [{ sku: 'SKU-1', name: 'Barang SKU-1', branch: 'Tondano', category: 'Aksesoris', supplier: 'Supplier', cost: 20, margin: 50, price: 120, stock: 8, minStock: 2, barcode: 'BC-SKU-1', photoUrl: '', createdAt: '', updatedAt: '', normName: 'BARANG SKU 1' }],
  };
  const result = upsertPosMasterRows(db, data, '2026-12-03T00:00:00.000Z');
  assert.deepEqual(result, {
    total: 2,
    inserted: 2,
    updated: 0,
    branches: { Palu: { received: 1, inserted: 1, updated: 0 }, Tondano: { received: 1, inserted: 1, updated: 0 } },
  });
  assert.deepEqual(db.prepare('SELECT cabang,harga_jual FROM master_items ORDER BY cabang').all().map((r) => ({ ...r })), [
    { cabang: 'Palu', harga_jual: 100 },
    { cabang: 'Tondano', harga_jual: 120 },
  ]);
  assert.equal(db.prepare('SELECT count(*) n FROM products').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM product_branch_prices').get().n, 0);
  db.close();
});
