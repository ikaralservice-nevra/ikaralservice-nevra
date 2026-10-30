import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import { mapOrder } from "@/lib/mappers";
import { autoCancelStaleOrders } from "@/lib/order-maintenance";
import type { OrderItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  // 30 Okt 2026 (perintah Kapten): order >2 hari tanpa penjemputan OJOL
  // otomatis dipindah ke laman "Orderan Batal" (status cancelled).
  autoCancelStaleOrders(db);
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const status = searchParams.get("status")?.trim() ?? "";
  const from = searchParams.get("from")?.trim() ?? "";
  const to = searchParams.get("to")?.trim() ?? "";

  let sql = `
    SELECT o.*, c.name AS customer_name, c.phone AS phone
    FROM orders o JOIN customers c ON c.id = o.customer_id
    WHERE 1=1
  `;
  const params: (string | number)[] = [];

  if (q) {
    sql += ` AND (o.code LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (status) {
    sql += ` AND o.status = ?`;
    params.push(status);
  }
  // 11 Okt 2026 — KUPON ORDER (perintah Kapten): pemisahan laman Order (aktif)
  // vs Penjualan (transaksi/omset). scope=active|transacted.
  const scope = searchParams.get("scope")?.trim() ?? "";
  if (scope === "active") {
    // 30 Okt 2026 (perintah Kapten): order batal/refund/kedaluwarsa TIDAK tampil
    // di laman Order — pindah ke laman khusus /orders/batal.
    sql += ` AND o.status NOT IN ('paid','shipped','completed','cancelled','refunded','expired')`;
  } else if (scope === "transacted") {
    sql += ` AND o.status IN ('paid','shipped','completed')`;
  }
  if (from) {
    sql += ` AND o.created_at >= ?`;
    params.push(new Date(from).toISOString());
  }
  if (to) {
    sql += ` AND o.created_at <= ?`;
    params.push(new Date(`${to}T23:59:59`).toISOString());
  }
  sql += ` ORDER BY o.created_at DESC`;

  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return NextResponse.json({ orders: rows.map(mapOrder) });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as {
    customerId?: string;
    items?: { productId: string; qty: number }[];
    shipping?: number;
    discount?: number;
    paymentMethod?: string;
    source?: string;
  } | null;

  const customerId = body?.customerId?.trim();
  if (!customerId || !body?.items?.length) {
    return NextResponse.json({ error: "customerId dan items wajib diisi" }, { status: 400 });
  }

  const customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(customerId) as
    | Record<string, unknown>
    | undefined;
  if (!customer) {
    return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
  }

  const items: OrderItem[] = [];
  let subtotal = 0;
  for (const it of body.items) {
    const p = db.prepare(`SELECT * FROM products WHERE id = ?`).get(it.productId) as
      | Record<string, unknown>
      | undefined;
    if (!p) return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });
    const qty = Math.max(1, it.qty);
    const price = Number(p.price);
    items.push({ productId: String(p.id), productName: String(p.name), price, qty });
    subtotal += price * qty;
  }
  const shipping = body.shipping ?? (subtotal > 150000 ? 0 : 12000);
  const discount = body.discount ?? 0;
  const total = Math.max(0, subtotal + shipping - discount);

  const id = `ord_${Math.random().toString(36).slice(2, 10)}`;
  const code = nextInvoiceCode(db);
  const createdAt = nowIso(0, new Date().getHours(), new Date().getMinutes());

  db.prepare(
    `INSERT INTO orders (id, code, customer_id, items, subtotal, shipping, discount, total, status, payment_method, payment_url, source, assigned_agent_id, created_at, paid_at, expired_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?, ?, NULL, ?, NULL, NULL, ?)`
  ).run(
    id,
    code,
    customerId,
    JSON.stringify(items),
    subtotal,
    shipping,
    discount,
    total,
    body.paymentMethod ?? "transfer",
    `https://pay.ikaral.id/${id}`,
    body.source ?? "chat",
    createdAt,
    String(customer.device_id ?? "")
  );

  const row = db
    .prepare(
      `SELECT o.*, c.name AS customer_name, c.phone AS phone
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
    )
    .get(id) as Record<string, unknown>;

  return NextResponse.json({ order: mapOrder(row) });
}

function nextInvoiceCode(db: ReturnType<typeof getDb>): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const prefix = `INV-${year}${month}`;
  const row = db
    .prepare(`SELECT code FROM orders WHERE code LIKE ? ORDER BY code DESC LIMIT 1`)
    .get(`${prefix}-%`) as { code: string } | undefined;
  let seq = 1;
  if (row) {
    const m = row.code.match(/-(\d+)$/);
    if (m) seq = Number(m[1]) + 1;
  }
  return `${prefix}-${String(seq).padStart(5, "0")}`;
}
