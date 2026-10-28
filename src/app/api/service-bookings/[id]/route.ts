import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/service-bookings/[id] — detail booking (read-only utk semua role). */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const r = db
    .prepare(
      `SELECT b.*, COALESCE(a.name, aia.name, 'iKiko') AS agent_name
       FROM service_bookings b
       LEFT JOIN agents a ON a.id = b.agent_id
       LEFT JOIN ai_agents aia ON aia.id = b.agent_id
       WHERE b.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!r) return NextResponse.json({ error: "Booking tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ booking: { ...r, agent_name: r.agent_name } });
}

/** PATCH /api/service-bookings/[id] — owner/admin saja (kasir/teknisi ditolak
 *  otomatis oleh requireAuth). Dipakai isi kerusakan nyata / teknisi / status. */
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

  const allowed: Record<string, string> = {
    actual_damage: "actual_damage",
    condition_note: "condition_note",
    est_cost: "est_cost",
    est_duration: "est_duration",
    technician_name: "technician_name",
    technician_id: "technician_id",
    status: "status",
  };
  const set: string[] = [];
  const params2: (string | number)[] = [];
  for (const [k, col] of Object.entries(allowed)) {
    if (typeof body[k] === "string") {
      set.push(`${col} = ?`);
      params2.push(String(body[k]));
    }
  }
  if (!set.length) return NextResponse.json({ error: "Tidak ada perubahan" }, { status: 400 });
  set.push("updated_at = ?");
  params2.push(new Date().toISOString());
  params2.push(id);
  db.prepare(`UPDATE service_bookings SET ${set.join(", ")} WHERE id = ?`).run(...params2);
  return NextResponse.json({ ok: true });
}
