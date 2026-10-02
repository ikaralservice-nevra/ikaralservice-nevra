import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { checkAgentApiKey, agentWriteEnabled } from "@/lib/agent-api";
import { getPaymentsByOrder, createPaymentForOrder } from "@/lib/payment";

export const dynamic = "force-dynamic";

/** GET /api/agent/payments?orderCode=xxx — daftar payment order. */
export async function GET(req: NextRequest) {
  initDb();
  if (!checkAgentApiKey(req.headers.get("x-api-key"), req.headers.get("x-agent-id"))) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }
  const db = getDb();
  const code = new URL(req.url).searchParams.get("orderCode")?.trim() ?? "";
  if (!code) return NextResponse.json({ error: "orderCode wajib diisi" }, { status: 400 });
  const order = db.prepare(`SELECT id FROM orders WHERE code = ?`).get(code) as { id: string } | undefined;
  if (!order) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ payments: getPaymentsByOrder(order.id) });
}

/** POST /api/agent/payments — trigger payment utk order (agent). WAJIB agent_write_enabled=1. */
export async function POST(req: NextRequest) {
  initDb();
  if (!checkAgentApiKey(req.headers.get("x-api-key"), req.headers.get("x-agent-id"))) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }
  if (!agentWriteEnabled()) {
    return NextResponse.json({ error: "Transaksi agent nonaktif. Aktifkan settings.agent_write_enabled=1." }, { status: 403 });
  }
  const db = getDb();
  const body = (await req.json().catch(() => null)) as { orderCode?: string; method?: "qris" | "transfer" } | null;
  const code = body?.orderCode?.trim();
  if (!code) return NextResponse.json({ error: "orderCode wajib diisi" }, { status: 400 });
  const order = db.prepare(`SELECT id FROM orders WHERE code = ?`).get(code) as { id: string } | undefined;
  if (!order) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });
  const payment = await createPaymentForOrder(order.id, body?.method ?? "qris");
  return NextResponse.json({ payment });
}
