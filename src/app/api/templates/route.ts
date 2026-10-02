import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import type { Template } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_TEMPLATE_LENGTH = 500; // pesan pendek (aturan anti-ban broadcast)

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM templates ORDER BY updated_at DESC`).all() as Record<string, unknown>[];
  return NextResponse.json({
    templates: rows.map((r) => ({
      id: r.id,
      name: r.name,
      body: r.body,
      category: r.category,
      channel: r.channel,
      usedCount: r.used_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as Partial<Template> | null;

  const name = String(body?.name ?? "").trim();
  const text = String(body?.body ?? "").trim();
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

  const id = uid("tpl");
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO templates (id, name, body, category, channel, used_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(id, name, text, String(body?.category ?? "promo"), String(body?.channel ?? "whatsapp"), now, now);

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
