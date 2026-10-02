import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { readMessageMedia } from "@/lib/message-media";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  if (!requireAuth(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const row = getDb().prepare(
    `SELECT media_path, media_mime, media_name FROM messages WHERE id = ?`
  ).get(id) as { media_path?: string; media_mime?: string; media_name?: string } | undefined;
  if (!row?.media_path) return NextResponse.json({ error: "Media tidak ditemukan" }, { status: 404 });
  try {
    const data = await readMessageMedia(row.media_path);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": row.media_mime || "application/octet-stream",
        "Content-Length": String(data.length),
        "Cache-Control": "private, max-age=3600",
        ...(req.nextUrl.searchParams.get("download") === "1"
          ? { "Content-Disposition": `attachment; filename="${encodeURIComponent(row.media_name || "media")}"` }
          : {}),
      },
    });
  } catch {
    return NextResponse.json({ error: "File media tidak ditemukan di disk" }, { status: 404 });
  }
}