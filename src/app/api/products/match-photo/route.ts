import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { matchProductFromPhoto, linkPhotoToProduct } from "@/lib/product-match";
import type { VisionImage } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST /api/products/match-photo
 * Body: { images: VisionImage[], productId?: string }
 *  - Tanpa productId → OCR + Gemini → fuzzy match → auto-link bila yakin,
 *    atau kembalikan 5 kandidat.
 *  - Dengan productId → tautkan foto langsung ke produk tsb (pilihan manual).
 */
export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as
    | { images?: VisionImage[]; productId?: string }
    | null;

  if (!body || !Array.isArray(body.images) || body.images.length === 0) {
    return NextResponse.json({ error: "Foto produk wajib dikirim" }, { status: 400 });
  }
  const images = body.images.filter((i) => i && i.data);
  if (images.length === 0) {
    return NextResponse.json({ error: "Data foto kosong" }, { status: 400 });
  }
  const totalBytes = images.reduce((s, i) => s + i.data.length, 0);
  if (totalBytes > 15_000_000) {
    return NextResponse.json({ error: "Ukuran foto terlalu besar (maks 15MB total)" }, { status: 413 });
  }

  if (body.productId) {
    const r = linkPhotoToProduct(images[0], String(body.productId));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 404 });
    return NextResponse.json({ linked: true, productId: String(body.productId) });
  }

  try {
    const result = await matchProductFromPhoto(images);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Gagal mencocokkan foto" }, { status: 502 });
  }
}
