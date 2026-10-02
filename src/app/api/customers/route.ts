import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapCustomer } from "@/lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const tag = searchParams.get("tag")?.trim() ?? "";
  const stage = searchParams.get("stage")?.trim() ?? "";
  const cabang = searchParams.get("cabang")?.trim() ?? "";
  const consent = searchParams.get("consent")?.trim() ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(searchParams.get("pageSize") ?? 100) || 100));

  // 31 Agu 2026: JOIN devices → tampilkan nomor WA asal + cabang customer.
  let sql = `SELECT c.*, d.number AS device_number, d.store AS store, d.connection_type AS device_connection_type
             FROM customers c LEFT JOIN devices d ON d.id = c.device_id
             WHERE 1=1`;
  const params: (string | number)[] = [];

  if (q) {
    sql += ` AND (c.name LIKE ? OR c.phone LIKE ? OR c.wa LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (tag) {
    sql += ` AND c.tag = ?`;
    params.push(tag);
  }
  if (stage) {
    sql += ` AND c.stage = ?`;
    params.push(stage);
  }
  if (cabang) {
    if (cabang === "-tanpa-") sql += ` AND (d.store IS NULL OR d.store = '')`;
    else {
      sql += ` AND d.store = ?`;
      params.push(cabang);
    }
  }
  if (["unknown", "opted_in", "opted_out"].includes(consent)) {
    sql += ` AND c.broadcast_consent = ?`;
    params.push(consent);
  }

  const countSql = sql.replace(
    `SELECT c.*, d.number AS device_number, d.store AS store`,
    `SELECT COUNT(*) AS c`
  );
  const total = Number((db.prepare(countSql).get(...params) as { c: number }).c ?? 0);
  sql += ` ORDER BY c.last_activity IS NULL, c.last_activity DESC, c.total_spent DESC LIMIT ? OFFSET ?`;
  params.push(pageSize, (page - 1) * pageSize);

  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  const customers = rows.map(mapCustomer);

  const tags = db
    .prepare(`SELECT DISTINCT tag FROM customers WHERE tag IS NOT NULL ORDER BY tag`)
    .all() as { tag: string }[];

  const cabangs = db
    .prepare(`SELECT DISTINCT store FROM devices WHERE store != '' ORDER BY store`)
    .all() as { store: string }[];

  const stages = db
    .prepare(`SELECT DISTINCT stage FROM customers ORDER BY stage`)
    .all() as { stage: string }[];

  const consentRows = db
    .prepare(`SELECT broadcast_consent, COUNT(*) AS c FROM customers GROUP BY broadcast_consent`)
    .all() as { broadcast_consent: string; c: number }[];
  const consentCounts = { unknown: 0, optedIn: 0, optedOut: 0 };
  for (const row of consentRows) {
    if (row.broadcast_consent === "opted_in") consentCounts.optedIn = Number(row.c);
    else if (row.broadcast_consent === "opted_out") consentCounts.optedOut = Number(row.c);
    else consentCounts.unknown = Number(row.c);
  }

  return NextResponse.json({
    customers,
    tags: tags.map((t) => t.tag),
    cabangs: cabangs.map((c) => c.store),
    stages: stages.map((s) => s.stage),
    total,
    page,
    pageSize,
    consentCounts,
  });
}
