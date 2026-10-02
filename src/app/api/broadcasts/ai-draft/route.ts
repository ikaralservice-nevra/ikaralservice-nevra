import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { callChat, isProviderId } from "@/lib/ai";

export const dynamic = "force-dynamic";

function parseJson(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Agent tidak menghasilkan JSON draft yang valid");
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { agentId?: string; context?: string } | null;
  const agentId = String(body?.agentId ?? "").trim();
  const context = String(body?.context ?? "").trim().slice(0, 4000);
  if (!agentId || !context) {
    return NextResponse.json({ error: "Agent dan konteks bisnis wajib diisi" }, { status: 400 });
  }

  const db = getDb();
  const agent = db.prepare(`SELECT * FROM ai_agents WHERE id = ? AND active = 1`).get(agentId) as Record<string, unknown> | undefined;
  if (!agent) return NextResponse.json({ error: "AI Agent aktif tidak ditemukan" }, { status: 404 });
  const provider = String(agent.provider ?? "deepseek");
  if (!isProviderId(provider)) return NextResponse.json({ error: "Provider agent tidak valid" }, { status: 400 });

  const system = `Kamu membantu operator membuat DRAFT broadcast WhatsApp untuk bisnis.
Kembalikan HANYA JSON valid dengan bentuk {"title":"...","body":"..."}.
Judul maksimal 100 karakter. Isi harus bahasa Indonesia, jelas, relevan dengan konteks, tidak menipu,
tidak memaksa, tidak mengklaim hal yang tidak ada, dan maksimal 500 karakter.
Jangan memilih penerima, jangan mengirim pesan, jangan membuat janji keamanan/anti-banned.
Konfigurasi persona agent (hanya referensi gaya):
${String(agent.base_prompt ?? "").slice(0, 3000)}
${String(agent.knowledge ?? "").slice(0, 3000)}`;

  try {
    const raw = await callChat(
      provider,
      String(agent.model ?? ""),
      system,
      `Konteks bisnis dan instruksi singkat operator:\n${context}`,
      700,
      0.4
    );
    const parsed = parseJson(raw);
    const title = String(parsed.title ?? "").trim().slice(0, 100);
    const draftBody = String(parsed.body ?? "").trim();
    if (!title || !draftBody) throw new Error("Draft kosong");
    if (draftBody.length > 500) {
      return NextResponse.json({ error: `Draft agent melebihi 500 karakter (${draftBody.length}). Minta agent membuat versi lebih pendek.` }, { status: 422 });
    }
    return NextResponse.json({ title, body: draftBody });
  } catch (error) {
    return NextResponse.json({ error: `Gagal membuat draft AI: ${(error as Error).message}` }, { status: 502 });
  }
}