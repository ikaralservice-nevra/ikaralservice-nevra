import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { toPublicProduct } from "@/lib/public-api";
import { getAgentProductScope, productIsInAgentScope, requireAgentScope } from "@/lib/agent-api";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/products/[sku] — detail produk via SKU (API publik).
 * "Setiap barang memiliki API otomatis": cukup pakai kode barang.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ sku: string }> }) {
  initDb();
  const agentId = req.headers.get("x-agent-id");
  const auth = requireAgentScope(req.headers.get("x-api-key"), agentId, "catalog_master");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { sku } = await ctx.params;
  const db = getDb();
  const row = db
    .prepare(`SELECT sku, name, brand, category, price, stock, unit, description, image FROM products WHERE sku = ? AND active = 1`)
    .get(String(sku).trim().toUpperCase()) as Record<string, unknown> | undefined;
  if (!row) return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });
  if (!productIsInAgentScope(row, getAgentProductScope(String(agentId)))) {
    return NextResponse.json({ error: "Produk di luar scope agent" }, { status: 403 });
  }
  const pub = toPublicProduct(row);
  return NextResponse.json({
    ...pub,
    description: String(row.description ?? ""),
    imageBase64: String(row.image ?? "") || null,
  });
}
