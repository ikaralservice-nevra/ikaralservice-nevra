import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapConversation, mapMessage } from "@/lib/mappers";

export const dynamic = "force-dynamic";

const STATUSES = ["unread", "read", "replied", "resolved"];

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  const convoRow = db
    .prepare(
      `SELECT conv.*, d.name AS device_name, d.number AS device_number, d.store AS device_store,
              d.connection_type AS device_connection_type,
              c.name AS customer_name, c.phone AS phone, c.wa AS wa,
              ls.score AS lead_score
       FROM conversations conv
       JOIN customers c ON c.id = conv.customer_id
       LEFT JOIN devices d ON d.id = conv.device_id
       LEFT JOIN lead_scores ls ON ls.customer_id = c.id
       WHERE conv.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!convoRow) {
    return NextResponse.json({ error: "Conversation tidak ditemukan" }, { status: 404 });
  }

  const messageRows = db
    .prepare(`SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC`)
    .all(id) as Record<string, unknown>[];

  return NextResponse.json({
    conversation: mapConversation(convoRow),
    messages: messageRows.map(mapMessage),
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req, { agentWrite: true });
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json()) as { status?: string; handoff?: boolean };

  const existing = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Conversation tidak ditemukan" }, { status: 404 });
  }

  const status = body.status ?? String(existing.status);
  if (!STATUSES.includes(status)) {
    return NextResponse.json({ error: "Status tidak valid" }, { status: 400 });
  }

  db.prepare(`UPDATE conversations SET status = ? WHERE id = ?`).run(status, id);

  // 15 Okt 2026 (perintah Kapten): handoff bisa dibatalkan/dinyalakan dari UI.
  // Sebelumnya handoff hanya bisa aktif dan tidak ada kontrol untuk mengembalikannya.
  if (typeof body.handoff === "boolean") {
    db.prepare(`UPDATE conversations SET handoff = ? WHERE id = ?`).run(body.handoff ? 1 : 0, id);
  }

  const convoRow = db
    .prepare(
      `SELECT conv.*, d.name AS device_name, d.number AS device_number, d.store AS device_store,
              c.name AS customer_name, c.phone AS phone, c.wa AS wa
       FROM conversations conv
       JOIN customers c ON c.id = conv.customer_id
       LEFT JOIN devices d ON d.id = conv.device_id
       WHERE conv.id = ?`
    )
    .get(id) as Record<string, unknown>;

  return NextResponse.json({ conversation: mapConversation(convoRow) });
}
