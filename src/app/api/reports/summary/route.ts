import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, isoMinusDays } from "@/lib/db";
import type { ReportSummary, RevenuePoint } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const range = new URL(req.url).searchParams.get("range") ?? "30";
  const days = Number(range) || 30;
  const start = isoMinusDays(days);

  const ordersInRange = db
    .prepare(`SELECT COUNT(*) AS c FROM orders WHERE created_at >= ?`)
    .get(start) as { c: number };
  const paidRows = db
    .prepare(`SELECT SUM(total) AS total, COUNT(*) AS c FROM orders WHERE paid_at IS NOT NULL AND paid_at >= ?`)
    .get(start) as { total: number | null; c: number };
  const itemsRow = db
    .prepare(`SELECT COUNT(*) AS c FROM orders WHERE created_at >= ?`)
    .get(start) as { c: number };

  const customersAll = (db.prepare(`SELECT COUNT(*) AS c FROM customers`).get() as { c: number }).c;
  const newCustomers = (db.prepare(`SELECT COUNT(*) AS c FROM customers WHERE created_at >= ?`).get(start) as { c: number }).c;

  const totalOrders = ordersInRange.c;
  const totalRevenue = paidRows.total ?? 0;
  const paidOrders = paidRows.c;

  // items calculation (sum of item qty)
  const orderRows = db.prepare(`SELECT items FROM orders WHERE created_at >= ?`).all(start) as { items: string }[];
  let totalItems = 0;
  for (const r of orderRows) {
    try {
      totalItems += (JSON.parse(r.items) as { qty: number }[]).reduce((s, i) => s + i.qty, 0);
    } catch {
      /* ignore */
    }
  }

  const summary: ReportSummary = {
    totalRevenue,
    totalOrders,
    totalItems,
    avgOrderValue: totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0,
    totalCustomers: customersAll,
    newCustomers,
    paidOrders,
    conversionRate: totalOrders > 0 ? Math.round((paidOrders / totalOrders) * 100) : 0,
  };

  const revenue: RevenuePoint[] = [];
  for (let i = 13; i >= 0; i--) {
    const dayStart = new Date();
    dayStart.setDate(dayStart.getDate() - i);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const row = db
      .prepare(
        `SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS c FROM orders
         WHERE paid_at IS NOT NULL AND paid_at >= ? AND paid_at < ?`
      )
      .get(dayStart.toISOString(), dayEnd.toISOString()) as { total: number; c: number };
    revenue.push({
      label: dayStart.toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
      revenue: row.total,
      orders: row.c,
    });
  }

  return NextResponse.json({ summary, revenue });
}