import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapMessage } from "@/lib/mappers";
import { sendTextMessage, normalizeWaNumber } from "@/lib/baileys-sockets";
import { sendInstagramTextViaIGToken } from "@/lib/meta-api";

export const dynamic = "force-dynamic";

// FIX 23 Agu 2026 (F0 — perintah Kapten): balasan manual dari dashboard inbox
// sebelumnya HANYA disimpan ke DB dan TIDAK pernah terkirim ke WhatsApp.
// Sekarang: kirim dulu via socket Baileys (device percakapan), baru simpan.
// Kalau WA tidak terhubung → 502, pesan TIDAK dicatat sebagai terkirim.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req, { agentWrite: true });
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json()) as { body?: string };

  if (!body.body?.trim()) {
    return NextResponse.json({ error: "Pesan tidak boleh kosong" }, { status: 400 });
  }

  const conversation = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!conversation) {
    return NextResponse.json({ error: "Conversation tidak ditemukan" }, { status: 404 });
  }

  const customer = db
    .prepare(`SELECT wa FROM customers WHERE id = ?`)
    .get(String(conversation.customer_id)) as { wa?: string } | undefined;
  const deviceId = String(conversation.device_id ?? "");
  const waRaw = String(customer?.wa ?? "");

  // ── CABANG INSTAGRAM: percakapan IG dikirim via Graph API, bukan Baileys ──
  const deviceRow = deviceId
    ? (db.prepare(`SELECT connection_type FROM devices WHERE id = ?`).get(deviceId) as
        | { connection_type?: string | null }
        | undefined)
    : undefined;
  if (deviceRow?.connection_type === "instagram") {
    if (!waRaw) {
      return NextResponse.json(
        { error: "IGSID pelanggan tidak ditemukan — pesan tidak terkirim" },
        { status: 400 }
      );
    }
    let sentIg = false;
    try {
      sentIg = await sendInstagramTextViaIGToken(waRaw, body.body.trim());
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal kirim ke Instagram" },
        { status: 502 }
      );
    }
    if (!sentIg) {
      return NextResponse.json(
        { error: "Instagram tidak merespon — pesan belum terkirim." },
        { status: 502 }
      );
    }

    const nowIg = new Date().toISOString();
    const msgIdIg = `msg_${Math.random().toString(36).slice(2, 10)}`;
    db.prepare(
      `INSERT INTO messages (id, conversation_id, direction, body, sender, kind, created_at, agent_id, device_id)
       VALUES (?, ?, 'out', ?, 'ikaral_appleservicepalu', 'text', ?, NULL, ?)`
    ).run(msgIdIg, id, body.body.trim(), nowIg, deviceId);
    db.prepare(
      `UPDATE conversations SET last_message = ?, last_message_at = ?, status = 'replied', handoff = 0 WHERE id = ?`
    ).run(body.body.trim(), nowIg, id);
    const rowIg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgIdIg) as Record<string, unknown>;
    return NextResponse.json({ message: mapMessage(rowIg) });
  }

  // Resolve jid tujuan dari nomor WA pelanggan (format 62xxx@s.whatsapp.net).
  let jid = "";
  if (waRaw) {
    if (waRaw.includes("@")) {
      jid = waRaw;
    } else {
      const norm = normalizeWaNumber(waRaw);
      if (norm) jid = `${norm}@s.whatsapp.net`;
    }
  }

  if (!deviceId || !jid) {
    return NextResponse.json(
      { error: "Nomor WhatsApp pelanggan / device tidak ditemukan — pesan tidak terkirim" },
      { status: 400 }
    );
  }

  // KIRIM NYATA via socket Baileys (device percakapan).
  const sent = await sendTextMessage(deviceId, jid, body.body.trim());
  if (!sent) {
    return NextResponse.json(
      { error: "WA tidak terhubung (device offline) — pesan belum terkirim. Cek Perangkat / Kanal." },
      { status: 502 }
    );
  }

  const now = new Date().toISOString();
  const msgId = `msg_${Math.random().toString(36).slice(2, 10)}`;

  db.prepare(
    `INSERT INTO messages (id, conversation_id, direction, body, sender, kind, created_at, agent_id, device_id)
     VALUES (?, ?, 'out', ?, 'iKARAL Agent', 'text', ?, NULL, ?)`
  ).run(msgId, id, body.body.trim(), now, deviceId);

  db.prepare(
    `UPDATE conversations SET last_message = ?, last_message_at = ?, status = 'replied', handoff = 0 WHERE id = ?`
  ).run(body.body.trim(), now, id);

  const row = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId) as Record<string, unknown>;
  return NextResponse.json({ message: mapMessage(row) });
}