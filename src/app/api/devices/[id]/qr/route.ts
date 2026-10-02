import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { getCachedQr } from "@/lib/wa";
import { startQrSession, stopSession } from "@/lib/baileys-sockets";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const __auth = requireAuth(_req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  const device = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!device) {
    return NextResponse.json({ error: "Perangkat tidak ditemukan" }, { status: 404 });
  }

  // Poll cached QR.
  const cached = getCachedQr(id);
  if (cached) {
    return NextResponse.json({ qr: cached, status: "connecting" });
  }

  // If not connected/pairing, start a new session.
  if (String(device.status) !== "connected") {
    try {
      await startQrSession(id);
    } catch (e) {
      return NextResponse.json(
        { error: (e as Error).message || "Gagal memulai sesi QR" },
        { status: 500 }
      );
    }
  }

  const fresh = getCachedQr(id);
  return NextResponse.json({ qr: fresh, status: fresh ? "connecting" : String(device.status) });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await stopSession(id);
  return NextResponse.json({ ok: true });
}