import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import { mapOrder } from "@/lib/mappers";
import { autoTagCustomer, sendOrderNota, startPickupSequence } from "@/lib/baileys-sockets";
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

  // 30 Okt 2026 (perintah Kapten): sinkronkan cod_state + waktu batal dengan
  // laman "Orderan Batal". Batal → cod_state 'batal' + cancelled_at tercatat;
  // pulihkan (dari batal ke aktif) → bersihkan cancelled_at + kembalikan alur COD.
  if (status === "cancelled") {
    db.prepare(
      `UPDATE orders SET cod_state = 'batal', cancelled_at = COALESCE(cancelled_at, ?) WHERE id = ?`
    ).run(new Date().toISOString(), id);
  } else if (
    (status === "created" || status === "pending_payment") &&
    String(existing.status) === "cancelled"
  ) {
    db.prepare(
      `UPDATE orders SET cancelled_at = NULL,
        cod_state = CASE WHEN cod_state = 'batal' THEN 'menunggu_pickup' ELSE cod_state END
       WHERE id = ?`
    ).run(id);
  }

  // Bot Telegram: transaksi deal (uang masuk) — saat admin tandai paid.
  // 12 Okt 2026 (perintah Kapten): log penjualan mencantumkan nama AI agent penjual.
  if (status === "paid" && !wasPaid) {
    try {
      const cust = db.prepare(`SELECT name FROM customers WHERE id = ?`).get(String(existing.customer_id)) as
        | { name?: string }
        | undefined;
      const soldBy = resolveAgentName(db, String(existing.assigned_agent_id ?? ""));
      monitorEvent(
        "order_paid",
        `💵 DEAL ${String(existing.code)}`,
        `Total Rp${Number(existing.total).toLocaleString("id-ID")} · ${String(cust?.name ?? "")}${soldBy ? ` · AI ${soldBy}` : ""}`,
        { code: String(existing.code), total: Number(existing.total), customer: String(cust?.name ?? ""), aiAgent: soldBy || null }
      );
      // Info log penjualan (audit-log): siapa/apa yang terjual & AI agent-nya.
      try {
        const itemNames = (() => {
          try {
            return (JSON.parse(String(existing.items)) as { productName?: string; qty?: number }[]).map(
              (it) => `${String(it.productName ?? "")} x${Number(it.qty ?? 1)}`
            );
          } catch {
            return [];
          }
        })();
        db.prepare(`INSERT INTO audit_logs (id, actor, action, target, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .run(
            `log_${Math.random().toString(36).slice(2, 10)}`,
            String(__auth.userId),
            "order_sold",
            String(existing.code),
            JSON.stringify({
              total: Number(existing.total),
              customer: String(cust?.name ?? ""),
              aiAgent: soldBy || null,
              items: itemNames,
            }),
            req.headers.get("x-forwarded-for") ?? "127.0.0.1",
            new Date().toISOString()
          );
      } catch {
        /* audit log tidak boleh menggagalkan transaksi */
      }
    } catch { /* ignore */ }
  }

  // Send WA notification on payment received (best effort).
  if (status === "paid" && !wasPaid) {
    void notifyOrderPaid(db, id);
  }

  // 17 Okt 2026 (perintah Kapten): saat admin tandai DIBAYAR → sistem OTOMATIS
  // kirim STRUK PDF (status LUNAS) ke customer via line WA agent penjual, dan
  // cod_state → cod_lunas (transaksi COD lunas). Order lalu tampil di laman
  // Penjualan (omset) karena sudah berstatus paid.
  if (status === "paid" && !wasPaid) {
    try {
      db.prepare(
        `UPDATE orders SET cod_state = CASE WHEN cod_state = 'batal' THEN cod_state ELSE 'cod_lunas' END WHERE id = ?`
      ).run(id);
      const fresh = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(id) as Record<string, unknown>;
      const cust = db
        .prepare(`SELECT wa FROM customers WHERE id = ?`)
        .get(String(existing.customer_id)) as { wa?: string } | undefined;
      const waRaw = String(cust?.wa ?? "").trim();
      if (waRaw && fresh) {
        // Pastikan ada conversation untuk mencatat pesan keluar (FK messages.conversation_id).
        let conv = db
          .prepare(`SELECT id FROM conversations WHERE customer_id = ? ORDER BY created_at DESC LIMIT 1`)
          .get(String(existing.customer_id)) as { id?: string } | undefined;
        if (!conv?.id) {
          const convId = `convo_${Math.random().toString(36).slice(2, 12)}`;
          db.prepare(
            `INSERT INTO conversations (id, customer_id, last_message, last_message_at, unread, status, assigned_agent_id, tags, device_id, handoff, followup_stage)
             VALUES (?, ?, '', ?, 0, 'replied', ?, '[]', ?, 0, 0)`
          ).run(convId, String(existing.customer_id), new Date().toISOString(), String(existing.assigned_agent_id ?? ""), String(existing.device_id ?? ""));
          conv = { id: convId };
        }
        const jid = waRaw.includes("@") ? waRaw : `${waRaw}@s.whatsapp.net`;
        const soldBy = resolveAgentName(db, String(existing.assigned_agent_id ?? ""));
        const settings = db.prepare(`SELECT * FROM settings LIMIT 1`).get() as Record<string, unknown> | undefined;
        await sendOrderNota(
          db,
          String(existing.device_id ?? ""),
          jid,
          String(conv.id),
          soldBy,
          String(existing.assigned_agent_id ?? ""),
          fresh,
          settings
        );
      }
    } catch {
      /* struk PDF otomatis best-effort — tidak menggagalkan transaksi */
    }
    // 10 Nov 2026 (perintah Kapten): barang diambil & dibayar OJOL → jalankan
    // sequence pesan pasca-pickup (diambil → perjalanan → rating → terima kasih).
    try {
      await startPickupSequence(db, id);
    } catch {
      /* sequence best-effort — transaksi tetap sah */
    }
  }

  const row = db
    .prepare(
      `SELECT o.*, c.name AS customer_name, c.phone AS phone
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
    )
    .get(id) as Record<string, unknown>;

  return NextResponse.json({ order: mapOrder(row) });
}

/** Nama penjual untuk log penjualan: coba AI agent (aia_*) lalu human agent. */
function resolveAgentName(db: ReturnType<typeof getDb>, agentId: string): string {
  const id = String(agentId ?? "").trim();
  if (!id) return "";
  try {
    const ai = db.prepare(`SELECT name FROM ai_agents WHERE id = ?`).get(id) as { name?: string } | undefined;
    if (ai?.name) return String(ai.name);
  } catch { /* lanjut */ }
  try {
    const ag = db.prepare(`SELECT name FROM agents WHERE id = ?`).get(id) as { name?: string } | undefined;
    if (ag?.name) return String(ag.name);
  } catch { /* lewati */ }
  return "";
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
