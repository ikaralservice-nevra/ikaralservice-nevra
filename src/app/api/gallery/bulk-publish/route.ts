import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { publishPendingMasterGallery, rematchGalleryMaster } from "@/lib/master";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/gallery/bulk-publish
 * Body: { action: "rematch" | "publish", minScore?: number, limit?: number }
 *
 * - rematch: perbaiki master_item_id galeri yang menunjuk baris master lama
 *   (mis. baris Palu yang sudah dihapus) tanpa memanggil AI.
 * - publish: masukkan foto yang sudah punya identitas master lengkap ke
 *   Produk/Katalog. Foto yang sudah publish otomatis tidak tampil di Galeri.
 */
export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json({ error: "Hanya owner/admin." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as
    | { action?: string; minScore?: number; limit?: number }
    | null;
  const action = String(body?.action ?? "publish");
  try {
    if (action === "rematch") {
      const result = rematchGalleryMaster();
      return NextResponse.json({ ok: true, action, ...result });
    }
    if (action === "publish") {
      const result = await publishPendingMasterGallery({
        minScore: body?.minScore,
        limit: body?.limit,
      });
      return NextResponse.json({ ok: true, action, ...result });
    }
    return NextResponse.json({ error: "action harus rematch atau publish." }, { status: 400 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal memproses galeri." },
      { status: 500 }
    );
  }
}
