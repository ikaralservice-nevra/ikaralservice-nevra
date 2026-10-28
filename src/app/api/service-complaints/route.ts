import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/service-complaints — laman komplain (service / pembelian aksesoris). */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  let sql = `SELECT * FROM service_complaints WHERE 1=1`;
  const params: (string | number)[] = [];
  if (q) {
    sql += ` AND (code LIKE ? OR customer_name LIKE ? OR complaint LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY created_at DESC LIMIT 300`;
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return NextResponse.json({
    complaints: rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      agentName: String(r.agent_name ?? "iKiko"),
      customerName: String(r.customer_name ?? ""),
      phone: String(r.phone ?? ""),
      kind: String(r.kind ?? "service"),
      itemName: String(r.item_name ?? ""),
      complaint: String(r.complaint ?? ""),
      warrantyStatus: String(r.warranty_status ?? "unknown"),
      status: String(r.status ?? "baru"),
      resolution: String(r.resolution ?? ""),
      createdAt: String(r.created_at),
    })),
  });
}

/** POST — owner/admin saja (kasir/teknisi ditolak otomatis oleh requireAuth). */
export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as Record<string, string> | null;
  if (!body?.customer_name) {
    return NextResponse.json({ error: "customer_name wajib diisi" }, { status: 400 });
  }
  const now = new Date().toISOString();
  const id = `cmp_${Math.random().toString(36).slice(2, 10)}`;
  const year = new Date().getFullYear();
  const month = String(new Date().getMonth() + 1).padStart(2, "0");
  const cnt = (db.prepare(`SELECT COUNT(*) AS c FROM service_complaints WHERE code LIKE ?`).get(`CMP-${year}${month}-%`) as { c: number }).c;
  const code = `CMP-${year}${month}-${String(cnt + 1).padStart(4, "0")}`;
  db.prepare(
    `INSERT INTO service_complaints (id, code, customer_id, customer_name, phone, agent_id, agent_name, kind, item_name, complaint, warranty_status, status, resolution, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'baru', '', ?, ?)`
  ).run(
    id,
    code,
    String(body.customer_id ?? ""),
    String(body.customer_name ?? ""),
    String(body.phone ?? ""),
    String(body.agent_id ?? __auth.userId),
    String(body.agent_name ?? ""),
    String(body.kind ?? "service"),
    String(body.item_name ?? ""),
    String(body.complaint ?? ""),
    String(body.warranty_status ?? "unknown"),
    now,
    now
  );
  return NextResponse.json({ ok: true, id, code });
}
