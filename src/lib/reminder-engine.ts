import { getDb } from "./db";
import { sendTextMessage, normalizeWaNumber } from "./baileys-sockets";
import { ORDER_STALE_AGE_MS } from "./order-maintenance";
const { isEligiblePaymentFollowup, isEligibleThankYouFollowup } = require("./order-followup-policy.cjs") as {
  isEligiblePaymentFollowup: (order: Record<string, unknown>, nowMs?: number) => boolean;
  isEligibleThankYouFollowup: (order: Record<string, unknown>) => boolean;
};

/**
 * ── F4 REMINDER ENGINE (23 Agu 2026, perintah Kapten) ──
 * Pengingat otomatis supaya tidak ada order/transaksi yang "tertinggal":
 *  1. payment_followup — order created/pending_payment > 30 menit → AI ingatkan
 *     pembayaran (sekali per order).
 *  2. thank_you — order paid ≥ 2 hari → ucapan terima kasih + tawaran bantuan.
 * Kirim hanya jam kerja (09:00–21:00 WITA). Kalau WA offline → tunda 15 menit.
 * Dipanggil interval 5 menit dari instrumentation.ts.
 */

const PAYMENT_FOLLOWUP_AFTER_MS = 30 * 60 * 1000; // 30 menit
const THANK_YOU_AFTER_MS = 2 * 24 * 3600 * 1000; // 2 hari
const RETRY_DELAY_MS = 15 * 60 * 1000; // tunda 15 menit kalau gagal kirim

function rid(): string {
  return `rem_${Math.random().toString(36).slice(2, 10)}`;
}

/** Jam kerja reminder: 09:00–21:00 WITA. */
function isRestHour(): boolean {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Makassar",
      hour12: false,
      hour: "2-digit",
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    return h >= 21 || h < 9;
  } catch {
    return false;
  }
}

function jidFromWa(waRaw: string): string {
  if (!waRaw) return "";
  if (waRaw.includes("@")) return waRaw;
  const norm = normalizeWaNumber(waRaw);
  return norm ? `${norm}@s.whatsapp.net` : "";
}

function insertReminder(orderId: string, type: string, dueAt: string) {
  const db = getDb();
  const exists = db
    .prepare(`SELECT COUNT(*) AS c FROM reminders WHERE order_id = ? AND type = ?`)
    .get(orderId, type) as { c: number };
  if (exists.c > 0) return;
  db.prepare(
    `INSERT INTO reminders (id, order_id, type, due_at, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`
  ).run(rid(), orderId, type, dueAt, new Date().toISOString());
}

