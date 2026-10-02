import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const rows = db
    .prepare(`SELECT * FROM wa_connection_logs WHERE device_id = ? ORDER BY created_at DESC LIMIT 200`)
    .all(id) as Record<string, unknown>[];
  return NextResponse.json({
    logs: rows.map((r) => ({
      id: String(r.id),
      deviceId: String(r.device_id),
      event: String(r.event),
      detail: String(r.detail),
      createdAt: String(r.created_at),
    })),
  });
}