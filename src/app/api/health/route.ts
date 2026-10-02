import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { initDb } from "@/lib/init";

export const dynamic = "force-dynamic";

/** Health-check ringan untuk systemd/nginx/monitoring VPS; tidak memuat data bisnis. */
export async function GET() {
  try {
    initDb();
    const db = getDb();
    const row = db.prepare("SELECT 1 AS ok").get() as { ok?: number };
    if (row?.ok !== 1) throw new Error("database ping failed");

    return NextResponse.json({
      ok: true,
      service: "marketing-ikaral",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { ok: false, service: "marketing-ikaral" },
      { status: 503 }
    );
  }
}