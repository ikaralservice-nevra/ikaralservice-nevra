import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { invalidateMasterCache } from "@/lib/master";

const { syncPosMasterCatalog } = require("@/lib/pos-master-sync.cjs") as typeof import("@/lib/pos-master-sync.cjs");

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Owner/admin-triggered, read-only pull from POS API into existing master_items. */
export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json({ error: "Hanya owner/admin." }, { status: 403 });
  }

  try {
    const result = await syncPosMasterCatalog(getDb());
    invalidateMasterCache();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const e = error as Error & { status?: number };
    return NextResponse.json(
      { error: e.message || "Sinkronisasi master POS gagal; tidak ada perubahan yang disimpan." },
      { status: Number(e.status) >= 400 && Number(e.status) < 600 ? Number(e.status) : 502 }
    );
  }
}
