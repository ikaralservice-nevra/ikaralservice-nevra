import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import { checkAgentApiKey, agentWriteEnabled, nextInvoiceCode } from "@/lib/agent-api";

export const dynamic = "force-dynamic";

/** GET /api/agent/orders — daftar order (agent). Filter: q, status, limit. */
export async function GET(req: NextRequest) {
  initDb();
  if (!checkAgentApiKey(req.headers.get("x-api-key"), req.headers.get("x-agent-id"))) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const status = searchParams.get("status")?.trim() ?? "";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "20") || 20, 1), 100);

  let sql = `SELECT o.id, o.code, o.customer_id, c.name AS customer_name, c.phone AS phone,
    o.items, o.subtotal, o.shipping, o.discount, o.total, o.status, o.payment_method, o.source, o.created_at, o.paid_at, o.device_id
    FROM orders o JOIN customers c ON c.id = o.customer_id WHERE 1=1`;
  const params: string[] = [];
  if (q) { sql += ` AND (o.code LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)`; const l = `%${q}%`; params.push(l, l, l); }
  if (status) { sql += ` AND o.status = ?`; params.push(status); }
  sql += ` ORDER BY o.created_at DESC LIMIT ?`;
  params.push(String(limit));
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return NextResponse.json({ orders: rows });
}

/** POST /api/agent/orders — buat order (agent). WAJIB agent_write_enabled=1.
 *  Body: { customerWa, customerName?, items:[{sku, qty}], paymentMethod?, autoPayment?, deviceId? } */
export async function POST(req: NextRequest) {
  initDb();
  if (!checkAgentApiKey(req.headers.get("x-api-key"), req.headers.get("x-agent-id"))) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }
  if (!agentWriteEnabled()) {
    return NextResponse.json({ error: "Transaksi agent nonaktif. Aktifkan settings.agent_write_enabled=1." }, { status: 403 });
  }
  const db = getDb();
  const body = (await req.json().catch(() => null)) as {
    customerWa?: string; customerName?: string; items?: { sku: string; qty: number }[];
    paymentMethod?: string; autoPayment?: boolean; deviceId?: string;
  } | null;

  const wa = body?.customerWa?.trim();
  if (!wa || !body?.items?.length) {
    return NextResponse.json({ error: "customerWa dan items wajib diisi" }, { status: 400 });
  }

  // Cari atau buat customer berdasarkan nomor WA.
  const normWa = wa.replace(/^\+/, "").replace(/[^0-9]/g, "");
  let customer = db.prepare(`SELECT * FROM customers WHERE wa LIKE ? LIMIT 1`).get(`%${normWa}%`) as
    | Record<string, unknown> | undefined;
  if (!customer) {
    const cid = `cus_${Math.random().toString(36).slice(2, 10)}`;
    const now = nowIso(0, new Date().getHours(), new Date().getMinutes());
    db.prepare(
      `INSERT INTO customers (id, name, phone, wa, source, stage, created_at, device_id, broadcast_consent)
       VALUES (?, ?, ?, ?, 'agent', 'prospek', ?, '', 0)`
    ).run(cid, body.customerName?.trim() || "Pelanggan", normWa, normWa, now);
    customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(cid) as Record<string, unknown>;
  }

  // Validasi & hitung item.
  const items: { productId: string; productName: string; price: number; qty: number }[] = [];
  let subtotal = 0;
  for (const it of body.items) {
    const p = db.prepare(`SELECT id, name, price, stock FROM products WHERE sku = ? AND active = 1`).get(String(it.sku).trim().toUpperCase()) as
      | Record<string, unknown> | undefined;
    if (!p) return NextResponse.json({ error: `Produk tidak ditemukan: ${it.sku}` }, { status: 404 });
    const qty = Math.max(1, it.qty);
    const price = Number(p.price);
    items.push({ productId: String(p.id), productName: String(p.name), price, qty });
    subtotal += price * qty;
  }
  const shipping = subtotal > 150000 ? 0 : 12000;
  const total = Math.max(0, subtotal + shipping);

  const id = `ord_${Math.random().toString(36).slice(2, 10)}`;
  const code = nextInvoiceCode(db);
  const createdAt = nowIso(0, new Date().getHours(), new Date().getMinutes());
  const deviceId = body.deviceId ?? String(customer.device_id ?? "");

  db.prepare(
    `INSERT INTO orders (id, code, customer_id, items, subtotal, shipping, discount, total, status, payment_method, payment_url, source, assigned_agent_id, created_at, paid_at, expired_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'pending_payment', ?, ?, 'agent', NULL, ?, NULL, NULL, ?)`
  ).run(id, code, String(customer.id), JSON.stringify(items), subtotal, shipping, total, body.paymentMethod ?? "transfer", `https://pay.ikaral.id/${id}`, createdAt, deviceId);

  const orderRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(id) as Record<string, unknown>;

  // Auto-payment opsional.
  let payment = null;
  if (body.autoPayment && (body.paymentMethod || "qris") !== "cod") {
    try {
      const { createPaymentForOrder } = await import("@/lib/payment");
      payment = await createPaymentForOrder(id, "qris");
    } catch {
      payment = null;
    }
  }

  return NextResponse.json({ order: orderRow, code, total, payment });
}
