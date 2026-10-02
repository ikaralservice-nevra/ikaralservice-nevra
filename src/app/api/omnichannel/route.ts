import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getSocialAccounts, getPosts, createPost } from "@/lib/omnichannel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * F5 (23 Agu 2026): OMNICHANNEL — konten multi-kanal via engine scheduler.
 * GET  /api/omnichannel        → { accounts, posts, configured }
 * POST /api/omnichannel        → { caption, platforms: [{socialAccountId, contentType}], scheduledAt?, mediaUrls? }
 */
export async function GET(_req: NextRequest) {
  initDb();
  const __auth = requireAuth(_req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [accounts, posts] = await Promise.all([getSocialAccounts(), getPosts()]);
  const { getDb } = await import("@/lib/db");
  const { decryptSecret } = await import("@/lib/crypto");
  const db = getDb();
  const row = db
    .prepare(`SELECT omni_base_url, omni_api_token_enc FROM settings LIMIT 1`)
    .get() as { omni_base_url: string; omni_api_token_enc: string } | undefined;
  const configured = !!String(row?.omni_base_url ?? "").trim() && !!decryptSecret(String(row?.omni_api_token_enc ?? ""));

  return NextResponse.json({ configured, accounts, posts });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    caption?: string;
    platforms?: { socialAccountId: string; contentType: string }[];
    scheduledAt?: string | null;
    mediaUrls?: string[];
  } | null;

  const caption = String(body?.caption ?? "").trim();
  const platforms = Array.isArray(body?.platforms) ? body.platforms : [];

  if (!caption && platforms.some((p) => p.contentType === "text")) {
    return NextResponse.json({ error: "Caption wajib diisi untuk konten teks." }, { status: 400 });
  }
  if (!platforms.length) {
    return NextResponse.json({ error: "Pilih minimal 1 akun sosial." }, { status: 400 });
  }
  for (const p of platforms) {
    if (!p.socialAccountId || !p.contentType) {
      return NextResponse.json({ error: "Data platform tidak lengkap." }, { status: 400 });
    }
  }

  const result = await createPost({
    caption,
    platforms,
    scheduledAt: body?.scheduledAt ?? null,
    mediaUrls: body?.mediaUrls,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error || "Gagal membuat konten di engine" }, { status: 502 });
  }
  return NextResponse.json({ ok: true, post: result.data });
}
