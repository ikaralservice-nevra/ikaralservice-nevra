import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

// RIWAYAT VERSI PROMPT AGEN (4 Des 2026, perintah Kapten).
// GET  /api/ai-agents/{id}/versions          -> daftar versi (tanggal, siapa, ukuran isi)
// GET  /api/ai-agents/{id}/versions?v=12     -> isi lengkap versi #12 (tanpa rahasia)
// POST /api/ai-agents/{id}/versions {versionId} -> kembalikan agen ke versi itu (kondisi sekarang disimpan dulu)
export const dynamic = "force-dynamic";

const V = require("../../../../../lib/agent-versions.cjs") as {
  listAgentVersions: (db: unknown, agentId: string, limit?: number) => unknown[];
  restoreAgentVersion: (db: unknown, versionId: number, meta?: { by?: string }) => Record<string, unknown>;
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const db = getDb();
  const v = new URL(req.url).searchParams.get("v");
  if (v) {
    const row = db.prepare("SELECT id, agent_id, saved_at, saved_by, source, note, snapshot FROM ai_agent_versions WHERE id = ? AND agent_id = ?").get(Number(v), id) as
      | { id: number; agent_id: string; saved_at: string; saved_by: string | null; source: string | null; note: string | null; snapshot: string }
      | undefined;
    if (!row) return NextResponse.json({ error: "Versi tidak ditemukan" }, { status: 404 });
    let snapshot: unknown = {};
    try { snapshot = JSON.parse(row.snapshot); } catch { snapshot = {}; }
    return NextResponse.json({ version: { id: Number(row.id), agent_id: row.agent_id, saved_at: row.saved_at, saved_by: row.saved_by, source: row.source, note: row.note, snapshot } });
  }
  return NextResponse.json({ versions: V.listAgentVersions(db, id, 50) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const db = getDb();
  const body = (await req.json().catch(() => null)) as { versionId?: number } | null;
  const versionId = Number(body?.versionId);
  if (!Number.isFinite(versionId) || versionId <= 0) return NextResponse.json({ error: "versionId wajib" }, { status: 400 });
  const own = db.prepare("SELECT agent_id FROM ai_agent_versions WHERE id = ?").get(versionId) as { agent_id: string } | undefined;
  if (!own || own.agent_id !== id) return NextResponse.json({ error: "Versi tidak ditemukan untuk agen ini" }, { status: 404 });
  try {
    const result = V.restoreAgentVersion(db, versionId, { by: String(auth.userId) });
    try {
      db.prepare("INSERT INTO audit_logs (id, actor, action, target, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        "log_" + Math.random().toString(36).slice(2, 10), String(auth.userId), "restore_agent_version", id,
        JSON.stringify(result), req.headers.get("x-forwarded-for") ?? "127.0.0.1", new Date().toISOString()
      );
    } catch { /* audit tidak boleh menggagalkan restore */ }
    try {
      const row = db.prepare("SELECT * FROM ai_agents WHERE id = ?").get(id) as Record<string, unknown>;
      if (String(row?.provider ?? "") === "openclaw") {
        const { syncAgentDock } = await import("@/lib/dock-sync");
        syncAgentDock(row);
      }
    } catch { /* best effort */ }
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message || e) }, { status: 500 });
  }
}