export async function runReminderLoop(): Promise<void> {
  try {
    const db = getDb();
    const now = new Date().toISOString();

    // 1) Auto-create: follow-up pembayaran utk order yang menganggur > 30 menit.
    const cutoffPay = new Date(Date.now() - PAYMENT_FOLLOWUP_AFTER_MS).toISOString();
    const cutoffStaleOrder = new Date(Date.now() - ORDER_STALE_AGE_MS).toISOString();
    const pendingOrders = db
      .prepare(
        `SELECT id, status, payment_method, created_at FROM orders
         WHERE status IN ('created', 'pending_payment') AND created_at <= ? AND created_at > ?`
      )
      .all(cutoffPay, cutoffStaleOrder) as { id: string; status: string; payment_method?: string; created_at: string }[];
    for (const o of pendingOrders) {
      if (!isEligiblePaymentFollowup(o)) continue;
      insertReminder(o.id, "payment_followup", now);
    }

    // 2) Auto-create: thank-you utk order paid ≥ 2 hari.
    const cutoffThanks = new Date(Date.now() - THANK_YOU_AFTER_MS).toISOString();
    const paidOrders = db
      .prepare(
        `SELECT id FROM orders WHERE status = 'paid' AND lower(COALESCE(payment_method,'')) != 'cod'
           AND paid_at IS NOT NULL AND paid_at <= ? AND pickup_at IS NULL`
      )
      .all(cutoffThanks) as { id: string }[];
    for (const o of paidOrders) {
      insertReminder(o.id, "thank_you", now);
    }

    // 3) Kirim reminder yang jatuh tempo (hanya jam kerja).
    if (isRestHour()) return;
    const due = db
      .prepare(
        `SELECT * FROM reminders WHERE status = 'pending' AND due_at <= ? ORDER BY due_at ASC LIMIT 20`
      )
      .all(now) as Record<string, unknown>[];

    for (const r of due) {
      try {
        const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(String(r.order_id)) as
          | Record<string, unknown>
          | undefined;
        if (!order) {
          db.prepare(`UPDATE reminders SET status = 'skipped' WHERE id = ?`).run(String(r.id));
          continue;
        }
        const type = String(r.type);
        const eligible = type === "payment_followup"
          ? isEligiblePaymentFollowup(order)
          : type === "thank_you"
            ? isEligibleThankYouFollowup(order)
            : false;
        if (!eligible) {
          db.prepare(`UPDATE reminders SET status = 'skipped' WHERE id = ?`).run(String(r.id));
          continue;
        }
        const customer = db
          .prepare(`SELECT * FROM customers WHERE id = ?`)
          .get(String(order.customer_id)) as Record<string, unknown> | undefined;
        if (!customer) {
          db.prepare(`UPDATE reminders SET status = 'skipped' WHERE id = ?`).run(String(r.id));
          continue;
        }
        const device = db
          .prepare(`SELECT device_id FROM conversations WHERE customer_id = ? AND device_id != '' LIMIT 1`)
          .get(String(customer.id)) as { device_id?: string } | undefined;
        const deviceId = String(device?.device_id ?? "");
        const jid = jidFromWa(String(customer.wa ?? ""));
        if (!deviceId || !jid) {
          // Tidak ada device/WA → tidak bisa kirim; tandai skipped biar tidak ngantri.
          db.prepare(`UPDATE reminders SET status = 'skipped' WHERE id = ?`).run(String(r.id));
          continue;
        }

        const name = String(customer.name ?? "Kak").split(" ")[0];
        const total = Number(order.total ?? 0).toLocaleString("id-ID");
        const code = String(order.code ?? "");
        let msg = "";
        if (type === "payment_followup") {
          msg = `Halo ${name}! 😊 Kak, pesanan *${code}* (total Rp${total}) masih menunggu pembayaran. Mau dibantu menyelesaikannya?`;
          const pay = db
            .prepare(`SELECT qr_url, payment_url FROM payments WHERE order_id = ? AND status = 'pending' LIMIT 1`)
            .get(String(order.id)) as { qr_url?: string; payment_url?: string } | undefined;
          if (pay?.payment_url) msg += `\n💳 Selesaikan di: ${pay.payment_url}`;
          else if (pay?.qr_url) msg += `\n💳 ${pay.qr_url}`;
        } else if (type === "thank_you") {
          msg = `Halo ${name}! 🙏 Terima kasih sudah berbelanja di iKARAL Professional Service. Semoga barangnya bermanfaat — kalau butuh bantuan, hubungi kami kapan saja ya 😊`;
        } else {
          continue;
        }

        const sent = await sendTextMessage(deviceId, jid, msg);
        if (sent) {
          // Catat ke riwayat percakapan (kalau ada konversi utk customer ini).
          const convo = db
            .prepare(`SELECT id FROM conversations WHERE customer_id = ? ORDER BY last_message_at DESC LIMIT 1`)
            .get(String(customer.id)) as { id?: string } | undefined;
          if (convo?.id) {
            db.prepare(
              `INSERT INTO messages (id, conversation_id, direction, body, sender, kind, created_at, agent_id, device_id)
               VALUES (?, ?, 'out', ?, 'iKARAL Reminder', 'system', ?, NULL, ?)`
            ).run(
              `msg_${Math.random().toString(36).slice(2, 10)}`,
              convo.id,
              msg,
              new Date().toISOString(),
              deviceId
            );
          }
          db.prepare(`UPDATE reminders SET status = 'sent', sent_at = ? WHERE id = ?`).run(
            new Date().toISOString(),
            String(r.id)
          );
          console.log(`[reminder] sent type=${type}`);
        } else {
          // WA offline → tunda.
          db.prepare(`UPDATE reminders SET due_at = ? WHERE id = ?`).run(
            new Date(Date.now() + RETRY_DELAY_MS).toISOString(),
            String(r.id)
          );
        }
      } catch {
        /* per-reminder aman */
      }
    }
  } catch {
    /* loop aman */
  }
}
