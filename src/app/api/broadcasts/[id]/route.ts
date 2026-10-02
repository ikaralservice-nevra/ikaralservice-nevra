import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapBroadcast } from "@/lib/mappers";
import type { Broadcast } from "@/lib/types";
import { getActiveSocketDeviceId } from "@/lib/baileys-sockets";
import {
  BROADCAST_ANTI_BAN,
  checkAntiBanQuota,
  runBroadcastJob,
} from "@/lib/broadcast-engine";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json()) as Partial<Broadcast>;

  const existing = db.prepare(`SELECT * FROM broadcasts WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Broadcast tidak ditemukan" }, { status: 404 });
  }

  const title = body.title?.trim() ?? String(existing.title);
  const broadcastBody = body.body ?? String(existing.body);
  const channel = body.channel ?? String(existing.channel);
  if (channel !== "whatsapp") {
    return NextResponse.json({ error: "Broadcast saat ini hanya tersedia untuk WhatsApp." }, { status: 400 });
  }
  const requestedStatus = body.status ?? String(existing.status);
  const audienceCount = body.audienceCount ?? Number(existing.audience_count);
  const deviceId = (body.deviceId as string) || String(existing.device_id || "");

  let finalStatus = requestedStatus;
  let finalSentCount = body.sentCount ?? Number(existing.sent_count);
  let finalDeviceId = deviceId;

  // ── KIRIM NYATA: status diminta "sent" → jalankan engine broadcast ──
  if (requestedStatus === "sent") {
    // Pesan wajib pendek sebagai guardrail.
    if (String(broadcastBody ?? "").trim().length > BROADCAST_ANTI_BAN.MAX_LENGTH) {
      return NextResponse.json(
        { error: `Pesan terlalu panjang. Maksimal ${BROADCAST_ANTI_BAN.MAX_LENGTH} karakter (guardrail pengiriman).` },
        { status: 400 }
      );
    }

    // Satu device hanya boleh mengirim satu broadcast pada satu waktu.
    const active = db
      .prepare(`SELECT id FROM broadcasts WHERE status = 'sending' AND id != ? LIMIT 1`)
      .get(id) as { id: string } | undefined;
    if (active) {
      return NextResponse.json(
        { error: `Broadcast lain (${active.id}) sedang mengirim. Tunggu sampai selesai.` },
        { status: 409 }
      );
    }

    // Pilih device: dari broadcast, socket aktif, atau device connected di DB.
    let sendDeviceId = finalDeviceId;
    if (!sendDeviceId) sendDeviceId = getActiveSocketDeviceId() ?? "";
    if (!sendDeviceId) {
      const dev = db
        .prepare(`SELECT id FROM devices WHERE status = 'connected' AND paired = 1 LIMIT 1`)
        .get() as { id: string } | undefined;
      if (dev) sendDeviceId = dev.id;
    }

    if (!sendDeviceId) {
      finalStatus = "failed"; // tidak ada WA tersambung
      finalSentCount = 0;
    } else {
      finalDeviceId = sendDeviceId;
      // Cek kuota guardrail sebelum mulai.
      const quotaError = checkAntiBanQuota(db, sendDeviceId);
      if (quotaError) {
        return NextResponse.json({ error: quotaError }, { status: 429 });
      }

      const recipientSummary = db
        .prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending FROM broadcast_recipients WHERE broadcast_id = ?`)
        .get(id) as { total: number; pending: number | null };
      if (Number(recipientSummary.total) === 0) {
        return NextResponse.json(
          { error: "Broadcast ini belum memiliki snapshot audience. Buat ulang draft dan pilih kontak opted-in." },
          { status: 422 }
        );
      } else if (Number(recipientSummary.pending ?? 0) === 0) {
        finalStatus = "sent";
        finalSentCount = Number(existing.sent_count ?? 0);
      } else {
        finalStatus = "sending";
        finalSentCount = existing.status === "paused" ? Number(existing.sent_count ?? 0) : 0;
        db.prepare(
          `UPDATE broadcasts SET status = 'sending', sent_count = ?, device_id = ? WHERE id = ?`
        ).run(existing.status === "paused" ? Number(existing.sent_count ?? 0) : 0, sendDeviceId, id);
        // Background job — respon API langsung, progres tampil via GET.
        void runBroadcastJob(id);
      }
    }
  }

  db.prepare(
    `UPDATE broadcasts SET title = ?, body = ?, channel = ?, status = ?, audience_count = ?, sent_count = ?, device_id = ? WHERE id = ?`
  ).run(title, broadcastBody, channel, finalStatus, audienceCount, finalSentCount, finalDeviceId, id);

  const row = db.prepare(`SELECT * FROM broadcasts WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ broadcast: mapBroadcast(row) });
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
  db.prepare(`DELETE FROM broadcast_recipients WHERE broadcast_id = ?`).run(id);
  db.prepare(`DELETE FROM broadcasts WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}
