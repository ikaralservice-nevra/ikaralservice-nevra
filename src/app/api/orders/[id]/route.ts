import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import { mapOrder } from "@/lib/mappers";
import { autoTagCustomer } from "@/lib/baileys-sockets";
import { monitorEvent } from "@/lib/monitor";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json()) as { status?: string };

  const existing = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });
  }

  const status = body.status ?? String(existing.status);
  const VALID = ["created", "pending_payment", "paid", "shipped", "completed", "cancelled", "refunded", "expired"];
  if (!VALID.includes(status)) {
    return NextResponse.json({ error: "Status tidak valid" }, { status: 400 });
  }

  const paidAt =
    status === "paid" && !existing.paid_at
      ? nowIso(0, new Date().getHours(), new Date().getMinutes())
      : (existing.paid_at as string | null);

  // Deduct stock the first time an order becomes "paid".
  const wasPaid = String(existing.status) === "paid";
  if (status === "paid" && !wasPaid) {
    try {
      const items = JSON.parse(String(existing.items)) as { productId: string; qty: number }[];
      for (const it of items) {
        db.prepare(
          `UPDATE products SET stock = MAX(0, stock - ?), sold = sold + ? WHERE id = ?`
        ).run(it.qty, it.qty, it.productId);
      }
    } catch {
      /* ignore malformed items */
    }
    // Update customer totals.
    db.prepare(
      `UPDATE customers SET total_spent = total_spent + ?, order_count = order_count + 1 WHERE id = ?`
    ).run(Number(existing.total), String(existing.customer_id));
    // F2: tag otomatis (Wholesale/VIP/Retail) dari riwayat belanja.
    autoTagCustomer(db, String(existing.customer_id));
  }

  db.prepare(`UPDATE orders SET status = ?, paid_at = ? WHERE id = ?`).run(status, paidAt, id);

  // Bot Telegram: transaksi deal (uang masuk) — saat admin tandai paid.
  if (status === "paid" && !wasPaid) {
    try {
      const cust = db.prepare(`SELECT name FROM customers WHERE id = ?`).get(String(existing.customer_id)) as
        | { name?: string }
        | undefined;
      monitorEvent(
        "order_paid",
        `💵 DEAL ${String(existing.code)}`,
        `Total Rp${Number(existing.total).toLocaleString("id-ID")} · ${String(cust?.name ?? "")}`,
        { code: String(existing.code), total: Number(existing.total), customer: String(cust?.name ?? "") }
      );
    } catch { /* ignore */ }
  }

  // Send WA notification on payment received (best effort).
  if (status === "paid" && !wasPaid) {
    void notifyOrderPaid(db, id);
  }

  const row = db
    .prepare(
      `SELECT o.*, c.name AS customer_name, c.phone AS phone
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
    )
    .get(id) as Record<string, unknown>;

  return NextResponse.json({ order: mapOrder(row) });
}

async function notifyOrderPaid(db: ReturnType<typeof getDb>, orderId: string) {
  try {
    const order = db
      .prepare(
        `SELECT o.*, c.name AS customer_name, c.wa AS wa FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
      )
      .get(orderId) as Record<string, unknown> | undefined;
    if (!order) return;
    const wa = String(order.wa).split("@")[0];
    const body = `Halo ${String(order.customer_name).split(" ")[0]}! Pembayaran untuk ${String(order.code)} sudah kami terima. Pesanan akan segera diproses. 🙏`;
    await sendCloudMessage(wa, body);
  } catch {
    /* notification is best-effort */
  }
}

async function sendCloudMessage(to: string, text: string) {
  const token = process.env.WHATSAPP_CLOUD_TOKEN;
  if (!token) return;
  const db = getDb();
  const device = db
    .prepare(`SELECT phone_number_id FROM devices WHERE connection_type = 'cloud' AND token_enc != '' LIMIT 1`)
    .get() as { phone_number_id: string } | undefined;
  if (!device?.phone_number_id) return;
  await fetch(`https://graph.facebook.com/v19.0/${device.phone_number_id}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: text },
    }),
  });
}
