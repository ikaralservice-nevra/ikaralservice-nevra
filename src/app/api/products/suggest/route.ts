import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { generateProductText, getPriceHints } from "@/lib/ai";
import { mapProduct } from "@/lib/mappers";

export const dynamic = "force-dynamic";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const body = (await req.json().catch(() => null)) as
    | { name?: string; category?: string }
    | null;

  const name = body?.name?.trim();
  if (!name) {
    return NextResponse.json({ error: "Nama produk wajib diisi" }, { status: 400 });
  }

  const products = db.prepare(`SELECT * FROM products`).all() as Record<string, unknown>[];
  const priceHints = getPriceHints(products.map((row) => mapProduct(row)));

  try {
    const suggestion = await generateProductText(name, body?.category ?? "", priceHints);
    return NextResponse.json({ suggestion });
  } catch (e) {
    const message = (e as Error).message || "Gagal generate konten";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}