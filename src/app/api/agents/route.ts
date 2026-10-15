import { NextRequest, NextResponse } from "next/server";
import { requireAuth, hashPassword } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAgent } from "@/lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const rows = db.prepare(`SELECT * FROM agents`).all() as Record<string, unknown>[];
  const agents = rows.map(mapAgent);

  // enrich with live order stats
  const enriched = agents.map((a) => {
    const closed = db
      .prepare(`SELECT COUNT(*) AS c FROM orders WHERE assigned_agent_id = ? AND paid_at IS NOT NULL`)
      .get(a.id) as { c: number };
    const revenue = db
      .prepare(`SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE assigned_agent_id = ? AND paid_at IS NOT NULL`)
      .get(a.id) as { total: number };
    const unread = db
      .prepare(`SELECT COALESCE(SUM(unread), 0) AS c FROM conversations WHERE assigned_agent_id = ?`)
      .get(a.id) as { c: number };
    return {
      ...a,
      salesClosed: closed.c,
      revenue: revenue.total,
      unreadChats: unread.c,
    };
  });

  return NextResponse.json({ agents: enriched });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json()) as { name?: string; email?: string; role?: string; password?: string };
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!name || !email) {
    return NextResponse.json({ error: "Nama dan email wajib diisi" }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json({ error: "Password minimal 6 karakter (wajib untuk login agent)" }, { status: 400 });
  }
  const dup = db.prepare(`SELECT id FROM agents WHERE email = ?`).get(email);
  if (dup) {
    return NextResponse.json({ error: "Email sudah terdaftar sebagai agent" }, { status: 409 });
  }
  const id = `agent_${Math.random().toString(36).slice(2, 10)}`;
  db.prepare(
    `INSERT INTO agents (id, name, email, role, status, avatar, conversations_handled, sales_closed, joined_at, password_hash)
     VALUES (?, ?, ?, ?, 'offline', NULL, 0, 0, ?, ?)`
  ).run(id, name, email, body.role?.trim() || "agent", new Date().toISOString(), hashPassword(password));

  const row = db.prepare(`SELECT * FROM agents WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ agent: mapAgent(row) });
}