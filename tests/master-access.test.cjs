const test = require('node:test');
const assert = require('node:assert/strict');
const {
  canSeeMasterFinance,
  maskMasterRow,
  maskMasterDetail,
  filterMasterHistory,
} = require('../src/lib/master-access.cjs');

test('only owner/admin can see master finance and supplier fields', () => {
  const row = { nama: 'Barang', harga_beli: 100, margin: 25, supplier: 'Supplier' };
  assert.equal(canSeeMasterFinance('owner'), true);
  assert.equal(canSeeMasterFinance('admin'), true);
  for (const role of ['user', 'agent', 'kasir', 'teknisi']) {
    assert.deepEqual(maskMasterRow(row, role), { ...row, harga_beli: 0, margin: 0, supplier: '' });
    assert.deepEqual(maskMasterDetail(row, role), { ...row, harga_beli: null, margin: null, supplier: '' });
  }
  assert.deepEqual(maskMasterRow(row, 'owner'), row);
});

test('non-admin history omits import summaries that contain cost values', () => {
  const rows = [
    { field: 'price', new_value: 'jual 150' },
    { field: 'cost', new_value: '100' },
    { field: 'import_master', new_value: 'beli 100 · jual 150' },
    { field: 'master_import_update', new_value: 'beli 100 · jual 150' },
  ];
  assert.deepEqual(filterMasterHistory(rows, 'user'), [rows[0]]);
  assert.deepEqual(filterMasterHistory(rows, 'admin'), rows);
});
