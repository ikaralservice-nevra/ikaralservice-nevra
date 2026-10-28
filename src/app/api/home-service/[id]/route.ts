import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET / PATCH /api/home-service/[id] — PATCH owner/admin saja
 *  (teknisi read-only; pengisian teknisi/status oleh admin). */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const r = db.prepare(`SELECT * FROM home_service_requests WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!r) return NextResponse.json({ error: "Data tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ homeService: r });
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
  const allowed = ["technician_name", "technician_id", "status", "condition_note", "complaint"];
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
  db.prepare(`UPDATE home_service_requests SET ${set.join(", ")} WHERE id = ?`).run(...params2);
  return NextResponse.json({ ok: true });
}
