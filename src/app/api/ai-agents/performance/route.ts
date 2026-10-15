import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import type { AiAgentPerformance } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const rows = db.prepare(`SELECT * FROM ai_agents ORDER BY created_at DESC`).all() as Record<string, unknown>[];

  const performance: AiAgentPerformance[] = rows.map((r) => {
    const agentId = String(r.id);
    const totalChats = (db
      .prepare(`SELECT COUNT(*) AS c FROM ai_agent_logs WHERE agent_id = ?`)
      .get(agentId) as { c: number }).c;
    const autoReplied = (db
      .prepare(`SELECT COUNT(*) AS c FROM ai_agent_logs WHERE agent_id = ? AND direction = 'out'`)
      .get(agentId) as { c: number }).c;
    const escalated = (db
      .prepare(`SELECT COUNT(*) AS c FROM ai_agent_logs WHERE agent_id = ? AND kind = 'escalate'`)
      .get(agentId) as { c: number }).c;
    const convertedOrders = (db
      .prepare(
        `SELECT COUNT(*) AS c FROM orders WHERE assigned_agent_id = ? AND paid_at IS NOT NULL`
      )
      .get(agentId) as { c: number }).c;

    return {
      agentId,
      agentName: String(r.name),
      totalChats,
      autoReplied,
      escalated,
      convertedOrders,
    };
  });

  return NextResponse.json({ performance });
}