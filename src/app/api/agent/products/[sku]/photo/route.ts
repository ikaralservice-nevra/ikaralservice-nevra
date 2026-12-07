import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { getAgentProductScope, productIsInAgentScope, requireAgentScope } from "@/lib/agent-api";
import { toPublicProduct } from "@/lib/public-api";

export const dynamic = "force-dynamic";

/** GET /api/agent/products/[sku]/photo — foto produk (biner) utk dikirim ke pelanggan.
 *  Sumber: products.image dulu, kalau kosong pakai foto galeri yang tertaut produk.
 *  Agent: pasang di WA kirim ke user, SERTA harga jual dari /api/public/products/[sku] (tanpa modal). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ sku: string }> }) {
  initDb();
  const agentId = req.headers.get("x-agent-id");
  const auth = requireAgentScope(req.headers.get("x-api-key"), agentId, "product_media");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { sku } = await ctx.params;
  const db = getDb();
  const product = db.prepare(
    `SELECT id, sku, name, image FROM products WHERE sku = ? AND active = 1`
  ).get(String(sku).trim().toUpperCase()) as Record<string, unknown> | undefined;
  if (!product) {
    return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });
  }
  if (!productIsInAgentScope(product, getAgentProductScope(String(agentId)))) {
    return NextResponse.json({ error: "Produk di luar scope agent" }, { status: 403 });
  }

  // Sumber foto: products.image dulu.
  let data = String(product.image ?? "");
  let mediaType = "image/jpeg";
  if (data) {
    const m = data.match(/^(data:([^;]+);base64,)?(.*)$/s);
    if (m?.[2]) mediaType = m[2];
    data = (m?.[3] ?? data).replace(/\n/g, "");
  } else {
    // Kalau kosong → cari foto galeri yang tertaut produk (tersimpan WebP).
    const gal = db.prepare(
      `SELECT data, media_type FROM gallery WHERE product_id = ? AND data != '' ORDER BY created_at DESC LIMIT 1`
    ).get(String(product.id)) as { data: string; media_type: string } | undefined;
    if (gal) {
      data = gal.data;
      mediaType = gal.media_type || "image/webp";
    }
  }

  if (!data) {
    return NextResponse.json({ error: "Produk belum punya foto. Gunakan fitur 'Cari Gambar AI' / upload dari galeri." }, { status: 404 });
  }

  let fileBuf: Buffer | null = null;
  if (/^https?:\/\//i.test(data)) {
    try {
      const res = await fetch(data, { signal: AbortSignal.timeout(15000) });
      if (res.ok) {
        fileBuf = Buffer.from(await res.arrayBuffer());
        mediaType = res.headers.get("content-type") || mediaType;
      }
    } catch { /* fallback base64 */ }
  } else if (data.startsWith("/")) {
    try {
      const p = path.join(process.cwd(), "public", data.replace(/^\/+/, ""));
      if (fs.existsSync(p)) {
        fileBuf = fs.readFileSync(p);
        mediaType = /\.webp$/i.test(p) ? "image/webp" : mediaType;
      }
    } catch { /* fallback base64 */ }
  }
  const buf = fileBuf ?? Buffer.from(data, "base64");
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": mediaType,
      "Content-Length": String(buf.length),
      "Cache-Control": "public, max-age=86400",
      "X-Product-Name": encodeURIComponent(String(product.name ?? "")),
      "X-Product-Sku": encodeURIComponent(String(product.sku ?? "")),
    },
  });
}
