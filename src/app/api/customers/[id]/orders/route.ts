import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapOrder } from "@/lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const db = getDb();
  const customer = db.prepare(`SELECT id FROM customers WHERE id = ?`).get(id);
  if (!customer) return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
  const rows = db
    .prepare(
      `SELECT o.*, c.name AS customer_name, c.phone AS phone
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.customer_id = ? ORDER BY o.created_at DESC LIMIT 200`
    )
    .all(id) as Record<string, unknown>[];
  return NextResponse.json({ orders: rows.map(mapOrder) });
}