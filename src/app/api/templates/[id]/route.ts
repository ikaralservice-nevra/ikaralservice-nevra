import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import type { Template } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_TEMPLATE_LENGTH = 500;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const existing = db.prepare(`SELECT * FROM templates WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Template tidak ditemukan" }, { status: 404 });
  }

  const body = (await req.json().catch(() => null)) as Partial<Template> | null;
  const name = String(body?.name ?? existing.name ?? "").trim();
  const text = String(body?.body ?? existing.body ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "Nama template wajib diisi" }, { status: 400 });
  }
  if (!text) {
    return NextResponse.json({ error: "Isi pesan template wajib diisi" }, { status: 400 });
  }
  if (text.length > MAX_TEMPLATE_LENGTH) {
    return NextResponse.json(
      { error: `Template terlalu panjang (${text.length} karakter). Maksimal ${MAX_TEMPLATE_LENGTH} karakter.` },
      { status: 400 }
    );
  }

  db.prepare(
    `UPDATE templates SET name = ?, body = ?, category = ?, channel = ?, updated_at = ? WHERE id = ?`
  ).run(name, text, String(body?.category ?? existing.category ?? "promo"), String(body?.channel ?? existing.channel ?? "whatsapp"), new Date().toISOString(), id);

  const row = db.prepare(`SELECT * FROM templates WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({
    template: {
      id: row.id,
      name: row.name,
      body: row.body,
      category: row.category,
      channel: row.channel,
      usedCount: row.used_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  db.prepare(`DELETE FROM templates WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}
