// ── TIKTOK BUSINESS API (Direct Message) ────────────────────────────────────
// Helper untuk mengirim DM TikTok & verifikasi challenge webhook. Token
// disimpan terenkripsi di settings (tiktok_access_token_enc). Endpoint &
// kontrak webhook TikTok dapat berubah — sesuaikan dengan dokumentasi resmi
// TikTok for Developers sebelum mengaktifkan. Akses DM di region Indonesia
// perlu konfirmasi approval (lihat Blueprint).
// ─────────────────────────────────────────────────────────────────────────────

import { getDb } from "./db";
import { decryptSecret } from "./crypto";

const TIKTOK_BASE = "https://open.tiktokapis.com/v2";

interface TiktokSettings {
  accessToken: string;
  clientKey: string;
}

function readTiktokSettings(): TiktokSettings {
  const db = getDb();
  const row = db
    .prepare(`SELECT tiktok_access_token_enc, tiktok_client_key FROM settings LIMIT 1`)
    .get() as { tiktok_access_token_enc?: string; tiktok_client_key?: string } | undefined;
  return {
    accessToken: decryptSecret(String(row?.tiktok_access_token_enc ?? "")),
    clientKey: String(row?.tiktok_client_key ?? "").trim(),
  };
}

/** Kirim pesan DM TikTok ke user (open_id). */
export async function sendTiktokDirectMessage(
  openId: string,
  text: string
): Promise<boolean> {
  const { accessToken, clientKey } = readTiktokSettings();
  if (!accessToken) {
    throw new Error("TikTok Access Token belum dikonfigurasi di Pengaturan.");
  }

  const res = await fetch(`${TIKTOK_BASE}/direct_message/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      // Struktur payload menyesuaikan API resmi TikTok for Developers.
      open_id: openId,
      message: { text },
      ...(clientKey ? { client_key: clientKey } : {}),
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`TikTok DM gagal kirim (${res.status}): ${detail.slice(0, 200)}`);
  }
  return true;
}

/**
 * Verifikasi challenge webhook TikTok: TikTok mengirim objek `webhook` di body,
 * dan server wajib mengembalikan objek yang sama (echo) dalam batas waktu.
 * Return null bila tidak ada challenge (event biasa).
 */
export function tiktokChallengeResponse(
  body: unknown
): Record<string, unknown> | null {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const webhook = (body as Record<string, unknown>).webhook;
    if (webhook) return { webhook };
  }
  return null;
}
