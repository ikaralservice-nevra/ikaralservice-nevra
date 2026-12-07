'use strict';

function canSeeMasterFinance(role) {
  return role === 'owner' || role === 'admin';
}

function maskMasterRow(row, role) {
  if (canSeeMasterFinance(role)) return { ...row };
  return { ...row, harga_beli: 0, margin: 0, supplier: '' };
}

function maskMasterDetail(row, role) {
  if (!row || canSeeMasterFinance(role)) return row ? { ...row } : null;
  return { ...row, harga_beli: null, margin: null, supplier: '' };
}

function filterMasterHistory(rows, role) {
  if (canSeeMasterFinance(role)) return rows;
  return rows.filter((row) => !['cost', 'import_master', 'master_import_update'].includes(String(row.field || '')));
}

module.exports = { canSeeMasterFinance, maskMasterRow, maskMasterDetail, filterMasterHistory };
