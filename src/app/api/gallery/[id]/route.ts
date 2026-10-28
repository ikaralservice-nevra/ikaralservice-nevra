import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { toJpegBase64 } from "@/lib/image";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/gallery/[id]                      → raw gambar (WebP) utk <img> langsung.
 * GET /api/gallery/[id]?meta=1               → metadata JSON.
 * PATCH /api/gallery/[id] { productId }      → tautkan ke produk + jadikan foto produk.
 * DELETE /api/gallery/[id]                   → hapus dari galeri.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const row = db.prepare(`SELECT * FROM gallery WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return NextResponse.json({ error: "Foto tidak ditemukan" }, { status: 404 });

  const meta = req.nextUrl.searchParams.get("meta");
  if (meta === "1") {
    return NextResponse.json({
      photo: {
        id: row.id,
        productId: row.product_id ? String(row.product_id) : null,
        name: row.name,
        caption: row.caption,
        mediaType: row.media_type,
        width: row.width,
        height: row.height,
        sizeBytes: row.size_bytes,
        originalBytes: row.original_bytes,
        source: row.source,
        fileName: String(row.file_name ?? ""),
        filePath: String(row.file_path ?? ""),
        createdAt: row.created_at,
      },
    });
  }

  // File (video/audio/dokumen) disimpan di disk → baca dari file_path.
  if (row.file_path) {
    const base = process.env.UPLOAD_DIR || `${process.cwd()}/public`;
    const abs = `${base}/${String(row.file_path)}`;
    try {
      const fileBuf = await import("node:fs/promises").then((f) => f.readFile(abs));
      const download = req.nextUrl.searchParams.get("download");
      return new NextResponse(new Uint8Array(fileBuf), {
        status: 200,
        headers: {
          "Content-Type": String(row.media_type || "application/octet-stream"),
          "Content-Length": String(fileBuf.length),
          "Cache-Control": "public, max-age=31536000, immutable",
          ...(download === "1"
            ? { "Content-Disposition": `attachment; filename="${encodeURIComponent(String(row.file_name || "file"))}"` }
            : {}),
        },
      });
    } catch {
      return NextResponse.json({ error: "File tidak ditemukan di disk" }, { status: 404 });
    }
  }

  const buf = Buffer.from(String(row.data ?? ""), "base64");
  const download = req.nextUrl.searchParams.get("download");
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": String(row.media_type || "image/webp"),
      "Content-Length": String(buf.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      ...(download === "1"
        ? { "Content-Disposition": `attachment; filename="${encodeURIComponent(String(row.file_name || "photo.webp"))}"` }
        : {}),
    },
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as
    | { productId?: string; aiName?: string; aiBrand?: string; aiCategory?: string; reviewStatus?: string }
    | null;

  const row = db.prepare(`SELECT * FROM gallery WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return NextResponse.json({ error: "Foto tidak ditemukan" }, { status: 404 });

  // 28 Okt 2026 — koreksi nama hasil AI sebelum publish.
  if (body?.aiName !== undefined || body?.aiBrand !== undefined || body?.aiCategory !== undefined || body?.reviewStatus !== undefined) {
    db.prepare(
      `UPDATE gallery SET
         ai_name = COALESCE(?, ai_name),
         ai_brand = COALESCE(?, ai_brand),
         ai_category = COALESCE(?, ai_category),
         review_status = COALESCE(?, review_status)
       WHERE id = ?`
    ).run(
      body.aiName?.trim() ?? null,
      body.aiBrand?.trim() ?? null,
      body.aiCategory?.trim() ?? null,
      body.reviewStatus?.trim() ?? null,
      id
    );
  }

  const productId = body?.productId?.trim();
  if (!productId && (body?.aiName !== undefined || body?.aiBrand !== undefined || body?.aiCategory !== undefined || body?.reviewStatus !== undefined)) {
    return NextResponse.json({ ok: true });
  }
  if (!productId) {
    return NextResponse.json({ error: "productId wajib diisi" }, { status: 400 });
  }
  const prod = db.prepare(`SELECT id FROM products WHERE id = ?`).get(productId);
  if (!prod) return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });

  // Tautkan di galeri.
  db.prepare(`UPDATE gallery SET product_id = ? WHERE id = ?`).run(productId, id);

  // Jadikan foto produk (JPEG base64 agar kompatibel dengan halaman Produk).
  try {
    const buf = Buffer.from(String(row.data ?? ""), "base64");
    const jpeg = await toJpegBase64(buf);
    db.prepare(`UPDATE products SET image = ? WHERE id = ?`).run(jpeg, productId);
  } catch {
    /* simpan tanpa gambar produk bila konversi gagal */
  }

  return NextResponse.json({ ok: true, productId });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const row = db.prepare(`SELECT id FROM gallery WHERE id = ?`).get(id);
  if (!row) return NextResponse.json({ error: "Foto tidak ditemukan" }, { status: 404 });
  db.prepare(`DELETE FROM gallery WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}
