import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

// RIWAYAT VERSI PENGETAHUAN AGEN (4 Des 2026). OWNER ONLY.
// GET  /api/agent-lab/knowledge/versions?id=kn_x -> daftar versi dokumen
// POST /api/agent-lab/knowledge/versions {versionId} -> kembalikan dokumen ke versi itu (juga memulihkan yang terhapus)
export const dynamic = "force-dynamic";

const V = require("../../../../../lib/agent-versions.cjs") as {
  listKnowledgeVersions: (db: unknown, kid: string, limit?: number) => unknown[];
  restoreKnowledgeVersion: (db: unknown, versionId: number, meta?: { by?: string }) => Record<string, unknown>;
};

function ownerOnly(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth) return { bad: NextResponse.json({ error: "Unauthorized" }, { status: 401 }), auth: null };
  if (auth.role !== "owner") return { bad: NextResponse.json({ error: "Hanya owner." }, { status: 403 }), auth: null };
  return { bad: null, auth };
}

export async function GET(req: NextRequest) {
  initDb();
  const g = ownerOnly(req);
  if (g.bad) return g.bad;
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id wajib" }, { status: 400 });
  return NextResponse.json({ versions: V.listKnowledgeVersions(getDb(), id, 50) });
}

export async function POST(req: NextRequest) {
  initDb();
  const g = ownerOnly(req);
  if (g.bad) return g.bad;
  const body = (await req.json().catch(() => null)) as { versionId?: number } | null;
  const versionId = Number(body?.versionId);
  if (!Number.isFinite(versionId) || versionId <= 0) return NextResponse.json({ error: "versionId wajib" }, { status: 400 });
  try {
    const result = V.restoreKnowledgeVersion(getDb(), versionId, { by: String(g.auth?.userId ?? "owner") });
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message || e) }, { status: 404 });
  }
}
