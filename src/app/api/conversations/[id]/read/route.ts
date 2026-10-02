import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req, { agentWrite: true });
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  db.prepare(`UPDATE conversations SET unread = 0 WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}