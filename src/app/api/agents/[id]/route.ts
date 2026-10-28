import { NextRequest, NextResponse } from "next/server";
import { requireAuth, hashPassword } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAgent } from "@/lib/mappers";
import type { AgentRole, AgentStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

const ROLES: AgentRole[] = ["owner", "admin", "agent", "kasir", "teknisi"];
const STATUSES: AgentStatus[] = ["online", "offline", "busy"];

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json()) as {
    name?: string;
    email?: string;
    role?: string;
    status?: string;
    password?: string;
  };

  const existing = db.prepare(`SELECT * FROM agents WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Agent tidak ditemukan" }, { status: 404 });
  }

  const password = String(body.password ?? "");
  if (password && password.length < 6) {
    return NextResponse.json({ error: "Password minimal 6 karakter" }, { status: 400 });
  }

  const name = body.name?.trim() ?? String(existing.name);
  const email = String(body.email ?? existing.email).trim().toLowerCase();
  const role = ROLES.includes(body.role as AgentRole)
    ? (body.role as AgentRole)
    : String(existing.role);
  const status = STATUSES.includes(body.status as AgentStatus)
    ? (body.status as AgentStatus)
    : String(existing.status);

  if (!name || !email) {
    return NextResponse.json({ error: "Nama dan email wajib diisi" }, { status: 400 });
  }

  // Email ganda cek (kecuali dirinya sendiri)
  const dup = db.prepare(`SELECT id FROM agents WHERE email = ? AND id != ?`).get(email, id);
  if (dup) {
    return NextResponse.json({ error: "Email sudah terdaftar sebagai agent lain" }, { status: 409 });
  }

  db.prepare(
    `UPDATE agents SET name = ?, email = ?, role = ?, status = ? WHERE id = ?`
  ).run(name, email, role, status, id);

  // Password opsional saat edit — kosong = tetap pakai yang lama.
  if (password) {
    db.prepare(`UPDATE agents SET password_hash = ? WHERE id = ?`).run(hashPassword(password), id);
  }

  const row = db.prepare(`SELECT * FROM agents WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ agent: mapAgent(row) });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  const existing = db.prepare(`SELECT id FROM agents WHERE id = ?`).get(id);
  if (!existing) {
    return NextResponse.json({ error: "Agent tidak ditemukan" }, { status: 404 });
  }

  // Release conversations and orders assigned to this agent.
  db.prepare(`UPDATE conversations SET assigned_agent_id = NULL WHERE assigned_agent_id = ?`).run(id);
  db.prepare(`UPDATE orders SET assigned_agent_id = NULL WHERE assigned_agent_id = ?`).run(id);
  db.prepare(`DELETE FROM agents WHERE id = ?`).run(id);

  return NextResponse.json({ ok: true });
}