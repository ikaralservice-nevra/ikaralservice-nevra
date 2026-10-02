import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapCustomer } from "@/lib/mappers";
import type { Customer } from "@/lib/types";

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
  const body = (await req.json()) as Partial<Customer>;

  const existing = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
  }

  const name = body.name?.trim() ?? String(existing.name);
  const tag = body.tag === undefined ? (existing.tag as string | null) : body.tag;
  const email = body.email === undefined ? (existing.email as string | null) : body.email;
  // F2 (23 Agu): alamat pengiriman, kota, catatan internal.
  const address = body.address === undefined ? String(existing.address ?? "") : String(body.address ?? "");
  const city = body.city === undefined ? String(existing.city ?? "") : String(body.city ?? "");
  const notes = body.notes === undefined ? String(existing.notes ?? "") : String(body.notes ?? "");
  // 31 Agu 2026: CRM — stage pipeline bisa diubah manual (baru/pelanggan/loyal).
  const stageRaw = body.stage === undefined ? String(existing.stage ?? "baru") : String(body.stage ?? "baru");
  const stage = ["baru", "pelanggan", "loyal"].includes(stageRaw) ? stageRaw : "baru";
  const consentRaw = body.broadcastConsent === undefined
    ? String(existing.broadcast_consent ?? "unknown")
    : String(body.broadcastConsent);
  const broadcastConsent = ["unknown", "opted_in", "opted_out"].includes(consentRaw)
    ? consentRaw
    : "unknown";
  const consentChanged = body.broadcastConsent !== undefined && broadcastConsent !== String(existing.broadcast_consent ?? "unknown");
  const consentAt = consentChanged || body.broadcastConsent !== undefined
    ? (broadcastConsent === "unknown" ? null : new Date().toISOString())
    : (existing.broadcast_consent_at as string | null);
  const consentSource = body.broadcastConsentSource === undefined
    ? String(existing.broadcast_consent_source ?? "")
    : String(body.broadcastConsentSource ?? "").slice(0, 120);
  if (broadcastConsent === "opted_in" && !consentSource.trim()) {
    return NextResponse.json({ error: "Sumber izin wajib diisi saat mengaktifkan broadcast." }, { status: 400 });
  }

  db.prepare(`UPDATE customers SET name = ?, tag = ?, email = ?, address = ?, city = ?, notes = ?, stage = ?, broadcast_consent = ?, broadcast_consent_at = ?, broadcast_consent_source = ?, updated_at = ? WHERE id = ?`).run(
    name,
    tag,
    email,
    address,
    city,
    notes,
    stage,
    broadcastConsent,
    consentAt,
    consentSource,
    new Date().toISOString(),
    id
  );

  const row = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ customer: mapCustomer(row) });
}