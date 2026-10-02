import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { checkAgentApiKey } from "@/lib/agent-api";
import { getPaymentsByOrder } from "@/lib/payment";

export const dynamic = "force-dynamic";

/** GET /api/agent/tracking/[code] — status order via kode (nomor nota). Utk agent. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  initDb();
  if (!checkAgentApiKey(req.headers.get("x-api-key"), req.headers.get("x-agent-id"))) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }
  const { code } = await ctx.params;
  const db = getDb();
  const order = db.prepare(
    `SELECT o.*, c.name AS customer_name, c.wa AS wa
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.code = ? OR o.id = ?`
  ).get(String(code).trim().toUpperCase(), String(code).trim()) as Record<string, unknown> | undefined;
  if (!order) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });

  let items: Record<string, unknown>[] = [];
  try { items = JSON.parse(String(order.items ?? "[]")); } catch { items = []; }

  return NextResponse.json({
    order: {
      code: String(order.code),
      status: String(order.status),
      payment_method: String(order.payment_method ?? ""),
      subtotal: Number(order.subtotal ?? 0),
      shipping: Number(order.shipping ?? 0),
      total: Number(order.total ?? 0),
      source: String(order.source ?? ""),
      createdAt: String(order.created_at ?? ""),
      paidAt: order.paid_at ? String(order.paid_at) : null,
    },
    customer: { name: String(order.customer_name ?? ""), wa: String(order.wa ?? "") },
    items,
    payments: getPaymentsByOrder(String(order.id)),
  });
}
