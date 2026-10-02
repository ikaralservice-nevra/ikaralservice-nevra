import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// 31 Agu 2026: CRM — catatan/timeline per customer (mini-CRM).

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const rows = db
    .prepare(`SELECT * FROM customer_notes WHERE customer_id = ? ORDER BY created_at DESC`)
    .all(id) as Record<string, unknown>[];
  return NextResponse.json({
    notes: rows.map((r) => ({
      id: String(r.id),
      note: String(r.note),
      author: String(r.author || ""),
      createdAt: String(r.created_at),
    })),
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { note?: string; author?: string } | null;
  const note = String(body?.note ?? "").trim();
  if (!note) return NextResponse.json({ error: "Catatan tidak boleh kosong" }, { status: 400 });

  const existing = db.prepare(`SELECT id FROM customers WHERE id = ?`).get(id);
  if (!existing) return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });

  const nid = `cnote_${Math.random().toString(36).slice(2, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO customer_notes (id, customer_id, note, author, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(nid, id, note.slice(0, 2000), String(body?.author ?? "").slice(0, 80), now);
  // Sentuh last_activity agar customer naik ke atas daftar.
  db.prepare(`UPDATE customers SET last_activity = ?, updated_at = ? WHERE id = ?`).run(now, now, id);

  return NextResponse.json({
    note: { id: nid, note, author: String(body?.author ?? ""), createdAt: now },
  });
}
