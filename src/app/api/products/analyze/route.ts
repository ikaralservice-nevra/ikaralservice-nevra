import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { analyzeProductVision, getPriceHints, type VisionImage } from "@/lib/ai";
import { mapProduct } from "@/lib/mappers";
import { normalizeProductName } from "@/lib/utils";
import { fuzzySearchDb } from "@/lib/fuzzy";

export const dynamic = "force-dynamic";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const body = (await req.json().catch(() => null)) as
    | { images?: VisionImage[] }
    | null;

  if (!body || !Array.isArray(body.images) || body.images.length === 0) {
    return NextResponse.json({ error: "Foto produk wajib dikirim" }, { status: 400 });
  }

  const images = body.images.filter((i) => i && i.data);
  if (images.length === 0) {
    return NextResponse.json({ error: "Data foto kosong" }, { status: 400 });
  }

  // Cap total payload to avoid oversized requests.
  const totalBytes = images.reduce((s, i) => s + i.data.length, 0);
  if (totalBytes > 15_000_000) {
    return NextResponse.json({ error: "Ukuran foto terlalu besar (maks 15MB total)" }, { status: 413 });
  }

  const categories = (
    db.prepare(`SELECT DISTINCT category FROM products ORDER BY category`).all() as {
      category: string;
    }[]
  ).map((c) => c.category);

  const products = db.prepare(`SELECT * FROM products`).all() as Record<string, unknown>[];
  const priceHints = getPriceHints(products.map((row) => mapProduct(row)));

  try {
    const draft = await analyzeProductVision(images, categories, priceHints);

    // ── 03 Sep 2026: prioritaskan nama produk yang SUDAH ADA di katalog ──
    // (terutama yang belum punya foto) sebelum memakai nama baru dari AI.
    const ranked = fuzzySearchDb(db, draft.name, 10);
    const candidates = ranked.slice(0, 5).map((r) => {
      const row = db
        .prepare(`SELECT id, sku, name, category, image FROM products WHERE id = ?`)
        .get(r.product.id) as Record<string, unknown> | undefined;
      return {
        id: String(r.product.id),
        sku: String(r.product.sku ?? ""),
        name: String(row?.name ?? r.product.name),
        category: String(row?.category ?? ""),
        score: r.score,
        hasImage: Boolean(row?.image),
      };
    });

    const top = candidates[0];
    const second = candidates[1];
    const matchedExisting = top && top.score >= 12;
    // 04 Sep 2026: buang kode suplier (SYX/GMX) dari nama buatan AI + nama existing.
    let finalName = normalizeProductName(draft.name);
    const nameMatch = matchedExisting ? top : null;
    if (nameMatch) {
      // Pakai nama existing bila produk itu belum punya foto, atau skor sangat tinggi.
      if (!nameMatch.hasImage || top.score >= 20) {
        finalName = normalizeProductName(nameMatch.name);
      }
    }

    return NextResponse.json({
      draft: { ...draft, name: finalName },
      nameMatch,
      nameCandidates: candidates,
    });
  } catch (e) {
    const message = (e as Error).message || "Gagal menganalisa foto";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}