import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { checkAgentApiKey } from "@/lib/agent-api";

export const dynamic = "force-dynamic";

/** GET /api/agent/dashboard — ringkasan business utk agent. */
export async function GET(req: NextRequest) {
  initDb();
  if (!checkAgentApiKey(req.headers.get("x-api-key"), req.headers.get("x-agent-id"))) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }
  const db = getDb();
  const products = db.prepare(`SELECT COUNT(*) c, SUM(stock) s FROM products`).get() as { c: number; s: number | null };
  const lowStock = db.prepare(`SELECT COUNT(*) c FROM products WHERE stock <= 5`).get() as { c: number };
  const customers = db.prepare(`SELECT COUNT(*) c FROM customers`).get() as { c: number };
  const orders = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(total),0) revenue FROM orders`).get() as { c: number; revenue: number };
  const pending = db.prepare(`SELECT COUNT(*) c FROM orders WHERE status = 'pending_payment'`).get() as { c: number };
  return NextResponse.json({
    productCount: products.c,
    totalStock: Number(products.s ?? 0),
    lowStockCount: lowStock.c,
    customerCount: customers.c,
    orderCount: orders.c,
    revenue: Number(orders.revenue ?? 0),
    pendingPaymentCount: pending.c,
  });
}
