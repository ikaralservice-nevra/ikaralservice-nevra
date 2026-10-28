import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/home-service — permintaan home service (hanya dicatat & dikonfirmasi
 *  teknisi; iKiko TIDAK boleh menjanjikan jadwal/harga). */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  let sql = `SELECT * FROM home_service_requests WHERE 1=1`;
  const params: (string | number)[] = [];
  if (q) {
    sql += ` AND (code LIKE ? OR customer_name LIKE ? OR address LIKE ? OR brand LIKE ? OR model LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY created_at DESC LIMIT 300`;
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return NextResponse.json({
    homeService: rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      agentName: String(r.agent_id) === "aia_ikiko_cs" ? "iKiko" : String(r.agent_name ?? ""),
      customerName: String(r.customer_name ?? ""),
      phone: String(r.phone ?? ""),
      address: String(r.address ?? ""),
      brand: String(r.brand ?? ""),
      model: String(r.model ?? ""),
      complaint: String(r.complaint ?? ""),
      conditionNote: String(r.condition_note ?? ""),
      technicianName: String(r.technician_name ?? ""),
      status: String(r.status ?? "baru"),
      distanceM: Number(r.distance_m ?? 0),
      createdAt: String(r.created_at),
    })),
  });
}
