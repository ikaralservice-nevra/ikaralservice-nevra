import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import { autoTagCustomer } from "@/lib/baileys-sockets";
import { monitorEvent } from "@/lib/monitor";
import { decryptSecret } from "@/lib/wa";
import { verifyHmacSha256, verifySecretToken } from "@/lib/webhook-sign";

export const dynamic = "force-dynamic";

// Accepts payment notifications from Midtrans/Xendit/etc.
// Payload shape (generic): { order_code, status, amount }
export async function POST(req: NextRequest) {
  initDb();
  const db = getDb();

  // 02 Sep 2026 (audit keamanan): webhook pembayaran WAJIB diverifikasi
  // signature-nya. Gagal-keras (fail-closed) bila secret belum diatur.
  const rawBody = await req.text().catch(() => "");
  const secRow = db
    .prepare(`SELECT payment_webhook_secret_enc FROM settings LIMIT 1`)
    .get() as { payment_webhook_secret_enc?: string } | undefined;
  const secret = decryptSecret(String(secRow?.payment_webhook_secret_enc ?? ""));
  if (!secret) {
    return NextResponse.json(
      { error: "Webhook secret belum dikonfigurasi. Set di Pengaturan." },
      { status: 503 }
    );
  }
  const sig = req.headers.get("x-webhook-signature") ?? req.headers.get("x-ikaral-signature");
  const cbToken = req.headers.get("x-callback-token"); // gaya Xendit
  const okSig = verifyHmacSha256(secret, rawBody, sig) || verifySecretToken(secret, cbToken);
  if (!okSig) {
    return NextResponse.json({ error: "Signature webhook tidak valid" }, { status: 401 });
  }

  const body = (() => {
    try {
      return JSON.parse(rawBody) as {
        order_code?: string;
        order_id?: string;
        external_id?: string;
        status?: string;
        transaction_status?: string;
        amount?: number | string;
        gross_amount?: number | string;
        transaction_amount?: number | string;
      } | null;
    } catch {
      return null;
    }
  })();

  // Terima nama field umum Midtrans/Xendit tanpa mengubah kontrak lama.
  const code = String(body?.order_code ?? body?.order_id ?? body?.external_id ?? "").trim();
  if (!code) {
    return NextResponse.json({ error: "order_code wajib diisi" }, { status: 400 });
  }

  const order = db.prepare(`SELECT * FROM orders WHERE code = ?`).get(code) as
    | Record<string, unknown>
    | undefined;
  if (!order) {
    return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });
  }

  const status = String(body?.status ?? body?.transaction_status ?? "").toLowerCase();
  const paid = status === "paid" || status === "settlement" || status === "capture" || status === "success";
  const cancelled = status === "cancel" || status === "expire" || status === "failure";

  if (paid) {
    // Jangan pernah menandai lunas tanpa nominal yang cocok dengan order.
    const incomingAmount = Number(body?.amount ?? body?.gross_amount ?? body?.transaction_amount);
    const expectedAmount = Number(order.total ?? 0);
    if (!Number.isFinite(incomingAmount) || incomingAmount !== expectedAmount) {
      return NextResponse.json({ error: "Nominal pembayaran tidak cocok" }, { status: 400 });
    }
    const paidAt =
      String(order.status) === "paid"
        ? (order.paid_at as string | null)
        : nowIso(0, new Date().getHours(), new Date().getMinutes());
    const wasPaid = String(order.status) === "paid";
    db.prepare(`UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ?`).run(paidAt, String(order.id));
    // F3: tandai payment record lunas (order_id dari kode order).
    try {
      const orderRow = db.prepare(`SELECT id FROM orders WHERE code = ?`).get(code) as
        | { id: string }
        | undefined;
      if (orderRow) {
        db.prepare(`UPDATE payments SET status = 'paid', paid_at = ? WHERE order_id = ? AND status = 'pending'`).run(
          new Date().toISOString(),
          orderRow.id
        );
      }
    } catch {
      /* ignore */
    }
    if (!wasPaid) {
      // Bot Telegram: transaksi deal (uang masuk).
      try {
        const cust = db.prepare(`SELECT name FROM customers WHERE id = ?`).get(String(order.customer_id)) as
          | { name?: string }
          | undefined;
        monitorEvent(
          "order_paid",
          `💵 DEAL ${code}`,
          `Total Rp${Number(order.total).toLocaleString("id-ID")} · ${String(cust?.name ?? "")}`,
          { code, total: Number(order.total), customer: String(cust?.name ?? ""), deviceId: String(order.device_id ?? "") }
        );
      } catch { /* ignore */ }
      // Deduct stock and update customer totals.
      try {
        const items = JSON.parse(String(order.items)) as { productId: string; qty: number }[];
        for (const it of items) {
          db.prepare(`UPDATE products SET stock = MAX(0, stock - ?), sold = sold + ? WHERE id = ?`).run(
            it.qty,
            it.qty,
            it.productId
          );
        }
      } catch {
        /* ignore */
      }
      db.prepare(`UPDATE customers SET total_spent = total_spent + ?, order_count = order_count + 1 WHERE id = ?`).run(
        Number(order.total),
        String(order.customer_id)
      );
      // 31 Agu 2026: CRM — stage naik otomatis (1 order → pelanggan, 2+ → loyal).
      db.prepare(
        `UPDATE customers SET stage = CASE WHEN order_count >= 2 THEN 'loyal' ELSE 'pelanggan' END, updated_at = ? WHERE id = ?`
      ).run(new Date().toISOString(), String(order.customer_id));
      autoTagCustomer(db, String(order.customer_id));
    }
    return NextResponse.json({ ok: true });
  }

  if (cancelled) {
    db.prepare(`UPDATE orders SET status = 'cancelled' WHERE id = ?`).run(String(order.id));
    return NextResponse.json({ ok: true });
  }

  // Pending → mark as waiting for payment.
  db.prepare(`UPDATE orders SET status = 'pending_payment' WHERE id = ?`).run(String(order.id));
  return NextResponse.json({ ok: true });
}