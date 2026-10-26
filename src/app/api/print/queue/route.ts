import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/print/queue
 *  17 Okt 2026 (perintah Kapten): ANTRIAN PRINT STIKER THERMAL otomatis.
 *  Order COD aktif yang kuponnya sudah dibuat (share-location) dan stikernya
 *  BELUM dicetak (printed_at kosong) → dicetak otomatis oleh Print Center
 *  di PC kasir SEBELUM kurir OJOL datang. */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  // 26 Okt 2026 (perintah Kapten): DUA jenis stiker —
  // 1) BELUM DIBAYAR → dicetak saat kupon dikirim (admin siapkan barang).
  // 2) LUNAS → dicetak setelah admin/ojol menandai order dibayar.
  const sel = `SELECT o.id, o.code, o.status, o.cod_state, o.total, o.printed_at,
                      o.created_at, c.name AS customer_name`;
  const from = ` FROM orders o JOIN customers c ON c.id = o.customer_id`;
  const unpaid = db
    .prepare(
      `${sel}${from}
       WHERE o.status IN ('created','pending_payment')
         AND o.cod_state IN ('struk_terkirim','menunggu_pickup','dikirim','restock')
         AND (o.printed_at IS NULL OR o.printed_at = '')
       ORDER BY o.created_at ASC LIMIT 8`
    )
    .all() as Record<string, unknown>[];
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const lunas = db
    .prepare(
      `${sel}${from}
       WHERE o.status IN ('paid','shipped','completed')
         AND o.paid_at IS NOT NULL AND o.paid_at >= ?
         AND (o.lunas_printed_at IS NULL OR o.lunas_printed_at = '')
       ORDER BY o.paid_at ASC LIMIT 8`
    )
    .all(since) as Record<string, unknown>[];

  const rows: Record<string, unknown>[] = [
    ...unpaid.map((r) => ({ ...r, print_kind: "belum_bayar" })),
    ...lunas.map((r) => ({ ...r, print_kind: "lunas" })),
  ];
  return NextResponse.json({
    success: true,
    serverTime: new Date().toISOString(),
    data: rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      status: String(r.status),
      codState: String(r.cod_state),
      printKind: String(r.print_kind),
      total: Number(r.total),
      customerName: String(r.customer_name ?? "-"),
      createdAt: String(r.created_at),
      stikerUrl: `/api/orders/${encodeURIComponent(String(r.id))}/stiker?format=html&autoprint=1`,
    })),
  });
}
