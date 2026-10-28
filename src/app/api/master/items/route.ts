import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { listMasterItems } from "@/lib/master";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const result = listMasterItems({
    q: searchParams.get("q") ?? "",
    branch: searchParams.get("branch") ?? "",
    limit: Number(searchParams.get("limit") ?? 50),
  });
  // 28 Okt 2026 — harga beli (modal) rahasia: hanya owner/admin.
  // Role user (monitoring) tetap boleh lihat harga jual & stok.
  if (auth.role !== "owner" && auth.role !== "admin") {
    for (const row of result.rows) row.harga_beli = 0;
  }
  return NextResponse.json(result);
}
