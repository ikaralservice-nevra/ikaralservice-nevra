import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { verifyMetaSignature } from "@/lib/webhook-sign";
import { generateAutoReply } from "@/lib/auto-reply";
import {
  sendMessengerText,
  sendInstagramText,
  sendInstagramCommentReply,
} from "@/lib/meta-api";
import { monitorEvent } from "@/lib/monitor";

export const dynamic = "force-dynamic";

// ── WEBHOOK META (Messenger + Instagram) ────────────────────────────────────
// Endpoint tunggal untuk subscription Messenger & Instagram:
//   GET  → verifikasi hub.challenge (hub.mode/hub.verify_token/hub.challenge)
//   POST → event masuk (pesan & komentar) → auto-reply keyword (bila aktif)
// Signature diverifikasi (X-Hub-Signature-256) dengan Meta App Secret.
// Auto-reply hanya jalan bila settings.social_auto_reply_enabled = 1.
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
  const entry = payload?.entry ?? [];
  let handled = 0;

  try {
    for (const e of entry) {
      const event = (e ?? {}) as Record<string, unknown>;

      // 1) Messenger & Instagram messages (entry[].messaging[]).
      const messaging = Array.isArray(event.messaging) ? event.messaging : [];
      for (const raw of messaging) {
        const m = (raw ?? {}) as Record<string, any>;
        const text = m?.message?.text as string | undefined;
        if (!text) continue;
        const senderId = String(m?.sender?.id ?? "");
        if (!senderId) continue;
        const recipientId = String(m?.recipient?.id ?? "");

        const result = generateAutoReply(text);
        // Instagram DM bila recipient.id === ig_business_account_id (IGSID bisnis);
        // selain itu dianggap Messenger (recipient.id = page id).
        const isInstagram =
          !!settings?.ig_business_account_id &&
          recipientId === String(settings.ig_business_account_id);
        const channel = isInstagram ? "instagram" : "messenger";

        monitorEvent(
          result.handoff ? "handoff" : "new_incoming",
          `Meta ${result.intent}`,
          String(text).slice(0, 120),
          { channel, senderId }
        );

        if (!autoReplyEnabled || !result.reply) continue;
        try {
          if (isInstagram) {
            await sendInstagramText(senderId, result.reply);
          } else {
            await sendMessengerText(senderId, result.reply);
          }
          handled++;
        } catch (err) {
          monitorEvent("ai_no_response", "Meta kirim gagal", (err as Error).message, {
            channel,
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
