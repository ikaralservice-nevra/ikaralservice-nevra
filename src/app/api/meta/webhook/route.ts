import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { verifyMetaSignature } from "@/lib/webhook-sign";
import { generateAutoReply } from "@/lib/auto-reply";
import {
  sendMessengerText,
  sendInstagramCommentReply,
} from "@/lib/meta-api";
import { monitorEvent } from "@/lib/monitor";
import { MESSAGE_MEDIA_DIR } from "@/lib/runtime-paths";

export const dynamic = "force-dynamic";

// ── WEBHOOK META (Messenger + Instagram) ────────────────────────────────────
// Endpoint tunggal untuk subscription Messenger & Instagram:
//   GET  → verifikasi hub.challenge (hub.mode/hub.verify_token/hub.challenge)
//   POST → event masuk (pesan & komentar)
// Signature diverifikasi (X-Hub-Signature-256) dengan Meta App Secret.
//
// 2 Okt 2026 (B3): DM INSTAGRAM kini masuk ke DATABASE aplikasi (customer/
// conversation/message, format sama seperti ig-bridge) → mesin ig-autoreply
// v3 (AI iKiko) yang memproses & membalas dalam siklus ≤20 dtk. Balasan AI
// TIDAK dikirim dari route ini (hindari double-reply dengan autoreply).
// Messenger & komentar IG tetap jalur keyword auto-reply (social_auto_reply_enabled).
// ─────────────────────────────────────────────────────────────────────────────

function readSettings() {
  const db = getDb();
  return db
    .prepare(
      `SELECT meta_verify_token, meta_app_secret_enc, social_auto_reply_enabled, ig_business_account_id FROM settings LIMIT 1`
    )
    .get() as
    | {
        meta_verify_token?: string;
        meta_app_secret_enc?: string;
        social_auto_reply_enabled?: number;
        ig_business_account_id?: string;
      }
    | undefined;
}

/** Unduh lampiran (foto/video/file) dari URL CDN Meta — best effort, di luar transaksi DB. */
async function saveIgAttachment(msgId: string, attachment: Record<string, any>) {
  const a = attachment ?? {};
  const type = String(a?.type ?? "").toLowerCase();
  const url =
    a?.payload?.url || a?.image_data?.url || a?.video_data?.url || a?.file_data?.url || a?.url;
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = res.headers.get("content-type") || (type === "image" ? "image/jpeg" : "application/octet-stream");
    const isImg = mime.startsWith("image/");
    const ext = (mime.split("/")[1] || "bin").split(";")[0].replace(/[^a-z0-9]/gi, "").slice(0, 10) || "bin";
    fs.mkdirSync(MESSAGE_MEDIA_DIR, { recursive: true });
    const fn = `${msgId}.${ext}`;
    fs.writeFileSync(path.join(MESSAGE_MEDIA_DIR, fn), buf, { mode: 0o600 });
    return { kind: isImg ? "image" : "document", mediaPath: fn, mediaMime: mime, mediaSize: buf.length };
  } catch {
    return null;
  }
}

/** Catat DM IG dari webhook ke DB (format ig-bridge) supaya autoreply memprosesnya. */
async function ingestIgMessage(db: ReturnType<typeof getDb>, igBusinessId: string, m: Record<string, any>) {
  const senderId = String(m?.sender?.id ?? "");
  const msgObj = (m?.message ?? {}) as Record<string, any>;
  const mid = String(msgObj?.mid ?? "");
  if (!senderId || !mid) return false;
  // Echo balasan kita sendiri (sender = IGSID bisnis) → jangan dicatat.
  if (senderId === igBusinessId) return false;

  const text = String(msgObj?.text ?? "").trim();
  const attachments = Array.isArray(msgObj?.attachments) ? msgObj.attachments : [];
  const ts = m?.timestamp ? new Date(Number(m.timestamp)).toISOString() : new Date().toISOString();

  const custId = `igc_${senderId}`;
  const convId = `igconv_${senderId}`;
  const msgId = `igm_${mid}`;

  // Device IG aktif (sama dengan yang dipakai ig-bridge).
  const devRow = db.prepare(`SELECT id FROM devices WHERE connection_type = 'instagram' LIMIT 1`).get() as
    | { id: string }
    | undefined;
  const deviceId = String(devRow?.id ?? "dev_ig_applepalu");

  // Customer
  const cust = db.prepare(`SELECT id FROM customers WHERE id = ?`).get(custId);
  if (!cust) {
    db.prepare(
      `INSERT INTO customers (id,name,phone,wa,source,last_activity,created_at,device_id,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(custId, "Pelanggan IG", "", senderId, "instagram", ts, ts, deviceId, ts);
  } else {
    db.prepare(`UPDATE customers SET wa=?, last_activity=?, updated_at=? WHERE id=?`).run(senderId, ts, ts, custId);
  }

  // Conversation
  const conv = db.prepare(`SELECT id FROM conversations WHERE id = ?`).get(convId);
  if (!conv) {
    db.prepare(
      `INSERT INTO conversations (id,customer_id,last_message,last_message_at,unread,status,device_id,handoff,tags)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(convId, custId, "", ts, 0, "unread", deviceId, 0, "[]");
  }

  // Sudah ada? (retry Meta / duplikat dengan ig-bridge) → lewati.
  if (db.prepare(`SELECT id FROM messages WHERE id = ?`).get(msgId)) return true;

  const prepared = {
    id: msgId,
    conversationId: convId,
    direction: "in",
    body: "",
    kind: "text",
    mediaPath: "",
    mediaMime: "",
    mediaSize: 0,
  };
  if (text) {
    prepared.body = text;
  } else if (attachments.length) {
    // Unduh lampiran (di luar transaksi DB) — best effort.
    const media = await saveIgAttachment(msgId, attachments[0]).catch(() => null);
    if (media) {
      prepared.kind = media.kind;
      prepared.body = media.kind === "image" ? "📷 Foto" : "📎 Lampiran";
      prepared.mediaPath = media.mediaPath;
      prepared.mediaMime = media.mediaMime;
      prepared.mediaSize = media.mediaSize;
    } else {
      prepared.body = "📎 Lampiran";
    }
  } else {
    prepared.body = "[Pesan]";
  }

  db.prepare(
    `INSERT INTO messages (id,conversation_id,direction,body,sender,kind,created_at,agent_id,device_id,media_path,media_mime,media_name,media_size,media_error)
     VALUES (?,?,?,?,?,?,?,NULL,?,?,?,?,?,?)`
  ).run(
    prepared.id, prepared.conversationId, "in", prepared.body, "ig", prepared.kind, ts,
    deviceId, prepared.mediaPath, prepared.mediaMime, "", prepared.mediaSize, ""
  );
  db.prepare(`UPDATE conversations SET last_message=?, last_message_at=?, unread=unread+1, status='unread' WHERE id=?`)
    .run(prepared.body.slice(0, 200), ts, convId);
  return true;
}

export async function GET(req: NextRequest) {
  initDb();
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token && challenge) {
    const expected = String(readSettings()?.meta_verify_token ?? "").trim();
    if (expected && token === expected) {
      return new NextResponse(challenge, { status: 200 });
    }
  }
  return new NextResponse("verification failed", { status: 403 });
}

