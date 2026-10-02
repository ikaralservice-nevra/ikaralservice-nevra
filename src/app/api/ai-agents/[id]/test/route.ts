import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAiAgentConfig } from "@/lib/mappers";
import { chatComplete, isProviderId, providerModels } from "@/lib/ai";
import { buildAgentSystemPrompt, buildExtraContext } from "@/lib/baileys-sockets";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { message?: string } | null;

  const message = body?.message?.trim();
  if (!message) {
    return NextResponse.json({ error: "Pesan tes wajib diisi" }, { status: 400 });
  }

  const row = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    return NextResponse.json({ error: "AI Agent tidak ditemukan" }, { status: 404 });
  }
  const agent = mapAiAgentConfig(row);
  const provider = isProviderId(agent.provider) ? agent.provider : "deepseek";

  // Prompt & konteks SAMA persis dengan auto-reply produksi (21 Agu 2026):
  // katalog live (scope + price_source + query) + riwayat order (none di tes).
  const system = buildAgentSystemPrompt(
    row,
    "Pelanggan Tes",
    buildExtraContext(db, row, message, "")
  );

  try {
    // 12 Sep 2026 (perintah Kapten): tombol tes memakai fallback yang SAMA dengan
    // jalur produksi — provider utama gagal/off → provider berikutnya tetap menjawab,
    // sehingga hasil tes mencerminkan balasan asli yang diterima customer.
    let lastError = "";
    const attempt = async (p: Parameters<typeof chatComplete>[0], m: string): Promise<string | null> => {
      try {
        return await chatComplete(p, m, system, message);
      } catch (error) {
        lastError = (error as Error).message;
        return null;
      }
    };
    let reply = await attempt(provider, agent.model);
    if (reply === null) {
      await new Promise((r) => setTimeout(r, 800));
      reply = await attempt(provider, agent.model);
    }
    if (reply === null && provider !== "deepseek") {
      const fbModel = providerModels("deepseek")[0] || "deepseek-chat";
      reply = await attempt("deepseek", fbModel);
    }
    if (reply === null && provider === "deepseek") {
      reply = await attempt("gemini", "gemini-3.1-flash-lite");
    }
    if (reply === null) {
      return NextResponse.json({ error: lastError || "Gagal tes chat" }, { status: 502 });
    }
    // Persist the test exchange to the agent log.
    db.prepare(
      `INSERT INTO ai_agent_logs (id, agent_id, conversation_id, direction, kind, body, created_at)
       VALUES (?, ?, NULL, 'in', 'test', ?, ?)`
    ).run(
      `aial_${Math.random().toString(36).slice(2, 10)}`,
      id,
      message,
      new Date().toISOString()
    );
    db.prepare(
      `INSERT INTO ai_agent_logs (id, agent_id, conversation_id, direction, kind, body, created_at)
       VALUES (?, ?, NULL, 'out', 'test', ?, ?)`
    ).run(
      `aial_${Math.random().toString(36).slice(2, 10)}`,
      id,
      reply,
      new Date().toISOString()
    );

    return NextResponse.json({ reply });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message || "Gagal tes chat" },
      { status: 502 }
    );
  }
}
