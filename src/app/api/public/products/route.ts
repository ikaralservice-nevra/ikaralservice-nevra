import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { toPublicProduct } from "@/lib/public-api";
import { getAgentProductScope, productIsInAgentScope, requireAgentScope } from "@/lib/agent-api";
import { fuzzySearchDb } from "@/lib/fuzzy";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/products — API publik katalog (agent luar, butuh X-API-Key).
 * Query: q (pencarian fuzzy), category, limit (1-50, default 10).
 * Hanya harga jual + stok — modal/margin tidak pernah dikirim.
 */
export async function GET(req: NextRequest) {
  initDb();
  const agentId = req.headers.get("x-agent-id");
  const auth = requireAgentScope(req.headers.get("x-api-key"), agentId, "catalog_master");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const scope = getAgentProductScope(String(agentId));
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const category = searchParams.get("category")?.trim() ?? "";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "10") || 10, 1), 50);

  if (q) {
    const ranked = fuzzySearchDb(db, q, limit + 5);
    const catFilter = category.toLowerCase();
    const rows = ranked
      .map((r) => r.product)
      .filter((p) => productIsInAgentScope(p as unknown as Record<string, unknown>, scope))
      .filter((p) => !catFilter || p.category.toLowerCase() === catFilter);
    return NextResponse.json({
      query: q,
      products: rows.slice(0, limit).map((p) => ({
        ...toPublicProduct(p as unknown as Record<string, unknown>),
        score: ranked.find((r) => r.product.id === p.id)?.score ?? 0,
      })),
    });
  }

  const rows = (
    category
      ? db
          .prepare(`SELECT id, sku, name, brand, category, price, stock, unit FROM products WHERE active = 1 AND category = ? ORDER BY name LIMIT ?`)
          .all(category, limit)
      : db.prepare(`SELECT id, sku, name, brand, category, price, stock, unit FROM products WHERE active = 1 ORDER BY name LIMIT ?`).all(limit)
  ) as Record<string, unknown>[];

  return NextResponse.json({ products: rows.filter((row) => productIsInAgentScope(row, scope)).map(toPublicProduct) });
}
