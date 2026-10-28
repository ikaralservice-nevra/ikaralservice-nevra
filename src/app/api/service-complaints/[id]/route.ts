import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET / PATCH /api/service-complaints/[id] — PATCH owner/admin saja. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const r = db.prepare(`SELECT * FROM service_complaints WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!r) return NextResponse.json({ error: "Komplain tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ complaint: r });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, string> | null;
  if (!body) return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });
  const allowed = ["kind", "item_name", "complaint", "warranty_status", "status", "resolution", "agent_name"];
  const set: string[] = [];
  const params2: (string | number)[] = [];
  for (const col of allowed) {
    if (typeof body[col] === "string") {
      set.push(`${col} = ?`);
      params2.push(String(body[col]));
    }
  }
  if (!set.length) return NextResponse.json({ error: "Tidak ada perubahan" }, { status: 400 });
  set.push("updated_at = ?");
  params2.push(new Date().toISOString());
  params2.push(id);
  db.prepare(`UPDATE service_complaints SET ${set.join(", ")} WHERE id = ?`).run(...params2);
  return NextResponse.json({ ok: true });
}
