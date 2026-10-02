import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapDevice } from "@/lib/mappers";
import { encryptSecret, decryptSecret } from "@/lib/wa";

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
  const body = (await req.json().catch(() => null)) as {
    name?: string;
    number?: string;
    connectionType?: string;
    wabaId?: string;
    phoneNumberId?: string;
    token?: string;
    verifyToken?: string;
    webhookVerified?: boolean;
    agentIds?: string[];
    aiPaused?: boolean;
  } | null;

  const existing = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Perangkat tidak ditemukan" }, { status: 404 });
  }

  const name = body?.name?.trim() ?? String(existing.name);
  const number = body?.number?.trim() ?? String(existing.number);
  const connectionType = body?.connectionType ?? String(existing.connection_type ?? "qr");
  const wabaId = body?.wabaId ?? String(existing.waba_id ?? "");
  const phoneNumberId = body?.phoneNumberId ?? String(existing.phone_number_id ?? "");
  const verifyToken = body?.verifyToken ?? String(existing.verify_token ?? "");
  const webhookVerified = body?.webhookVerified === undefined
    ? Number(existing.webhook_verified ?? 0) === 1
    : body.webhookVerified;
  const agentIds = body?.agentIds === undefined
    ? String(existing.agent_ids ?? "[]")
    : JSON.stringify(body.agentIds);
  // Tombol pause AI per nomor (21 Agu 2026).
  const aiPaused = body?.aiPaused === undefined
    ? Number(existing.ai_paused ?? 0) === 1
    : body.aiPaused;

  // Token is sensitive — only overwrite when provided.
  let tokenEnc = String(existing.token_enc ?? "");
  if (body?.token !== undefined) {
    tokenEnc = body.token ? encryptSecret(body.token) : "";
  }

  db.prepare(
    `UPDATE devices SET name = ?, number = ?, connection_type = ?, waba_id = ?, phone_number_id = ?, token_enc = ?, verify_token = ?, webhook_verified = ?, agent_ids = ?, ai_paused = ? WHERE id = ?`
  ).run(
    name,
    number,
    connectionType,
    wabaId,
    phoneNumberId,
    tokenEnc,
    verifyToken,
    webhookVerified ? 1 : 0,
    agentIds,
    aiPaused ? 1 : 0,
    id
  );

  const row = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ device: mapDevice(row) });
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
  // Do not leak token — clear it explicitly on delete (defensive).
  const existing = db.prepare(`SELECT id FROM devices WHERE id = ?`).get(id);
  if (!existing) {
    return NextResponse.json({ error: "Perangkat tidak ditemukan" }, { status: 404 });
  }
  db.prepare(`DELETE FROM wa_connection_logs WHERE device_id = ?`).run(id);
  db.prepare(`DELETE FROM devices WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}