import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAuditLog } from "@/lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200`).all() as Record<string, unknown>[];
  return NextResponse.json({ logs: rows.map(mapAuditLog) });
}