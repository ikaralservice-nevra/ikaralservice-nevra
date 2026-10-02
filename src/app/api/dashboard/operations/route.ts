import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { initDb } from "@/lib/init";
import type {
  DashboardActivityEvent,
  DashboardAgentActivity,
  DashboardOperations,
  DashboardPriorityConversation,
} from "@/lib/types";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function number(value: unknown): number {
  return Number(value ?? 0) || 0;
}

function bool(value: unknown): boolean {
  return value === 1 || value === "1" || value === true;
}

function ageInMinutes(iso: string): number {
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return 0;
  return Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
}

function priorityReasons(row: Row, ageMinutes: number): string[] {
  const reasons: string[] = [];
  if (bool(row.handoff)) reasons.push("Perlu campur tangan manusia");
  if (number(row.lead_score) >= 70) reasons.push("Lead hot");
  if (number(row.unread) > 0) reasons.push(`${number(row.unread)} pesan belum dibaca`);
  if (ageMinutes >= 30) reasons.push(`Menunggu ${ageMinutes} menit`);
  if (!reasons.length) reasons.push("Aktivitas terbaru");
  return reasons;
}

export async function GET(req: NextRequest) {
  initDb();
  if (!requireAuth(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const summaryRow = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM conversations WHERE unread > 0 OR handoff = 1) AS priority_count,
        (SELECT COALESCE(SUM(unread), 0) FROM conversations) AS unread_count,
        (SELECT COUNT(*) FROM conversations WHERE handoff = 1) AS handoff_count,
        (SELECT COUNT(*) FROM lead_scores WHERE score >= 70) AS hot_lead_count,
        (SELECT COUNT(*) FROM ai_agent_logs WHERE created_at >= ?) AS ai_messages_24h,
        (SELECT COUNT(*) FROM ai_agent_logs WHERE created_at >= ? AND direction = 'out') AS ai_replies_24h,
        (SELECT COUNT(*) FROM ai_agent_logs WHERE created_at >= ? AND kind = 'escalate') AS ai_escalations_24h,
        (SELECT COUNT(*) FROM ai_agent_logs WHERE created_at >= ? AND kind IN ('error', 'ai_no_response', 'failed')) AS ai_failures_24h`
    )
    .get(since24h, since24h, since24h, since24h) as Row;

  const conversationRows = db
    .prepare(
      `SELECT
        conv.id AS conversation_id,
        conv.customer_id,
        conv.last_message,
        conv.last_message_at,
        conv.unread,
        conv.handoff,
        conv.assigned_agent_id,
        c.name AS customer_name,
        c.phone,
        COALESCE(ls.score, 0) AS lead_score,
        COALESCE(a.name, aia.name) AS assigned_agent_name,
        d.name AS device_name
       FROM conversations conv
       JOIN customers c ON c.id = conv.customer_id
       LEFT JOIN lead_scores ls ON ls.customer_id = c.id
       LEFT JOIN agents a ON a.id = conv.assigned_agent_id
       LEFT JOIN ai_agents aia ON aia.id = conv.assigned_agent_id
       LEFT JOIN devices d ON d.id = conv.device_id
       WHERE conv.unread > 0 OR conv.handoff = 1 OR COALESCE(ls.score, 0) >= 70
       ORDER BY conv.handoff DESC, COALESCE(ls.score, 0) DESC, conv.unread DESC, conv.last_message_at ASC
       LIMIT 12`
    )
    .all() as Row[];

  const priorities: DashboardPriorityConversation[] = conversationRows.map((row) => {
    const lastMessageAt = text(row.last_message_at);
    const ageMinutes = ageInMinutes(lastMessageAt);
    const unread = number(row.unread);
    const leadScore = number(row.lead_score);
    const handoff = bool(row.handoff);
    const priorityScore =
      (handoff ? 100 : 0) +
      Math.min(unread * 15, 45) +
      Math.min(leadScore, 100) +
      Math.min(Math.floor(ageMinutes / 10), 40);

    return {
      conversationId: text(row.conversation_id),
      customerId: text(row.customer_id),
      customerName: text(row.customer_name) || "Pelanggan",
      phone: text(row.phone),
      lastMessage: text(row.last_message),
      lastMessageAt,
      unread,
      handoff,
      leadScore,
      assignedAgentId: row.assigned_agent_id ? text(row.assigned_agent_id) : null,
      assignedAgentName: row.assigned_agent_name ? text(row.assigned_agent_name) : null,
      deviceName: row.device_name ? text(row.device_name) : null,
      priorityScore,
      reasons: priorityReasons(row, ageMinutes),
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);

  const agentRows = db
    .prepare(
      `SELECT
        a.id AS agent_id,
        a.name AS agent_name,
        a.active,
        COUNT(l.id) AS total_messages_24h,
        SUM(CASE WHEN l.direction = 'out' THEN 1 ELSE 0 END) AS auto_replies_24h,
        SUM(CASE WHEN l.kind = 'escalate' THEN 1 ELSE 0 END) AS escalations_24h,
        SUM(CASE WHEN l.kind IN ('error', 'ai_no_response', 'failed') THEN 1 ELSE 0 END) AS failures_24h,
        MAX(l.created_at) AS last_activity_at
       FROM ai_agents a
       LEFT JOIN ai_agent_logs l ON l.agent_id = a.id AND l.created_at >= ?
       GROUP BY a.id, a.name, a.active
       ORDER BY total_messages_24h DESC, a.created_at DESC`
    )
    .all(since24h) as Row[];

  const agents: DashboardAgentActivity[] = agentRows.map((row) => ({
    agentId: text(row.agent_id),
    agentName: text(row.agent_name) || "AI Agent",
    active: bool(row.active),
    totalMessages24h: number(row.total_messages_24h),
    autoReplies24h: number(row.auto_replies_24h),
    escalations24h: number(row.escalations_24h),
    failures24h: number(row.failures_24h),
    lastActivityAt: row.last_activity_at ? text(row.last_activity_at) : null,
  }));

  const eventRows = db
    .prepare(
      `SELECT id, type, title, detail, created_at
       FROM monitor_events
       WHERE created_at >= ?
       ORDER BY created_at DESC
       LIMIT 10`
    )
    .all(since24h) as Row[];

  const events: DashboardActivityEvent[] = eventRows.map((row) => ({
    id: text(row.id),
    type: text(row.type),
    title: text(row.title),
    detail: text(row.detail),
    createdAt: text(row.created_at),
  }));

  const operations: DashboardOperations = {
    summary: {
      priorityCount: number(summaryRow.priority_count),
      unreadCount: number(summaryRow.unread_count),
      handoffCount: number(summaryRow.handoff_count),
      hotLeadCount: number(summaryRow.hot_lead_count),
      aiMessages24h: number(summaryRow.ai_messages_24h),
      aiReplies24h: number(summaryRow.ai_replies_24h),
      aiEscalations24h: number(summaryRow.ai_escalations_24h),
      aiFailures24h: number(summaryRow.ai_failures_24h),
    },
    priorities,
    agents,
    events,
  };

  return NextResponse.json(operations);
}