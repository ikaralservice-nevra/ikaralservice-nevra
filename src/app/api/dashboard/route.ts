import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, isoMinusDays } from "@/lib/db";
import type { DashboardStat, RevenuePoint } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const rangeStart = isoMinusDays(30);
  const prevRangeStart = isoMinusDays(60);

  const revenueRow = db
    .prepare(
      `SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS c FROM orders
       WHERE paid_at IS NOT NULL AND paid_at >= ?`
    )
    .get(rangeStart) as { total: number; c: number };

  const prevRevenueRow = db
    .prepare(
      `SELECT COALESCE(SUM(total), 0) AS total FROM orders
       WHERE paid_at IS NOT NULL AND paid_at >= ? AND paid_at < ?`
    )
    .get(prevRangeStart, rangeStart) as { total: number };

  const ordersRow = db
    .prepare(`SELECT COUNT(*) AS c FROM orders WHERE created_at >= ?`)
    .get(rangeStart) as { c: number };
  const prevOrdersRow = db
    .prepare(
      `SELECT COUNT(*) AS c FROM orders WHERE created_at >= ? AND created_at < ?`
    )
    .get(prevRangeStart, rangeStart) as { c: number };

  const customersRow = db
    .prepare(`SELECT COUNT(*) AS c FROM customers WHERE created_at >= ?`)
    .get(rangeStart) as { c: number };
  const prevCustomersRow = db
    .prepare(
      `SELECT COUNT(*) AS c FROM customers WHERE created_at >= ? AND created_at < ?`
    )
    .get(prevRangeStart, rangeStart) as { c: number };

  const convosRow = db
    .prepare(`SELECT COUNT(*) AS c FROM conversations WHERE last_message_at >= ?`)
    .get(rangeStart) as { c: number };
  const prevConvosRow = db
    .prepare(
      `SELECT COUNT(*) AS c FROM conversations WHERE last_message_at >= ? AND last_message_at < ?`
    )
    .get(prevRangeStart, rangeStart) as { c: number };

  const unreadRow = db
    .prepare(`SELECT COALESCE(SUM(unread), 0) AS c FROM conversations`)
    .get() as { c: number };

  const delta = (cur: number, prev: number) =>
    prev === 0 ? (cur > 0 ? 100 : 0) : Math.round(((cur - prev) / prev) * 100);

  const stats: DashboardStat = {
    revenue: revenueRow.total,
    revenueDelta: delta(revenueRow.total, prevRevenueRow.total),
    orders: ordersRow.c,
    ordersDelta: delta(ordersRow.c, prevOrdersRow.c),
    customers: customersRow.c,
    customersDelta: delta(customersRow.c, prevCustomersRow.c),
    conversations: convosRow.c,
    conversationsDelta: delta(convosRow.c, prevConvosRow.c),
    unreadChats: unreadRow.c,
  };

  // Revenue last 14 days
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
      .get(dayStart.toISOString(), dayEnd.toISOString()) as {
      total: number;
      c: number;
    };
    revenue.push({
      label: dayStart.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
      }),
      revenue: row.total,
      orders: row.c,
    });
  }

  return NextResponse.json({ stats, revenue });
}