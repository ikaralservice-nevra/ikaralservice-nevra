import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// Eksperimen 01 Nov 2026: paksa server WhatsApp kirim roster kontak penuh
// via resyncAppState (initial sync) — aman, tidak menghapus kredensial.
// Event contacts.upsert akan terbit dan listener di baileys-sockets.ts
// menyimpannya ke wa_contacts.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json({ error: "Hanya owner/admin" }, { status: 403 });
  }
  const { id } = await params;
  const waGlobal = globalThis as unknown as {
    __waSockets?: Map<string, { resyncAppState?: (collections: string[], isInitialSync: boolean) => Promise<void> }>;
  };
  const sock = waGlobal.__waSockets?.get(id);
  if (!sock || typeof sock.resyncAppState !== "function") {
    return NextResponse.json({ error: "Socket tidak aktif untuk device ini" }, { status: 409 });
  }
  try {
    const before = (getDb().prepare(`SELECT COUNT(*) AS c FROM wa_contacts WHERE device_id = ?`).get(id) as { c: number }).c;
    await sock.resyncAppState(
      ["critical_block", "critical_unblock_low", "regular_high", "regular_low", "regular"],
      true
    );
    // Beri waktu server WA mengirim roster + listener menyimpan.
    await new Promise((r) => setTimeout(r, 15000));
    const after = (getDb().prepare(`SELECT COUNT(*) AS c FROM wa_contacts WHERE device_id = ?`).get(id) as { c: number }).c;
    return NextResponse.json({ ok: true, before, after, added: after - before });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

// GET hanya untuk owner/admin (kontak pelanggan sensitif).
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json({ error: "Hanya owner/admin" }, { status: 403 });
  }
  const db = getDb();
  const { id } = await params;

  const device = db.prepare(`SELECT id, name, number, status, paired, store FROM devices WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!device) return NextResponse.json({ error: "Perangkat tidak ditemukan" }, { status: 404 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 0) || 0, 50000);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? 0) || 0, 0);

  let rows: { jid: string; name: string; notify: string; saved: number; last_seen_at: string }[];
  if (q) {
    rows = db
      .prepare(
        `SELECT jid, name, notify, saved, last_seen_at FROM wa_contacts
         WHERE device_id = ? AND (lower(name) LIKE ? OR jid LIKE ?)
         ORDER BY lower(name) ASC, jid ASC LIMIT ? OFFSET ?`
      )
      .all(id, `%${q}%`, `%${q}%`, limit || 5000, offset) as typeof rows;
  } else {
    rows = db
      .prepare(
        `SELECT jid, name, notify, saved, last_seen_at FROM wa_contacts
         WHERE device_id = ? ORDER BY lower(name) ASC, jid ASC ${limit ? "LIMIT ? OFFSET ?" : ""}`
      )
      .all(...(limit ? [id, limit, offset] : [id])) as typeof rows;
  }

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM wa_contacts WHERE device_id = ?`).get(id) as { c: number }).c;
  const syncedAt = (db.prepare(`SELECT MAX(last_seen_at) AS t FROM wa_contacts WHERE device_id = ?`).get(id) as { t: string | null }).t;

  return NextResponse.json({
    device,
    total,
    returned: rows.length,
    syncedAt,
    contacts: rows.map((r) => ({
      jid: r.jid,
      number: r.jid.replace(/@.*$/, ""),
      name: r.name,
      notify: r.notify,
      saved: Number(r.saved) === 1,
      lastSeenAt: r.last_seen_at,
    })),
  });
}