export async function POST(req: NextRequest) {
  initDb();
  const rawBody = await req.text().catch(() => "");

  const settings = readSettings();
  const secret = decryptSecret(String(settings?.meta_app_secret_enc ?? ""));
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

  let payload: { entry?: Record<string, unknown>[] } | null = null;
  try {
    payload = JSON.parse(rawBody) as { entry?: Record<string, unknown>[] };
  } catch {
    payload = null;
  }

  const autoReplyEnabled = Number(settings?.social_auto_reply_enabled ?? 0) === 1;
  const igBusinessId = String(settings?.ig_business_account_id ?? "").trim();
  const entry = payload?.entry ?? [];
  let handled = 0;
  const db = getDb();

  try {
    for (const e of entry) {
      const event = (e ?? {}) as Record<string, unknown>;

      // 1) Messenger & Instagram messages (entry[].messaging[]).
      const messaging = Array.isArray(event.messaging) ? event.messaging : [];
      for (const raw of messaging) {
        const m = (raw ?? {}) as Record<string, any>;
        const senderId = String(m?.sender?.id ?? "");
        const recipientId = String(m?.recipient?.id ?? "");
        if (!senderId || !recipientId) continue;

        const isInstagram = !!igBusinessId && recipientId === igBusinessId;

        if (isInstagram) {
          // DM IG → catat ke DB; mesin ig-autoreply (AI) yang membalas.
          if (await ingestIgMessage(db, igBusinessId, m)) handled++;
          continue;
        }

        // Messenger: jalur keyword auto-reply (perilaku lama, tidak diubah).
        const text = m?.message?.text as string | undefined;
        if (!text) continue;
        const result = generateAutoReply(text);
        monitorEvent(
          result.handoff ? "handoff" : "new_incoming",
          `Meta ${result.intent}`,
          String(text).slice(0, 120),
          { channel: "messenger", senderId }
        );
        if (!autoReplyEnabled || !result.reply) continue;
        try {
          await sendMessengerText(senderId, result.reply);
          handled++;
        } catch (err) {
          monitorEvent("ai_no_response", "Meta kirim gagal", (err as Error).message, {
            channel: "messenger",
            senderId,
          });
        }
      }

      // 2) Instagram comments (entry[].changes[] field === "comments").
      const changes = Array.isArray(event.changes) ? event.changes : [];
      for (const raw of changes) {
        const c = (raw ?? {}) as Record<string, any>;
        if (c.field !== "comments") continue;
        const value = (c.value ?? {}) as Record<string, any>;
        const text = value?.text as string | undefined;
        if (!text) continue;
        const commentId = String(value?.id ?? "");

        const result = generateAutoReply(text);
        monitorEvent(
          result.handoff ? "handoff" : "new_incoming",
          `IG komentar ${result.intent}`,
          String(text).slice(0, 120),
          { channel: "instagram", commentId }
        );

        if (!autoReplyEnabled || !result.reply || !commentId) continue;
        try {
          await sendInstagramCommentReply(commentId, result.reply);
          handled++;
        } catch (err) {
          monitorEvent("ai_no_response", "IG komentar balas gagal", (err as Error).message, {
            channel: "instagram",
            commentId,
          });
        }
      }
    }

    return NextResponse.json({ ok: true, handled, autoReplyEnabled });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
