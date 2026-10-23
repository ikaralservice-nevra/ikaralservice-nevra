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

  const rows = db
    .prepare(
      `SELECT o.id, o.code, o.status, o.cod_state, o.total, o.printed_at,
              o.created_at, c.name AS customer_name
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.status IN ('created','pending_payment')
         AND o.cod_state IN ('struk_terkirim','menunggu_pickup','dikirim')
         AND (o.printed_at IS NULL OR o.printed_at = '')
       ORDER BY o.created_at ASC
       LIMIT 8`
    )
    .all() as Record<string, unknown>[];

  return NextResponse.json({
    success: true,
    serverTime: new Date().toISOString(),
    data: rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      status: String(r.status),
      codState: String(r.cod_state),
      total: Number(r.total),
      customerName: String(r.customer_name ?? "-"),
      createdAt: String(r.created_at),
      stikerUrl: `/api/orders/${encodeURIComponent(String(r.id))}/stiker?format=html&autoprint=1`,
    })),
  });
}
