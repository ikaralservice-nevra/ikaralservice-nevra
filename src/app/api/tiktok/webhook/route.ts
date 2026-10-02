import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { generateAutoReply } from "@/lib/auto-reply";
import { sendTiktokDirectMessage, tiktokChallengeResponse } from "@/lib/tiktok-api";
import { monitorEvent } from "@/lib/monitor";

export const dynamic = "force-dynamic";

// ── WEBHOOK TIKTOK (Direct Message) ─────────────────────────────────────────
// Endpoint webhook TikTok: verifikasi (verify_token di query / challenge echo)
// lalu auto-reply DM masuk (bila social_auto_reply_enabled = 1).
// Struktur event TikTok bersifat defensif karena kontrak API dapat berubah.
// ─────────────────────────────────────────────────────────────────────────────

function readSettings() {
  const db = getDb();
  return db
    .prepare(`SELECT tiktok_verify_token, social_auto_reply_enabled FROM settings LIMIT 1`)
    .get() as
    | { tiktok_verify_token?: string; social_auto_reply_enabled?: number }
    | undefined;
}

export async function GET(req: NextRequest) {
  initDb();
  const url = new URL(req.url);
  const token = url.searchParams.get("verify_token");
  const challenge = url.searchParams.get("challenge") ?? url.searchParams.get("webhook");
  const expected = String(readSettings()?.tiktok_verify_token ?? "").trim();
  if (expected && token === expected) {
    return challenge
      ? new NextResponse(challenge, { status: 200 })
      : new NextResponse("ok", { status: 200 });
  }
  return new NextResponse("verification failed", { status: 403 });
}

export async function POST(req: NextRequest) {
  initDb();
  const rawBody = await req.text().catch(() => "");
  let payload: Record<string, any> | null = null;
  try {
    payload = JSON.parse(rawBody) as Record<string, any>;
  } catch {
    payload = null;
  }

  // Challenge verification: echo field `webhook` bila TikTok mengirimkannya.
  const challenge = tiktokChallengeResponse(payload);
  if (challenge) return NextResponse.json(challenge, { status: 200 });

  const settings = readSettings();
  const autoReplyEnabled = Number(settings?.social_auto_reply_enabled ?? 0) === 1;
  const text = extractTiktokText(payload);
  const senderId = extractTiktokSender(payload);
  let handled = 0;

  if (text && senderId) {
    const result = generateAutoReply(text);
    monitorEvent(
      result.handoff ? "handoff" : "new_incoming",
      `TikTok ${result.intent}`,
      String(text).slice(0, 120),
      { channel: "tiktok", senderId }
    );

    if (autoReplyEnabled && result.reply) {
      try {
        await sendTiktokDirectMessage(senderId, result.reply);
        handled++;
      } catch (err) {
        monitorEvent("ai_no_response", "TikTok kirim gagal", (err as Error).message, {
          channel: "tiktok",
          senderId,
        });
      }
    }
  }

  return NextResponse.json({ ok: true, handled, autoReplyEnabled });
}

function extractTiktokText(payload: Record<string, any> | null): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = [
    payload?.event?.message?.text,
    payload?.event?.dm?.message?.text,
    payload?.event?.text,
    payload?.message?.text,
    payload?.text,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c;
  }
  return null;
}

function extractTiktokSender(payload: Record<string, any> | null): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = [
    payload?.event?.sender?.open_id,
    payload?.event?.dm?.sender?.open_id,
    payload?.event?.from?.open_id,
    payload?.sender?.open_id,
    payload?.open_id,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c;
  }
  return null;
}
