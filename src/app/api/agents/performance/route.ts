import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import type { AgentPerformance } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * 08 Sep 2026 (perintah Kapten — fix bug dashboard):
 * Dulu baca tabel LEGACY `agents` (kosong) → kartu "Performa Agent" selalu kosong.
 * Data agent sebenarnya ada di tabel `ai_agents`. Sekarang agregasi dari `ai_agents`
 * (per agent: jumlah percakapan, order paid, dan omzet paid).
 */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const rows = db
    .prepare(
      `SELECT a.id AS agent_id, a.name AS agent_name,
        (SELECT COUNT(*) FROM conversations c WHERE c.assigned_agent_id = a.id) AS conversations,
        (SELECT COUNT(*) FROM orders o WHERE o.assigned_agent_id = a.id AND o.paid_at IS NOT NULL) AS closed,
        (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.assigned_agent_id = a.id AND o.paid_at IS NOT NULL) AS revenue,
        (SELECT COUNT(*) FROM service_bookings b WHERE b.agent_id = a.id AND b.status != 'batal') AS bookings,
        (SELECT COUNT(*) FROM service_bookings b WHERE b.agent_id = a.id AND b.kupon_sent_at IS NOT NULL) AS kupon
       FROM ai_agents a ORDER BY revenue DESC`
    )
    .all() as Record<string, unknown>[];

  const performance: AgentPerformance[] = rows.map((r) => ({
    agentId: String(r.agent_id),
    agentName: String(r.agent_name),
    conversations: Number(r.conversations),
    closed: Number(r.closed),
    revenue: Number(r.revenue),
    bookings: Number(r.bookings ?? 0),
    kupon: Number(r.kupon ?? 0),
  }));

  return NextResponse.json({ performance });
}
