import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapDevice } from "@/lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM devices ORDER BY status = 'connected' DESC`).all() as Record<string, unknown>[];
  return NextResponse.json({ devices: rows.map(mapDevice) });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as { name?: string; number?: string } | null;
  const name = body?.name?.trim();
  const number = body?.number?.trim();
  if (!name || !number) {
    return NextResponse.json({ error: "Nama dan nomor WA wajib diisi" }, { status: 400 });
  }
  const id = `dev_${Math.random().toString(36).slice(2, 10)}`;
  db.prepare(
    `INSERT INTO devices (id, name, number, status, battery, last_seen, connection_type)
     VALUES (?, ?, ?, 'disconnected', 100, ?, 'qr')`
  ).run(id, name, number, new Date().toISOString());
  const row = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ device: mapDevice(row) });
}