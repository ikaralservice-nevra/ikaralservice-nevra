import { getDb } from "./db";
import { encryptSecret, decryptSecret } from "./crypto";

/**
 * ── F3 COMMERCE (23 Agu 2026, perintah Kapten) ──
 * Pembayaran order dari chat:
 *  - Provider otomatis: Midtrans / Xendit (server key di settings.payment_gateway_key_enc)
 *    → buat payment link (redirect_url) & kirim ke WA pelanggan.
 *  - Mode manual: QRIS statis toko (settings.payment_qris_text = teks instruksi / URL gambar)
 *    → dikirim sebagai instruksi pembayaran. Konfirmasi via webhook atau CS.
 *  - COD ojol: metode default (tanpa payment record wajib).
 * Semua angka/aturan hanya boleh diubah atas perintah eksplisit Kapten.
 */

export type PaymentMethod = "cod" | "qris" | "transfer";

export interface PaymentRecord {
  id: string;
  orderId: string;
  method: PaymentMethod;
  provider: string;
  amount: number;
  qrUrl: string;
  paymentUrl: string;
  status: "pending" | "paid" | "expired" | "cancelled";
  createdAt: string;
  paidAt: string | null;
}

function rowToPayment(r: Record<string, unknown>): PaymentRecord {
  return {
    id: String(r.id),
    orderId: String(r.order_id),
    method: String(r.method) as PaymentMethod,
    provider: String(r.provider),
    amount: Number(r.amount ?? 0),
    qrUrl: String(r.qr_url ?? ""),
    paymentUrl: String(r.payment_url ?? ""),
    status: String(r.status) as PaymentRecord["status"],
    createdAt: String(r.created_at),
    paidAt: r.paid_at ? String(r.paid_at) : null,
  };
}

export function getPaymentsByOrder(orderId: string): PaymentRecord[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC`)
    .all(orderId) as Record<string, unknown>[];
  return rows.map(rowToPayment);
}

/** Cek apakah ada payment pending untuk order (hindari duplikat link). */
export function hasPendingPayment(orderId: string): boolean {
  const db = getDb();
  const row = db
    .prepare(`SELECT COUNT(*) AS c FROM payments WHERE order_id = ? AND status = 'pending'`)
    .get(orderId) as { c: number };
  return row.c > 0;
}

/** Update status payment + sinkron ke order (paid → order paid + stok/total_spent). */
export function updatePaymentStatus(paymentId: string, status: PaymentRecord["status"]) {
  const db = getDb();
  const pay = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(paymentId) as
    | Record<string, unknown>
    | undefined;
  if (!pay) return;
  const now = new Date().toISOString();
  db.prepare(`UPDATE payments SET status = ?, paid_at = COALESCE(paid_at, ?) WHERE id = ?`).run(
    status,
    status === "paid" ? now : null,
    paymentId
  );
  // Kalau lunas → tandai order paid (stock & total_spent dipotong di sini).
  if (status === "paid") {
    const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(String(pay.order_id)) as
      | Record<string, unknown>
      | undefined;
    if (order && String(order.status) !== "paid") {
      const items = (() => {
        try {
          return JSON.parse(String(order.items)) as { productId: string; qty: number }[];
        } catch {
          return [];
        }
      })();
      for (const it of items) {
        db.prepare(`UPDATE products SET stock = MAX(0, stock - ?), sold = sold + ? WHERE id = ?`).run(
          it.qty,
          it.qty,
          it.productId
        );
      }
      db.prepare(`UPDATE customers SET total_spent = total_spent + ?, order_count = order_count + 1 WHERE id = ?`).run(
        Number(order.total),
        String(order.customer_id)
      );
      // 31 Agu 2026: CRM — stage naik otomatis (1 order → pelanggan, 2+ → loyal).
      db.prepare(
        `UPDATE customers SET stage = CASE WHEN order_count >= 2 THEN 'loyal' ELSE 'pelanggan' END, updated_at = ? WHERE id = ?`
      ).run(now, String(order.customer_id));
      db.prepare(`UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ?`).run(now, String(order.id));
      // Tag otomatis (F2).
      try {
        const { autoTagCustomer } = require("./baileys-sockets") as typeof import("./baileys-sockets");
        autoTagCustomer(db, String(order.customer_id));
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Buat payment baru untuk order.
 * - provider gateway aktif (midtrans/xendit + key) → payment link via API provider.
 * - selain itu → mode manual QRIS (settings.payment_qris_text) atau transfer.
 * Return record yang tersimpan.
 */
export async function createPaymentForOrder(
  orderId: string,
  method: PaymentMethod = "qris"
): Promise<PaymentRecord> {
  const db = getDb();
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
    | Record<string, unknown>
    | undefined;
  if (!order) throw new Error("Order tidak ditemukan");

  const settings = db.prepare(
    `SELECT payment_gateway, payment_qris_text, payment_gateway_key_enc FROM settings LIMIT 1`
  ).get() as
    | { payment_gateway: string; payment_qris_text: string; payment_gateway_key_enc: string }
    | undefined;

  const gateway = String(settings?.payment_gateway ?? "").toLowerCase();
  const gatewayKey = decryptSecret(String(settings?.payment_gateway_key_enc ?? ""));
  const qrisText = String(settings?.payment_qris_text ?? "").trim();
  const amount = Number(order.total ?? 0);
  const code = String(order.code ?? "");
  const customerName = String(order.customer_id ?? "");

  let provider = "manual";
  let qrUrl = "";
  let paymentUrl = "";

  // ── Provider otomatis (Midtrans / Xendit) — butuh server key di Pengaturan ──
  if (gatewayKey && (gateway.includes("midtrans") || gateway.includes("xendit"))) {
    try {
      if (gateway.includes("midtrans")) {
        const auth = Buffer.from(`${gatewayKey}:`).toString("base64");
        const res = await fetch("https://app.midtrans.com/snap/v1/transactions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Basic ${auth}`,
            "X-Override-Notification": "https://transaksi.ikaral.id/api/wa/payment-webhook",
          },
          body: JSON.stringify({
            transaction_details: { order_id: code, gross_amount: amount },
            credit_card: { secure: true },
            enabled_payments: ["qris", "bank_transfer", "echannel", "gopay", "shopeepay"],
            customer_details: { first_name: customerName },
          }),
        });
        const json = (await res.json().catch(() => null)) as { redirect_url?: string } | null;
        if (res.ok && json?.redirect_url) {
          paymentUrl = json.redirect_url;
          provider = "midtrans";
        }
      } else {
        // Xendit
        const res = await fetch("https://api.xendit.co/v2/invoices", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Basic ${Buffer.from(`${gatewayKey}:`).toString("base64")}`,
          },
          body: JSON.stringify({
            external_id: code,
            amount,
            description: `Order ${code}`,
            currency: "IDR",
            payment_methods: ["QR_CODE", "BANK_TRANSFER", "EWALLET"],
            success_redirect_url: `https://transaksi.ikaral.id/orders?code=${code}`,
          }),
        });
        const json = (await res.json().catch(() => null)) as { invoice_url?: string } | null;
        if (res.ok && json?.invoice_url) {
          paymentUrl = json.invoice_url;
          provider = "xendit";
        }
      }
    } catch {
      /* fallback ke manual */
    }
  }

  // ── Mode manual QRIS statis toko (tanpa gateway) ──
  if (!paymentUrl && method === "qris") {
    qrUrl = qrisText; // teks instruksi / URL gambar QRIS toko
    provider = "manual";
  }

  const id = `pay_${Math.random().toString(36).slice(2, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO payments (id, order_id, method, provider, amount, qr_url, payment_url, status, created_at, paid_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL)`
  ).run(id, orderId, method, provider, amount, qrUrl, paymentUrl, now);

  const row = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(id) as Record<string, unknown>;
  return rowToPayment(row);
}

