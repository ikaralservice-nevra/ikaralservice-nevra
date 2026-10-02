import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { fetchServicePricelist } from "@/lib/service-pricelist";
import { requireAgentScope } from "@/lib/agent-api";

export const dynamic = "force-dynamic";

/** GET /api/agent/service-pricelist — harga service resmi untuk agent yang
 * diberi scope service_pricelist. */
export async function GET(req: NextRequest) {
  initDb();
  const auth = requireAgentScope(
    req.headers.get("x-api-key"),
    req.headers.get("x-agent-id"),
    "service_pricelist"
  );
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get("limit") ?? "100") || 100, 1), 500);
  const items = await fetchServicePricelist();
  const filtered = q
    ? items.filter((item) => [item.model, item.modelSlug, item.kategori, item.sparepart, item.grade].join(" ").toLowerCase().includes(q))
    : items;
  return NextResponse.json({ items: filtered.slice(0, limit) });
}