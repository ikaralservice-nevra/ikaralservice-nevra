import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getBranchPrices } from "@/lib/master";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  return NextResponse.json({ prices: getBranchPrices(ids) });
}
