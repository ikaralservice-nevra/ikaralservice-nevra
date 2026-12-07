/**
 * pos-bridge.cjs — FASE 1 INTEGRASI agent marketing ↔ POS (20 Nov 2026, Thex)
 *
 * Jembatan SATU ARAH: order marketing (chat_ai) → POS `/api/master/order`
 * sehingga kasir POS melihatnya di laman Order (sumber kebenaran transaksi = POS).
 *
 * PRINSIP KEAMANAN:
 *  - Murni CommonJS, TANPA dependensi aplikasi lain → bisa diuji mandiri.
 *  - SEMUA kegagalan ditangkap: push gagal TIDAK BOLEH mengganggu flow order lama.
 *  - Order tanpa mapping barang POS (mis. item live `icis_…`) = skip, dicatat.
 *  - Kupon/diskon final tetap diputuskan di POS (Fase 1: kupon marketing dicatat
 *    di catatan order, tidak ikut dikirim).
 */
'use strict';

const POS_API_URL = process.env.POS_API_URL || 'http://127.0.0.1:7100';
const POS_API_KEY = process.env.POS_API_KEY || '';

/* Mapping nama store marketing → cabangId POS (peta final Kapten, 20 Nov 2026). */
const CABANG_POS = Object.freeze({
  Palu: '5728ea6a-faee-4eb5-a40d-5211c6c2073b',
  'Manado/Tondano': 'cabang-utama-ikaral',
  'Tondano/Manado': 'cabang-utama-ikaral',
  Tondano: 'cabang-utama-ikaral',
  Manado: 'cabang-utama-ikaral',
  'Admin/Pusat': 'cabang-utama-ikaral'
});

/** Cache barangId POS per (cabangId|sku) — diisi ulang per proses. */
const barangCache = new Map();

function normalizeSku(v) {
  return String(v || '').trim().toUpperCase();
}

/** Nama store marketing → cabangId POS. '' → null (skip). */
function resolveCabangPos(store) {
  const s = String(store || '').trim();
  if (!s) return null;
  if (CABANG_POS[s]) return CABANG_POS[s];
  const normalized = s.toLowerCase();
  if (normalized.includes('palu')) return CABANG_POS.Palu;
  if (normalized.includes('tondano') || normalized.includes('manado')) return CABANG_POS['Manado/Tondano'];
  if (normalized.includes('admin') || normalized.includes('pusat')) return CABANG_POS['Admin/Pusat'];
  return null;
}

