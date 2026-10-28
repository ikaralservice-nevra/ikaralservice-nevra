import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { autoNameGallery } from "@/lib/master";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/gallery/auto-name
 * Body: { ids?: string[], limit?: number, publish?: boolean }
 * Vision → cocokkan master Excel → publish ke katalog bila yakin.
 * Bila tidak ada di master → web search, simpan sebagai draft review.
 */
export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json({ error: "Hanya owner/admin." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as
    | { ids?: string[]; limit?: number; publish?: boolean }
    | null;
  try {
    const result = await autoNameGallery({
      ids: body?.ids,
      limit: body?.limit ?? 3,
      publish: body?.publish !== false,
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal memproses foto." },
      { status: 500 }
    );
  }
}
