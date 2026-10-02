import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import fs from "node:fs";
import path from "node:path";
import { compressBase64Image } from "@/lib/image";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), "public", "uploads");
function uid(prefix: string) { return `${prefix}_${Math.random().toString(36).slice(2, 10)}`; }

/**
 * POST /api/products/set-image-url
 * Body: { productId: string, url: string, addToGallery?: boolean }
 * Download gambar dari URL → kompres + watermark → set sebagai foto produk
 * (products.image). Opsional tambah ke galeri.
 */
export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const body = (await req.json().catch(() => null)) as
    | { productId?: string; url?: string; addToGallery?: boolean }
    | null;

  const productId = body?.productId?.trim();
  const url = body?.url?.trim();
  if (!productId || !url) {
    return NextResponse.json({ error: "productId & url wajib diisi" }, { status: 400 });
  }
  if (!/^https?:\/\//i.test(url)) {
    return NextResponse.json({ error: "URL tidak valid" }, { status: 400 });
  }

  const prod = db.prepare(`SELECT id, name FROM products WHERE id = ?`).get(productId) as
    | { id: string; name: string }
    | undefined;
  if (!prod) return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });

  let input: Buffer;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) {
      return NextResponse.json({ error: `Gagal mengunduh gambar (${res.status})` }, { status: 502 });
    }
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json({ error: "URL tidak mengembalikan gambar" }, { status: 400 });
    }
    input = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Gagal mengunduh gambar" }, { status: 502 });
  }

  try {
    const full = await compressBase64Image(input.toString("base64"), { watermark: true });
    const jpeg = await (async () => {
      const sharp = (await import("sharp")).default;
      const logo = await (async () => {
        try { return await fs.promises.readFile(process.env.WATERMARK_LOGO || "/opt/marketing-ikaral/public/logo-ikaral.png"); }
        catch { return null; }
      })();
      let p = sharp(input).rotate().resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true });
      if (logo) {
        const lw = 108;
        const logoResized = await sharp(logo).resize({ width: lw }).png().toBuffer();
        p = p.composite([{ input: logoResized, gravity: "southeast", blend: "over", opacity: 0.55 } as unknown as import("sharp").OverlayOptions]);
      }
      return (await p.jpeg({ quality: 80 }).toBuffer()).toString("base64");
    })();

    // Set foto produk
    db.prepare(`UPDATE products SET image = ? WHERE id = ?`).run(jpeg, productId);

    // Opsional tambah ke galeri (dengan watermark)
    if (body?.addToGallery) {
      const id = uid("gal");
      db.prepare(
        `INSERT INTO gallery (id, product_id, name, caption, data, thumb, media_type, width, height, size_bytes, original_bytes, source, created_at)
         VALUES (?, ?, ?, 'Dari pencarian AI', ?, ?, ?, ?, ?, ?, ?, 'upload', ?)`
      ).run(
        id,
        productId,
        prod.name,
        full.buffer.toString("base64"),
        full.thumbBuffer.toString("base64"),
        full.mediaType,
        full.width,
        full.height,
        full.sizeBytes,
        full.originalBytes,
        nowIso(0, new Date().getHours(), new Date().getMinutes())
      );
    }

    return NextResponse.json({ ok: true, productId });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Gagal menyimpan gambar" }, { status: 502 });
  }
}