function ensureSyncTables(db) {
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS pos_order_sync (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        pos_kode TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        error TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pos_sync_order ON pos_order_sync(order_id);
      CREATE TABLE IF NOT EXISTS pos_product_map (
        product_id TEXT NOT NULL,
        cabang_id TEXT NOT NULL,
        pos_barang_id TEXT NOT NULL,
        kode_barang TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        PRIMARY KEY (product_id, cabang_id)
      );
    `);
  } catch {
    /* tabel opsional — tidak boleh menjatuhkan order */
  }
}

function catatSync(db, orderId, status, posKode, error) {
  try {
    db.prepare(
      `INSERT INTO pos_order_sync (id, order_id, pos_kode, status, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      `pos_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      String(orderId),
      String(posKode || ''),
      String(status),
      String(error || '').slice(0, 400),
      new Date().toISOString()
    );
  } catch {
    /* log opsional */
  }
}

/** Cari barangId POS untuk sku di cabang tertentu (cache → tabel → API POS). */
async function resolveBarangId({ db, sku, cabangId, productId }) {
  const key = `${cabangId}|${sku}`;
  if (barangCache.has(key)) return barangCache.get(key);

  let dariTabel = null;
  const localProductId = String(productId || '').trim();
  if (localProductId) {
    try {
      const row = db
        .prepare(`SELECT pos_barang_id FROM pos_product_map WHERE product_id = ? AND cabang_id = ?`)
        .get(localProductId, cabangId);
      if (row && row.pos_barang_id) dariTabel = String(row.pos_barang_id);
    } catch {
      /* tabel belum ada */
    }
  }
  if (dariTabel) {
    barangCache.set(key, dariTabel);
    return dariTabel;
  }

  if (!POS_API_KEY) return null;
  try {
    const url = `${POS_API_URL}/api/master/barang?search=${encodeURIComponent(sku)}&cabangId=${encodeURIComponent(cabangId)}&all=true`;
    const res = await fetch(url, {
      headers: { 'X-Api-Key': POS_API_KEY },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const json = await res.json();
    const rows = Array.isArray(json?.data) ? json.data : [];
    const hit = rows.find((b) => String(b.kodeBarang || '').toUpperCase() === sku);
    const hasil = hit ? String(hit.id) : null;
    if (hasil) {
      barangCache.set(key, hasil);
      if (localProductId) {
        try {
          db.prepare(
            `INSERT OR REPLACE INTO pos_product_map (product_id, cabang_id, pos_barang_id, kode_barang, updated_at)
             VALUES (?, ?, ?, ?, ?)`
          ).run(localProductId, cabangId, hasil, sku, new Date().toISOString());
        } catch {
          /* cache tabel opsional */
        }
      }
    }
    return hasil;
  } catch {
    return null;
  }
}

/**
 * Push satu order marketing ke POS.
 * @param {object} p
 * @param {any} p.db — DatabaseSync (sqlite) marketing
 * @param {string} p.orderId — id order marketing
 * @param {string} p.code — kode invoice marketing
 * @param {string} p.store — nama store device (utk cabang POS)
 * @param {string} p.namaCustomer
 * @param {string} p.nomorWa — 62xxxx/08xxx
 * @param {Array<{productId:string, sku:string|null, nama:string, qty:number}>} p.items
 * @param {number} p.shipping — ongkir rupiah
 * @param {number} p.total — total order marketing (utk catatan)
 * @param {string} p.kuponKodeMarketing — '' bila tidak ada
 * @returns {Promise<{status:'sent'|'skip'|'error', posKode?:string, alasan?:string}>}
 */
async function pushOrderToPos({ db, orderId, code, store, namaCustomer, nomorWa, items, shipping = 0, total = 0, kuponKodeMarketing = '' }) {
  ensureSyncTables(db);
  try {
    const prior = db.prepare(`SELECT pos_kode FROM pos_order_sync WHERE order_id = ? AND status = 'sent' ORDER BY created_at DESC LIMIT 1`).get(String(orderId));
    if (prior) return { status: 'sent', posKode: String(prior.pos_kode || '') };
  } catch { /* table may be unavailable; continue with guarded API path */ }
  const cabangId = resolveCabangPos(store);
  if (!cabangId) {
    catatSync(db, orderId, 'skip', '', `store tidak dikenal: ${store || '(kosong)'}`);
    return { status: 'skip', alasan: 'store tidak dikenal' };
  }
  if (!POS_API_KEY) {
    catatSync(db, orderId, 'skip', '', 'POS_API_KEY belum diset');
    return { status: 'skip', alasan: 'POS_API_KEY belum diset' };
  }

  // Susun item POS: barangId via sku. Item tanpa sku/barang → order di-skip total
  // (POS wajib minimal 1 barang valid; jangan kirim setengah).
  const posItems = [];
  const skipAlasan = [];
  for (const it of items) {
    const sku = normalizeSku(it.sku);
    if (!sku) {
      skipAlasan.push(`${it.nama || 'item'} (tanpa SKU POS)`);
      continue;
    }
    const barangId = await resolveBarangId({ db, sku, cabangId, productId: it.productId });
    if (!barangId) {
      skipAlasan.push(`${it.nama || sku} (tidak ada di POS ${store})`);
      continue;
    }
    posItems.push({ barangId, qty: it.qty });
  }
  if (skipAlasan.length || posItems.length === 0) {
    catatSync(db, orderId, 'skip', '', skipAlasan.join('; ') || 'tidak ada item terpetakan');
    return { status: 'skip', alasan: skipAlasan.join('; ') || 'tidak ada item terpetakan' };
  }

  const catatan = [
    `Order agent marketing ${code}`,
    kuponKodeMarketing ? `kupon marketing: ${kuponKodeMarketing} (validasi di POS)` : 'tanpa kupon',
    `total marketing: Rp${Number(total || 0).toLocaleString('id-ID')}`
  ].join(' · ');

  const payload = {
    cabangId,
    nomorWa,
    namaCustomer,
    alamat: '',
    items: posItems,
    ongkir: Number(shipping) || 0,
    sumber: 'WA',
    metodeBayar: 'COD',
    catatan: catatan.slice(0, 1000)
  };

  try {
    const res = await fetch(`${POS_API_URL}/api/master/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': POS_API_KEY },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      const msg = String(json?.message || `HTTP ${res.status}`).slice(0, 300);
      catatSync(db, orderId, 'error', '', msg);
      console.warn('[pos-bridge] order_sync_failed');
      return { status: 'error', alasan: msg };
    }
    const posKode = String(json?.data?.kode || '');
    catatSync(db, orderId, 'sent', posKode, '');
    console.log('[pos-bridge] order_sync_sent');
    return { status: 'sent', posKode };
  } catch (e) {
    const msg = String(e?.message || e).slice(0, 300);
    catatSync(db, orderId, 'error', '', msg);
    console.warn('[pos-bridge] order_sync_failed');
    return { status: 'error', alasan: msg };
  }
}

