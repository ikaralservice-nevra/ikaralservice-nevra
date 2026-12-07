/**
 * ── PERAWATAN ORDER (30 Okt 2026, perintah Kapten) ──
 * Order yang sudah 2 hari tidak dijemput OJOL otomatis pindah dari laman
 * Order ke laman "Orderan Batal": status → cancelled, cod_state → batal,
 * cancelled_at dicatat. Order LUNAS (paid) yang belum dijemput TIDAK
 * dibatalkan otomatis (risiko refund) — hanya dicatat monitor_event
 * supaya admin tindak lanjuti manual.
 */
import { getDb } from "./db";
import { monitorEvent } from "./monitor";
const { ORDER_STALE_AGE_MS } = require("./order-followup-policy.cjs") as { ORDER_STALE_AGE_MS: number };

export { ORDER_STALE_AGE_MS };

export interface AutoCancelResult {
  cancelled: string[];
  paidStale: string[];
}

export function autoCancelStaleOrders(db = getDb()): AutoCancelResult {
  const out: AutoCancelResult = { cancelled: [], paidStale: [] };
  const rows = db
    .prepare(
      `SELECT id, code, status, COALESCE(cod_state,'') AS cod_state, created_at
       FROM orders
       WHERE status IN ('created','pending_payment','paid')
         AND COALESCE(cod_state,'') NOT IN ('dikirim','cod_lunas','batal')
         AND created_at IS NOT NULL AND created_at <> ''`
    )
    .all() as { id: string; code: string; status: string; cod_state: string; created_at: string }[];

  const now = Date.now();
  for (const r of rows) {
    const t = Date.parse(String(r.created_at));
    if (!Number.isFinite(t) || now - t < ORDER_STALE_AGE_MS) continue;
    const code = String(r.code);
    if (String(r.status) === "paid") {
      out.paidStale.push(code);
      continue;
    }
    try {
      db.prepare(
        `UPDATE orders SET status = 'cancelled', cod_state = 'batal', cancelled_at = ? WHERE id = ?`
      ).run(new Date().toISOString(), String(r.id));
      out.cancelled.push(code);
      monitorEvent(
        "order_cancelled",
        `🚫 Order batal otomatis: ${code}`,
        `Umur >2 hari tanpa penjemputan OJOL (cod_state: ${r.cod_state || "—"}). Pindah ke laman Orderan Batal.`,
        { orderId: String(r.id), code }
      );
    } catch {
      /* per-barisan aman */
    }
  }
  if (out.paidStale.length) {
    try {
      monitorEvent(
        "order_cancelled",
        `⚠️ Order LUNAS belum dijemput >2 hari`,
        `Perlu tindak lanjut admin (refund/lanjut kirim): ${out.paidStale.join(", ")}`,
        { paidStale: out.paidStale }
      );
    } catch {
      /* opsional */
    }
  }
  return out;
}
