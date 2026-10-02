import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapBroadcast } from "@/lib/mappers";
import type { Broadcast } from "@/lib/types";
import { BROADCAST_ANTI_BAN } from "@/lib/broadcast-engine";
import { normalizeWaNumber } from "@/lib/baileys-sockets";

export const dynamic = "force-dynamic";

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM broadcasts ORDER BY created_at DESC`).all() as Record<string, unknown>[];
  return NextResponse.json({ broadcasts: rows.map(mapBroadcast) });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json()) as Partial<Broadcast>;

  if (!body.title?.trim()) {
    return NextResponse.json({ error: "Judul broadcast wajib diisi" }, { status: 400 });
  }
  if (body.channel && body.channel !== "whatsapp") {
    return NextResponse.json({ error: "Broadcast saat ini hanya tersedia untuk WhatsApp." }, { status: 400 });
  }

  // Template opsional: kalau templateId diberikan, ambil isinya dari daftar template.
  const templateId = String(body.templateId ?? "").trim();
  let rawBody = String(body.body ?? "").trim();
  if (templateId) {
    const tpl = db.prepare(`SELECT * FROM templates WHERE id = ?`).get(templateId) as
      | { id: string; body: string }
      | undefined;
    if (!tpl) {
      return NextResponse.json({ error: "Template tidak ditemukan" }, { status: 400 });
    }
    // Isi dari template menang; body manual (kalau ada) menimpa.
    rawBody = String(body.body ?? "").trim() || tpl.body;
    // Naikkan hitungan pemakaian template.
    db.prepare(`UPDATE templates SET used_count = used_count + 1 WHERE id = ?`).run(templateId);
  }

  // Guardrail: pesan wajib pendek (maksimal 500 karakter).
  if (!rawBody) {
    return NextResponse.json({ error: "Isi pesan wajib diisi" }, { status: 400 });
  }
  if (rawBody.length > BROADCAST_ANTI_BAN.MAX_LENGTH) {
    return NextResponse.json(
      { error: `Pesan terlalu panjang (${rawBody.length} karakter). Maksimal ${BROADCAST_ANTI_BAN.MAX_LENGTH} karakter — buat pesan pendek.` },
      { status: 400 }
    );
  }

  const finalBody = rawBody;

  // 02 Sep 2026: broadcast terjadwal — isi scheduledAt untuk kirim otomatis
  // oleh scheduler. Tanpa scheduledAt → draft (kirim manual via PATCH).
  const scheduledAtRaw = String(body.scheduledAt ?? "").trim();
  let scheduledAt: string | null = null;
  if (scheduledAtRaw) {
    const d = new Date(scheduledAtRaw);
    if (Number.isNaN(d.getTime())) {
      return NextResponse.json(
        { error: "Format jadwal (scheduledAt) tidak valid" },
        { status: 400 }
      );
    }
    scheduledAt = d.toISOString();
  }
  const initialStatus = scheduledAt ? "scheduled" : "draft";

  const audienceMode = body.audienceMode === "all_opted_in" ? "all_opted_in" : "selected";
  const rawAudienceLimit = Number(body.audienceLimit ?? 0);
  const audienceLimit = rawAudienceLimit > 0 ? Math.min(20_000, Math.floor(rawAudienceLimit)) : null;
  const customerIds = Array.isArray((body as { customerIds?: unknown }).customerIds)
    ? [...new Set(((body as { customerIds?: unknown[] }).customerIds ?? []).map((id) => String(id).trim()).filter(Boolean))]
    : [];
  const recipientRows: { customerId: string; wa: string }[] = [];

  if (audienceMode === "all_opted_in") {
    const limitSql = audienceLimit ? ` LIMIT ${audienceLimit}` : "";
    const eligible = db
      .prepare(`SELECT id, wa FROM customers WHERE broadcast_consent = 'opted_in' AND wa IS NOT NULL AND wa != '' ORDER BY last_activity IS NULL, last_activity DESC, total_spent DESC${limitSql}`)
      .all() as { id: string; wa: string }[];
    for (const customer of eligible) {
      const wa = normalizeWaNumber(String(customer.wa));
      if (/^628\d{8,12}$/.test(wa)) recipientRows.push({ customerId: String(customer.id), wa });
    }
  } else {
    if (!customerIds.length) {
      return NextResponse.json({ error: "Pilih minimal satu kontak yang sudah memiliki izin broadcast." }, { status: 400 });
    }
    // Pecah query agar pemilihan manual tetap aman ketika banyak halaman
    // dipilih; SQLite memiliki batas jumlah parameter per statement.
    const selected: { id: string; wa: string }[] = [];
    for (let offset = 0; offset < customerIds.length; offset += 500) {
      const chunk = customerIds.slice(offset, offset + 500);
      const placeholders = chunk.map(() => "?").join(",");
      selected.push(
        ...(db
          .prepare(`SELECT id, wa FROM customers WHERE id IN (${placeholders}) AND broadcast_consent = 'opted_in' AND wa IS NOT NULL AND wa != ''`)
          .all(...chunk) as { id: string; wa: string }[])
      );
    }
    for (const customer of selected.slice(0, audienceLimit ?? selected.length)) {
      const wa = normalizeWaNumber(String(customer.wa));
      if (/^628\d{8,12}$/.test(wa)) recipientRows.push({ customerId: String(customer.id), wa });
    }
  }

  if (!recipientRows.length) {
    return NextResponse.json({ error: "Tidak ada kontak eligible. Pastikan nomor valid dan consent = opted_in." }, { status: 400 });
  }

  const id = uid("bc");

  // Device pengirim: dari body, atau device connected pertama (multi-nomor).
  let deviceId = String(body.deviceId ?? "").trim();
  if (!deviceId) {
    const dev = db
      .prepare(`SELECT id FROM devices WHERE status = 'connected' AND paired = 1 LIMIT 1`)
      .get() as { id: string } | undefined;
    deviceId = dev ? dev.id : "";
  }

  db.prepare(
    `INSERT INTO broadcasts (id, title, body, channel, audience_count, sent_count, status, scheduled_at, template_id, created_at, device_id, audience_mode, audience_limit)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    body.title.trim(),
    finalBody,
    body.channel || "whatsapp",
    recipientRows.length,
    initialStatus,
    scheduledAt,
    templateId,
    new Date().toISOString(),
    deviceId,
    audienceMode,
    audienceLimit
  );

  const insertRecipient = db.prepare(
    `INSERT INTO broadcast_recipients (id, broadcast_id, customer_id, wa_number, status, error, sent_at) VALUES (?, ?, ?, ?, 'pending', '', NULL)`
  );
  for (const recipient of recipientRows) {
    insertRecipient.run(uid("bcr"), id, recipient.customerId, recipient.wa);
  }

  const row = db.prepare(`SELECT * FROM broadcasts WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ broadcast: mapBroadcast(row) });
}
