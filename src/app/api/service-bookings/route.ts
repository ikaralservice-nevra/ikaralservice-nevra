import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/service-bookings — daftar booking service iKiko (read-only utk semua role). */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const status = searchParams.get("status")?.trim() ?? "";

  let sql = `
    SELECT b.*, COALESCE(a.name, aia.name, 'iKiko') AS agent_name
    FROM service_bookings b
    LEFT JOIN agents a ON a.id = b.agent_id
    LEFT JOIN ai_agents aia ON aia.id = b.agent_id
    WHERE 1=1
  `;
  const params: (string | number)[] = [];
  if (q) {
    sql += ` AND (b.code LIKE ? OR b.customer_name LIKE ? OR b.phone LIKE ? OR b.brand LIKE ? OR b.model LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (status) {
    sql += ` AND b.status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY b.created_at DESC LIMIT 300`;

  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return NextResponse.json({
    bookings: rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      agentName: String(r.agent_name ?? "iKiko"),
      customerName: String(r.customer_name ?? ""),
      phone: String(r.phone ?? ""),
      address: String(r.address ?? ""),
      brand: String(r.brand ?? ""),
      model: String(r.model ?? ""),
      complaint: String(r.complaint ?? ""),
      actualDamage: String(r.actual_damage ?? ""),
      conditionNote: String(r.condition_note ?? ""),
      estCost: String(r.est_cost ?? ""),
      estDuration: String(r.est_duration ?? ""),
      technicianName: String(r.technician_name ?? ""),
      status: String(r.status ?? ""),
      source: String(r.source ?? "whatsapp"),
      distanceM: Number(r.distance_m ?? 0),
      hasKupon: Boolean(String(r.kupon_path ?? "")),
      kuponSentAt: r.kupon_sent_at ? String(r.kupon_sent_at) : null,
      createdAt: String(r.created_at),
    })),
  });
}
