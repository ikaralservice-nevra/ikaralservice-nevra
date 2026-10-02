import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/wa";
import { verifyMetaSignature } from "@/lib/webhook-sign";

export const dynamic = "force-dynamic";

// GET: Meta webhook verification.
export async function GET(req: NextRequest) {
  const db = getDb();
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token && challenge) {
    const device = db
      .prepare(`SELECT id, verify_token FROM devices WHERE verify_token = ? LIMIT 1`)
      .get(token) as { id: string; verify_token: string } | undefined;
    if (device) {
      db.prepare(`UPDATE devices SET webhook_verified = 1 WHERE id = ?`).run(device.id);
      return new NextResponse(challenge, { status: 200 });
    }
  }
  return new NextResponse("verification failed", { status: 403 });
}

// POST: inbound webhook events from Meta.
export async function POST(req: NextRequest) {
  initDb();
  const db = getDb();

  // 02 Sep 2026 (audit keamanan): verifikasi X-Hub-Signature-256 (HMAC-SHA256
  // body dengan Meta App Secret). Gagal-keras bila App Secret belum diatur.
  const rawBody = await req.text().catch(() => "");
  const secRow = db
    .prepare(`SELECT meta_app_secret_enc FROM settings LIMIT 1`)
    .get() as { meta_app_secret_enc?: string } | undefined;
  const secret = decryptSecret(String(secRow?.meta_app_secret_enc ?? ""));
  if (!secret) {
    return NextResponse.json(
      { error: "Meta App Secret belum dikonfigurasi di Pengaturan." },
      { status: 503 }
    );
  }
  const sig = req.headers.get("x-hub-signature-256");
  if (!verifyMetaSignature(secret, rawBody, sig)) {
    return NextResponse.json({ error: "Signature Meta tidak valid" }, { status: 401 });
  }

  const payload = (() => {
    try {
      return JSON.parse(rawBody) as
        | { entry?: { changes?: { value?: { messages?: unknown[]; metadata?: unknown } }[] }[] }
        | null;
    } catch {
      return null;
    }
  })();

  try {
    const changes = payload?.entry?.[0]?.changes ?? [];
    for (const change of changes) {
      const value = change.value;
      const messages = value?.messages;
      if (!messages) continue;
      const phoneNumberId = String((value?.metadata as Record<string, unknown>)?.phone_number_id ?? "");
      const device = db
        .prepare(`SELECT * FROM devices WHERE phone_number_id = ? LIMIT 1`)
        .get(phoneNumberId) as Record<string, unknown> | undefined;
      if (!device) continue;

      for (const raw of messages) {
        const m = raw as Record<string, unknown>;
        const from = String(m.from ?? "");
        const textObj = m.text as Record<string, unknown> | undefined;
        const body = String(textObj?.body ?? "(pesan)");
        const now = new Date().toISOString();
        const wa = from;
        const phone = from.startsWith("62") ? `0${from.slice(2)}` : from;
        const broadcastOptOut = /^(stop|berhenti|unsubscribe|berhenti\s*promo|hapus\s*saya)$/i.test(body.trim());

        let customer = db.prepare(`SELECT * FROM customers WHERE wa = ?`).get(wa) as
          | Record<string, unknown>
          | undefined;
        if (!customer) {
          const cid = `cus_${Math.random().toString(36).slice(2, 10)}`;
          db.prepare(
            `INSERT INTO customers (id, name, phone, wa, email, tag, source, total_spent, order_count, last_activity, created_at, device_id, stage)
             VALUES (?, ?, ?, ?, NULL, NULL, 'chat', 0, 0, ?, ?, ?, 'baru')`
          ).run(cid, body.slice(0, 20) || phone, phone, wa, now, now, String(device.id));
          customer = db.prepare(`SELECT * FROM customers WHERE wa = ?`).get(wa) as Record<string, unknown>;
        } else if (!String(customer.device_id ?? "")) {
          db.prepare(`UPDATE customers SET device_id = ? WHERE id = ?`).run(String(device.id), String(customer.id));
          customer.device_id = device.id;
        }
        if (broadcastOptOut) {
          db.prepare(
            `UPDATE customers SET broadcast_consent = 'opted_out', broadcast_consent_at = ?, broadcast_consent_source = 'customer message', updated_at = ? WHERE id = ?`
          ).run(now, now, String(customer.id));
        }
        let convo = db.prepare(`SELECT * FROM conversations WHERE customer_id = ? AND device_id = ?`).get(String(customer.id), String(device.id)) as
          | Record<string, unknown>
          | undefined;
        if (!convo) {
          const cvid = `con_${Math.random().toString(36).slice(2, 10)}`;
          db.prepare(
            `INSERT INTO conversations (id, customer_id, device_id, last_message, last_message_at, unread, status, assigned_agent_id, tags)
             VALUES (?, ?, ?, ?, ?, 1, 'unread', NULL, '[]')`
          ).run(cvid, String(customer.id), String(device.id), body, now);
          convo = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(cvid) as Record<string, unknown>;
        } else {
          db.prepare(
            `UPDATE conversations SET last_message = ?, last_message_at = ?, unread = unread + 1, status = 'unread' WHERE id = ?`
          ).run(body, now, String(convo.id));
        }
        db.prepare(
          `INSERT INTO messages (id, conversation_id, direction, body, sender, kind, created_at, agent_id, device_id)
           VALUES (?, ?, 'in', ?, ?, 'text', ?, NULL, ?)`
        ).run(`msg_${Math.random().toString(36).slice(2, 10)}`, String(convo.id), body, String(customer.name), now, String(device.id));
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}