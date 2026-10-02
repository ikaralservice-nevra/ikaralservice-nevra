import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { normalizeWaNumber } from "@/lib/baileys-sockets";

export const dynamic = "force-dynamic";

const MAX_IMPORT = 20_000;

function uid() {
  return `cus_${Math.random().toString(36).slice(2, 10)}`;
}

function validWa(raw: string): string {
  const normalized = normalizeWaNumber(raw);
  return /^(62)(8\d{8,12})$/.test(normalized) ? normalized : "";
}

export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    contacts?: { name?: string; wa?: string; email?: string }[];
    consent?: "unknown" | "opted_in" | "opted_out";
    consentSource?: string;
  } | null;
  const contacts = Array.isArray(body?.contacts) ? body.contacts : [];
  if (!contacts.length) return NextResponse.json({ error: "Daftar kontak kosong" }, { status: 400 });
  if (contacts.length > MAX_IMPORT) {
    return NextResponse.json({ error: `Maksimal ${MAX_IMPORT.toLocaleString("id-ID")} kontak per import.` }, { status: 400 });
  }

  const consent = body?.consent && ["unknown", "opted_in", "opted_out"].includes(body.consent)
    ? body.consent
    : "unknown";
  const consentSource = String(body?.consentSource ?? "").trim().slice(0, 120);
  if (consent === "opted_in" && !consentSource) {
    return NextResponse.json({ error: "Sumber izin wajib diisi saat menandai kontak opted_in." }, { status: 400 });
  }
  const db = getDb();
  const seen = new Set<string>();
  const errors: { row: number; reason: string }[] = [];
  let created = 0;
  let updated = 0;
  let duplicates = 0;

  db.exec("BEGIN");
  try {
    const find = db.prepare(`SELECT id, name, email, broadcast_consent, broadcast_consent_at, broadcast_consent_source FROM customers WHERE wa = ?`);
    const insert = db.prepare(
      `INSERT INTO customers (id, name, phone, wa, email, tag, source, total_spent, order_count, last_activity, created_at, device_id, stage, broadcast_consent, broadcast_consent_at, broadcast_consent_source)
       VALUES (?, ?, ?, ?, ?, NULL, 'import', 0, 0, NULL, ?, '', 'baru', ?, ?, ?)`
    );
    const update = db.prepare(
      `UPDATE customers SET name = ?, phone = ?, email = ?, broadcast_consent = ?, broadcast_consent_at = ?, broadcast_consent_source = ?, updated_at = ? WHERE id = ?`
    );
    const now = new Date().toISOString();

    contacts.forEach((contact, index) => {
      const rowNumber = index + 1;
      const wa = validWa(String(contact?.wa ?? ""));
      const name = String(contact?.name ?? "").trim().slice(0, 120);
      if (!wa) {
        errors.push({ row: rowNumber, reason: "Nomor WhatsApp tidak valid" });
        return;
      }
      if (!name) {
        errors.push({ row: rowNumber, reason: "Nama kontak kosong" });
        return;
      }
      if (seen.has(wa)) {
        duplicates++;
        return;
      }
      seen.add(wa);
      const existing = find.get(wa) as {
        id: string;
        name: string;
        email: string | null;
        broadcast_consent: string;
        broadcast_consent_at: string | null;
        broadcast_consent_source: string;
      } | undefined;
      // Import tidak boleh menurunkan opt-in yang sudah tercatat. Consent
      // unknown juga tidak menghapus opt-out yang sudah diberikan customer.
      const currentConsent = existing?.broadcast_consent ?? "unknown";
      const consentWasProvided = consent !== "unknown";
      const nextConsent = consent === "unknown"
        ? (["opted_in", "opted_out"].includes(currentConsent) ? currentConsent : "unknown")
        : consent;
      const nextConsentAt = consentWasProvided
        ? (nextConsent === "unknown" ? null : now)
        : (existing?.broadcast_consent_at ?? null);
      if (existing) {
        update.run(
          name,
          `0${wa.slice(2)}`,
          String(contact?.email ?? existing.email ?? "").trim() || null,
          nextConsent,
          nextConsentAt,
          consentWasProvided ? consentSource : (existing?.broadcast_consent_source ?? ""),
          now,
          existing.id
        );
        updated++;
      } else {
        insert.run(
          uid(),
          name,
          `0${wa.slice(2)}`,
          wa,
          String(contact?.email ?? "").trim() || null,
          now,
          nextConsent,
          nextConsentAt,
          consent === "unknown" ? "" : consentSource
        );
        created++;
      }
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    return NextResponse.json({ error: `Import gagal: ${(error as Error).message}` }, { status: 400 });
  }

  return NextResponse.json({
    imported: created + updated,
    created,
    updated,
    duplicates,
    invalid: errors.length,
    errors: errors.slice(0, 50),
  });
}