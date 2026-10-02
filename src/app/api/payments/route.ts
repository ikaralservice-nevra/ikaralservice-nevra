import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { getPaymentsByOrder, createPaymentForOrder } from "@/lib/payment";
import { sendTextMessage, normalizeWaNumber } from "@/lib/baileys-sockets";

export const dynamic = "force-dynamic";

/**
 * F3 (23 Agu 2026): pembayaran order — list & buat payment (kirim ke WA).
 * POST /api/payments { orderId, method?: "qris" | "transfer" }
 * GET  /api/payments?orderId=xxx
 */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const orderId = new URL(req.url).searchParams.get("orderId")?.trim() ?? "";
  if (!orderId) {
    return NextResponse.json({ error: "orderId wajib diisi" }, { status: 400 });
  }
  return NextResponse.json({ payments: getPaymentsByOrder(orderId) });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as {
    orderId?: string;
    method?: "qris" | "transfer";
  } | null;

  const orderId = body?.orderId?.trim() ?? "";
  if (!orderId) {
    return NextResponse.json({ error: "orderId wajib diisi" }, { status: 400 });
  }

  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
    | Record<string, unknown>
    | undefined;
  if (!order) {
    return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });
  }

  const payment = await createPaymentForOrder(orderId, body?.method ?? "qris");

  // ── Kirim info pembayaran ke WA pelanggan (best effort) ──
  let sent = false;
  let msg = "";
  try {
    const customer = db.prepare(`SELECT wa FROM customers WHERE id = ?`).get(String(order.customer_id)) as
      | { wa?: string }
      | undefined;
    const waRaw = String(customer?.wa ?? "");
    let jid = "";
    if (waRaw.includes("@")) jid = waRaw;
    else {
      const norm = normalizeWaNumber(waRaw);
      if (norm) jid = `${norm}@s.whatsapp.net`;
    }
    const device = db
      .prepare(`SELECT device_id FROM conversations WHERE customer_id = ? AND device_id != '' LIMIT 1`)
      .get(String(order.customer_id)) as { device_id?: string } | undefined;
    const deviceId = String(device?.device_id ?? "");

    const amount = Number(order.total ?? 0).toLocaleString("id-ID");
    if (jid && deviceId) {
      msg = payment.paymentUrl
        ? `💳 *Pembayaran ${String(order.code)}*\nTotal: Rp${amount}\nSilakan selesaikan pembayaran lewat link berikut:\n${payment.paymentUrl}\n\nKonfirmasi otomatis setelah pembayaran masuk 🙏`
        : payment.qrUrl
          ? `💳 *Pembayaran QRIS ${String(order.code)}*\nTotal: Rp${amount}\n${payment.qrUrl}\n\nKalau sudah bayar, balas "sudah bayar" ya kak 🙏`
          : "";
      if (msg) sent = await sendTextMessage(deviceId, jid, msg);
      if (sent) {
        db.prepare(
          `INSERT INTO messages (id, conversation_id, direction, body, sender, kind, created_at, agent_id, device_id)
           VALUES (?, ?, 'out', ?, 'Sistem Pembayaran', 'payment', ?, NULL, ?)`
        ).run(
          `msg_${Math.random().toString(36).slice(2, 10)}`,
          String(device?.device_id ?? ""),
          msg,
          new Date().toISOString(),
          deviceId
        );
      }
    }
  } catch {
    /* kirim WA opsional */
  }

  return NextResponse.json({ payment, sent, message: msg });
}
