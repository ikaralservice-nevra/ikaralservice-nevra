// ── META GRAPH API SENDER (Messenger + Instagram) ───────────────────────────
// Helper pengirim pesan/komentar ke Facebook Messenger & Instagram via Graph
// API. Token halaman (Page Access Token) disimpan TERENKRIPSI di settings
// (meta_page_access_token_enc), dibaca & didekripsi di sini.
// Endpoint mengikuti dokumentasi resmi Meta; sesuaikan GRAPH_BASE bila Meta
// menaikkan versi API.
// ─────────────────────────────────────────────────────────────────────────────

import { getDb } from "./db";
import { decryptSecret } from "./crypto";

const GRAPH_BASE = "https://graph.facebook.com/v21.0";
const IG_GRAPH_BASE = "https://graph.instagram.com/v21.0";

interface MetaSettings {
  pageAccessToken: string;
  pageId: string;
  igBusinessId: string;
}

function readMetaSettings(): MetaSettings {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT meta_page_access_token_enc, meta_page_id, ig_business_account_id FROM settings LIMIT 1`
    )
    .get() as
    | {
        meta_page_access_token_enc?: string;
        meta_page_id?: string;
        ig_business_account_id?: string;
      }
    | undefined;

  return {
    pageAccessToken: decryptSecret(String(row?.meta_page_access_token_enc ?? "")),
    pageId: String(row?.meta_page_id ?? "").trim(),
    igBusinessId: String(row?.ig_business_account_id ?? "").trim(),
  };
}

/** Kirim balasan teks ke Messenger (recipientId = PSID). */
export async function sendMessengerText(
  recipientId: string,
  text: string
): Promise<boolean> {
  const { pageAccessToken, pageId } = readMetaSettings();
  if (!pageAccessToken || !pageId) {
    throw new Error("Meta Page Access Token / Page ID belum dikonfigurasi di Pengaturan.");
  }

  const res = await fetch(`${GRAPH_BASE}/${pageId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      messaging_type: "RESPONSE",
      message: { text },
      access_token: pageAccessToken,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Meta Messenger gagal kirim (${res.status}): ${detail.slice(0, 200)}`);
  }
  return true;
}

/** Kirim balasan teks ke Instagram DM (recipientId = IGSID). */
export async function sendInstagramText(
  recipientId: string,
  text: string
): Promise<boolean> {
  const { pageAccessToken } = readMetaSettings();
  if (!pageAccessToken) {
    throw new Error("Meta Page Access Token belum dikonfigurasi di Pengaturan.");
  }

  // Instagram Messaging API memakai token halaman terhubung; recipient.id = IGSID.
  const res = await fetch(`${GRAPH_BASE}/me/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
      access_token: pageAccessToken,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Meta Instagram gagal kirim (${res.status}): ${detail.slice(0, 200)}`);
  }
  return true;
}

export async function sendInstagramCommentReply(
  commentId: string,
  text: string
): Promise<boolean> {
  const { pageAccessToken } = readMetaSettings();
  if (!pageAccessToken) {
    throw new Error("Meta Page Access Token belum dikonfigurasi di Pengaturan.");
  }

  const url = `${GRAPH_BASE}/${encodeURIComponent(commentId)}/replies?message=${encodeURIComponent(
    text
  )}&access_token=${encodeURIComponent(pageAccessToken)}`;
  const res = await fetch(url, { method: "POST" });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Meta Instagram komentar gagal dibalas (${res.status}): ${detail.slice(0, 200)}`);
  }
  return true;
}

/**
 * Kirim DM Instagram via Instagram Access Token langsung (graph.instagram.com/me/messages).
 * recipientId = participant IGSID pelanggan; token dibaca dari env IG_ACCESS_TOKEN.
 * (Jalur ini TIDAK butuh Page Access Token — token IG user dengan izin messaging.)
 */
export async function sendInstagramTextViaIGToken(
  recipientId: string,
  text: string
): Promise<boolean> {
  const token = String(process.env.IG_ACCESS_TOKEN ?? "").trim();
  if (!token) {
    throw new Error("IG_ACCESS_TOKEN belum dikonfigurasi di environment server.");
  }

  const res = await fetch(`${IG_GRAPH_BASE}/me/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
      access_token: token,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Meta Instagram DM gagal dikirim (${res.status}): ${detail.slice(0, 200)}`);
  }
  return true;
}