/** Simpan QRIS statis toko (dienkripsi tidak perlu — teks publik; key gateway dienkripsi). */
export function savePaymentConfig(qrisText: string, gatewayKey: string | null) {
  const db = getDb();
  if (gatewayKey !== null && gatewayKey !== undefined) {
    db.prepare(`UPDATE settings SET payment_qris_text = ?, payment_gateway_key_enc = ? WHERE id = (SELECT id FROM settings LIMIT 1)`).run(
      qrisText,
      gatewayKey ? encryptSecret(gatewayKey) : ""
    );
  } else {
    db.prepare(`UPDATE settings SET payment_qris_text = ? WHERE id = (SELECT id FROM settings LIMIT 1)`).run(qrisText);
  }
}

/**
 * Buat payment QRIS MANUAL (mode tanpa gateway) secara sinkron — dipakai di
 * alur auto-order AI. Return null kalau toko belum set QRIS statis / sudah ada
 * payment pending.
 */
export function createManualQrisPayment(orderId: string, amount: number): PaymentRecord | null {
  const db = getDb();
  const settings = db.prepare(`SELECT payment_qris_text FROM settings LIMIT 1`).get() as
    | { payment_qris_text: string }
    | undefined;
  const qrisText = String(settings?.payment_qris_text ?? "").trim();
  if (!qrisText) return null;
  if (hasPendingPayment(orderId)) return null;
  const id = `pay_${Math.random().toString(36).slice(2, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO payments (id, order_id, method, provider, amount, qr_url, payment_url, status, created_at, paid_at)
     VALUES (?, ?, 'qris', 'manual', ?, ?, '', 'pending', ?, NULL)`
  ).run(id, orderId, amount, qrisText, now);
  const row = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(id) as Record<string, unknown>;
  return rowToPayment(row);
}