/**
 * Push satu BOOKING SERVICE marketing ke POS (laman pos.ikaral.id/kupon).
 * Dibuat 20 Nov 2026 (perintah Kapten) — supaya booking agent tampil di laman
 * kupon POS dan siap dikonversi kasir ke service.
 * @returns {Promise<{status:'sent'|'skip'|'error', posKode?:string, alasan?:string}>}
 */
async function pushBookingToPos({ db, bookingId, code, store, namaCustomer, nomorWa, brand, model, complaint, address, source }) {
  ensureSyncTables(db);
  try {
    const prior = db.prepare(`SELECT pos_kode FROM pos_order_sync WHERE order_id = ? AND status = 'sent' ORDER BY created_at DESC LIMIT 1`).get(String(bookingId));
    if (prior) return { status: 'sent', posKode: String(prior.pos_kode || '') };
  } catch { /* table may be unavailable; continue with guarded API path */ }
  const cabangId = resolveCabangPos(store);
  if (!cabangId) {
    catatSync(db, bookingId, 'skip', '', `store tidak dikenal: ${store || '(kosong)'}`);
    return { status: 'skip', alasan: 'store tidak dikenal' };
  }
  if (!POS_API_KEY) {
    catatSync(db, bookingId, 'skip', '', 'POS_API_KEY belum diset');
    return { status: 'skip', alasan: 'POS_API_KEY belum diset' };
  }
  const wa62 = String(nomorWa || '').replace(/[^\d]/g, '');
  if (!wa62 || !namaCustomer) {
    catatSync(db, bookingId, 'skip', '', 'data booking belum lengkap (nama/nomor WA)');
    return { status: 'skip', alasan: 'data booking belum lengkap' };
  }
  const tipePerangkat = [String(brand || '').trim(), String(model || '').trim()].filter(Boolean).join(' ') || 'Perangkat (belum dirinci)';
  const tipe = String(address || '').trim() ? 'HOME_SERVICE' : 'DATANG';
  const payload = {
    cabangId,
    nomorWa: wa62,
    namaCustomer: String(namaCustomer).slice(0, 120),
    tipe,
    tipePerangkat: tipePerangkat.slice(0, 120),
    keluhan: (String(complaint || '').trim() || 'Booking service via agent chat').slice(0, 1000),
    alamat: String(address || '').trim().slice(0, 300) || null,
    jadwal: new Date().toISOString(),
    sumber: 'WA',
    catatan: `Booking marketing ${code} (sumber asli: ${String(source || 'chat')})`.slice(0, 1000)
  };
  try {
    const res = await fetch(`${POS_API_URL}/api/master/booking`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': POS_API_KEY },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      const msg = String(json?.message || `HTTP ${res.status}`).slice(0, 300);
      catatSync(db, bookingId, 'error', '', msg);
      console.warn('[pos-bridge] booking_sync_failed');
      return { status: 'error', alasan: msg };
    }
    const posKode = String(json?.data?.kode || '');
    catatSync(db, bookingId, 'sent', posKode, '');
    console.log('[pos-bridge] booking_sync_sent');
    return { status: 'sent', posKode };
  } catch (e) {
    const msg = String(e?.message || e).slice(0, 300);
    catatSync(db, bookingId, 'error', '', msg);
    console.warn('[pos-bridge] booking_sync_failed');
    return { status: 'error', alasan: msg };
  }
}

module.exports = { pushOrderToPos, pushBookingToPos, resolveCabangPos, resolveBarangId, CABANG_POS };
