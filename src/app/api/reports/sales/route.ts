import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, isoMinusDays } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * F4 (23 Agu 2026): LAPORAN SALES — funnel konversi, produk terlaris,
 * sumber revenue (AI chat / manual / broadcast), jam sibuk.
 * GET /api/reports/sales?range=30
 */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const range = Number(new URL(req.url).searchParams.get("range") ?? "30") || 30;
  const start = isoMinusDays(range);

  // ── Funnel ──
  const chatsRow = db
    .prepare(`SELECT COUNT(*) AS c FROM conversations WHERE last_message_at >= ?`)
    .get(start) as { c: number };
  const ordersRow = db
    .prepare(`SELECT COUNT(*) AS c FROM orders WHERE created_at >= ?`)
    .get(start) as { c: number };
  const paidRow = db
    .prepare(`SELECT COUNT(*) AS c FROM orders WHERE paid_at IS NOT NULL AND paid_at >= ?`)
    .get(start) as { c: number };
  const completedRow = db
    .prepare(`SELECT COUNT(*) AS c FROM orders WHERE status = 'completed' AND paid_at >= ?`)
    .get(start) as { c: number };

  const funnel = {
    chats: chatsRow.c,
    orders: ordersRow.c,
    paid: paidRow.c,
    completed: completedRow.c,
    chatToOrder: ordersRow.c > 0 ? Math.round((ordersRow.c / Math.max(1, chatsRow.c)) * 100) : 0,
    orderToPaid: ordersRow.c > 0 ? Math.round((paidRow.c / ordersRow.c) * 100) : 0,
    paidToCompleted: paidRow.c > 0 ? Math.round((completedRow.c / paidRow.c) * 100) : 0,
  };

  // ── Produk terlaris (dari semua order dalam range) ──
  const orderRows = db
    .prepare(`SELECT items, paid_at FROM orders WHERE created_at >= ?`)
    .all(start) as { items: string; paid_at: string | null }[];
  const productMap = new Map<
    string,
    { name: string; qty: number; revenue: number }
  >();
  for (const o of orderRows) {
    try {
      const items = JSON.parse(o.items) as { productName: string; price: number; qty: number }[];
      for (const it of items) {
        const cur = productMap.get(it.productName) ?? { name: it.productName, qty: 0, revenue: 0 };
        cur.qty += Number(it.qty ?? 1);
        // 14 Okt 2026 (fix): revenue dihitung dari order LUNAS (paid_at terisi),
        // bukan hanya status='paid' — order shipped/completed tetap masuk omset.
        if (o.paid_at) cur.revenue += Number(it.price ?? 0) * Number(it.qty ?? 1);
        productMap.set(it.productName, cur);
      }
    } catch {
      /* skip malformed */
    }
  }
  const topProducts = [...productMap.values()]
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 10);

  // ── Sumber revenue (asal order) ──
  const sourceRows = db
    .prepare(
      `SELECT source, SUM(total) AS revenue, COUNT(*) AS c
       FROM orders WHERE paid_at IS NOT NULL AND paid_at >= ? GROUP BY source ORDER BY revenue DESC`
    )
    .all(start) as { source: string; revenue: number; c: number }[];
  const revenueBySource = sourceRows.map((r) => ({
    source: String(r.source),
    revenue: Number(r.revenue ?? 0),
    orders: Number(r.c ?? 0),
  }));

  // ── Jam sibuk (WITA) dari order dalam range ──
  const createdRows = db
    .prepare(`SELECT created_at FROM orders WHERE created_at >= ?`)
    .all(start) as { created_at: string }[];
  const hourMap = new Map<string, { label: string; revenue: number; orders: number }>();
  for (const r of createdRows) {
    const d = new Date(r.created_at);
    const wita = new Date(d.getTime() + 8 * 3600 * 1000);
    const hour = wita.getUTCHours();
    const key = `${String(hour).padStart(2, "0")}:00`;
    const cur = hourMap.get(key) ?? { label: key, revenue: 0, orders: 0 };
    cur.orders += 1;
    hourMap.set(key, cur);
  }
  const peakHours = [...hourMap.entries()]
    .map(([, v]) => v)
    .sort((a, b) => a.label.localeCompare(b.label));

  // ── Total ──
  const totals = db
    .prepare(
      `SELECT SUM(total) AS revenue, COUNT(*) AS c FROM orders WHERE paid_at IS NOT NULL AND paid_at >= ?`
    )
    .get(start) as { revenue: number | null; c: number };

  return NextResponse.json({
    range,
    funnel,
    topProducts,
    revenueBySource,
    peakHours,
    totalRevenue: totals.revenue ?? 0,
    totalPaidOrders: totals.c,
  });
}
