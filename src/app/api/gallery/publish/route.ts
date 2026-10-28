import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { publishGalleryItem } from "@/lib/master";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json({ error: "Hanya owner/admin." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { id?: string } | null;
  if (!body?.id) return NextResponse.json({ error: "id wajib diisi" }, { status: 400 });
  try {
    const result = await publishGalleryItem(body.id, auth.userId || "Galeri AI");
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal publish ke katalog." },
      { status: 400 }
    );
  }
}
