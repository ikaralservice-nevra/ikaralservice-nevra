import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** POST /api/orders/[id]/printed
 *  Tandai order sudah dicetak stikernya (waktu + user). Dipanggil dari halaman
 *  cetak stiker (best-effort) — dicatat sekali (printed_at pertama kali). */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  const existing = db.prepare(`SELECT id, status, printed_at, lunas_printed_at FROM orders WHERE id = ?`).get(id) as
    | { id: string; status?: string; printed_at?: string; lunas_printed_at?: string }
    | undefined;
  if (!existing) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });

  let who = __auth.userId;
  try {
    const u = db.prepare(`SELECT name, email FROM users WHERE id = ?`).get(__auth.userId) as
      | { name?: string; email?: string }
      | undefined;
    who = String(u?.name || u?.email || __auth.userId);
  } catch {
    /* pakai userId */
  }

  // 26 Okt 2026: order LUNAS punya cap cetak sendiri (stiker BELUM DIBAYAR vs LUNAS).
  const lunas = ["paid", "shipped", "completed"].includes(String(existing.status ?? ""));
  if (lunas) {
    if (!existing.lunas_printed_at) {
      db.prepare(`UPDATE orders SET lunas_printed_at = ?, lunas_printed_by = ? WHERE id = ?`).run(
        new Date().toISOString(),
        who,
        id
      );
    }
  } else if (!existing.printed_at) {
    db.prepare(`UPDATE orders SET printed_at = ?, printed_by = ? WHERE id = ?`).run(
      new Date().toISOString(),
      who,
      id
    );
  }

  const row = db.prepare(`SELECT printed_at, printed_by, lunas_printed_at, lunas_printed_by FROM orders WHERE id = ?`).get(id);
  return NextResponse.json({ ok: true, printed: row });
}
