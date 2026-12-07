import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { listMasterItems } from "@/lib/master";
const { maskMasterRow } = require("@/lib/master-access.cjs") as typeof import("@/lib/master-access.cjs");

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
  // HPP, margin, supplier hanya untuk Owner/Admin; role lain tetap melihat
  // kode, nama, harga jual dan stok yang dibutuhkan operasional.
  return NextResponse.json({ ...result, rows: result.rows.map((row) => maskMasterRow(row, auth.role)) });
}
