import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { checkAgentApiKey } from "@/lib/agent-api";

export const dynamic = "force-dynamic";

/** GET /api/agent/customers — daftar pelanggan (agent). Body safe, tanpa data sensitif. */
export async function GET(req: NextRequest) {
  initDb();
  if (!checkAgentApiKey(req.headers.get("x-api-key"), req.headers.get("x-agent-id"))) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "50") || 50, 1), 200);

  let sql = `SELECT id, name, phone, wa, email, tag, stage, total_spent, order_count, last_activity, source, created_at, broadcast_consent FROM customers WHERE 1=1`;
  const params: string[] = [];
  if (q) {
    sql += ` AND (name LIKE ? OR wa LIKE ? OR phone LIKE ? OR tag LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  sql += ` ORDER BY last_activity DESC LIMIT ?`;
  params.push(String(limit));

  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return NextResponse.json({ customers: rows });
}
