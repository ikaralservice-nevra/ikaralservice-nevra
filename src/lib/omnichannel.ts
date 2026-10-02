import { getDb } from "./db";
import { decryptSecret } from "./crypto";

/**
 * ── F5 OMNICHANNEL (23 Agu 2026, perintah Kapten) ──
 * Engine distribusi konten multi-kanal via aplikasi scheduler
 * (contoh: https://try-post.ikaral.id — Laravel/Buffer-style).
 *
 * API engine (terverifikasi 23 Agu 11:42 UTC):
 *   GET  {base}/api/social-accounts   → daftar akun sosial terhubung
 *   GET  {base}/api/posts             → daftar post (paginasi Laravel)
 *   POST {base}/api/posts             → buat post:
 *        { caption?, platforms: [{ social_account_id, content_type }], scheduled_at? }
 *   Auth: Authorization: Bearer <token JWT>
 *
 * Config disimpan di settings: omni_base_url + omni_api_token_enc (AES-256-GCM).
 */

export interface OmniAccount {
  id: string;
  name: string;
  platform: string;
  username?: string;
  avatar?: string;
}

export interface OmniPostResult {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

function getConfig(): { baseUrl: string; token: string } {
  const db = getDb();
  const row = db.prepare(
    `SELECT omni_base_url, omni_api_token_enc FROM settings LIMIT 1`
  ).get() as { omni_base_url: string; omni_api_token_enc: string } | undefined;
  const baseUrl = String(row?.omni_base_url ?? "").trim().replace(/\/+$/, "");
  const token = decryptSecret(String(row?.omni_api_token_enc ?? ""));
  return { baseUrl, token };
}

function isConfigured(): boolean {
  const { baseUrl, token } = getConfig();
  return !!baseUrl && !!token;
}

async function omniFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { baseUrl, token } = getConfig();
  if (!baseUrl || !token) throw new Error("Omnichannel belum dikonfigurasi. Isi URL & token di Pengaturan.");
  const res = await fetch(`${baseUrl}${path}`, {
    cache: "no-store",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  const text = await res.text().catch(() => "");
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg =
      (json as { message?: string } | null)?.message ||
      `Engine omnichannel error ${res.status}`;
    throw new Error(msg);
  }
  return json as T;
}

/** Ambil daftar akun sosial dari engine (IG, FB, LinkedIn, dll). */
export async function getSocialAccounts(): Promise<OmniAccount[]> {
  if (!isConfigured()) return [];
  try {
    const data = await omniFetch<unknown[]>("/api/social-accounts");
    return (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id ?? ""),
        name: String(row.name ?? row.username ?? row.account_name ?? ""),
        platform: String(row.platform ?? row.type ?? "unknown"),
        username: row.username ? String(row.username) : undefined,
        avatar: row.avatar ? String(row.avatar) : undefined,
      };
    });
  } catch {
    return [];
  }
}

/** Ambil daftar post dari engine (untuk tampil status konten). */
export async function getPosts(): Promise<Record<string, unknown>[]> {
  if (!isConfigured()) return [];
  try {
    const data = await omniFetch<{ data?: Record<string, unknown>[] }>("/api/posts?per_page=50");
    return Array.isArray(data?.data) ? data.data : [];
  } catch {
    return [];
  }
}

/**
 * Buat post di engine & publish ke akun terpilih.
 * content_type: "text" | "image" | "video" | "reel" | "story"
 */
export async function createPost(opts: {
  caption: string;
  platforms: { socialAccountId: string; contentType: string }[];
  scheduledAt?: string | null;
  mediaUrls?: string[];
}): Promise<OmniPostResult> {
  try {
    if (!opts.platforms.length) {
      return { ok: false, error: "Pilih minimal 1 akun sosial." };
    }
    const payload: Record<string, unknown> = {
      caption: opts.caption,
      platforms: opts.platforms.map((p) => ({
        social_account_id: p.socialAccountId,
        content_type: p.contentType,
      })),
    };
    if (opts.scheduledAt) payload.scheduled_at = opts.scheduledAt;
    if (opts.mediaUrls?.length) payload.media_urls = opts.mediaUrls;
    const data = await omniFetch<Record<string, unknown>>("/api/posts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
