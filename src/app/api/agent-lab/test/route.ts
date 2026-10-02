import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import {
  buildAgentPrompt,
  guardReply,
  priceTextForPrompt,
  readProfile,
  relevantKnowledge,
  runAgentModel,
} from "@/lib/agent-brain";

// UJI COBA (playground) — agent menjawab tanpa mengirim ke pelanggan. OWNER ONLY.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function owner(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner") return NextResponse.json({ error: "Hanya owner." }, { status: 403 });
  return null;
}

export async function POST(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const body = (await req.json().catch(() => null)) as { message?: string } | null;
  const message = String(body?.message || "").trim();
  if (!message) return NextResponse.json({ error: "Pesan kosong" }, { status: 400 });

  const profile = readProfile();
  const { text: prices, source } = await priceTextForPrompt(message, profile);
  const knowledge = relevantKnowledge(message, Number(profile.knowledge_top_n) || 3);
  const prompt = buildAgentPrompt({
    profile,
    knowledge,
    prices,
    history: [{ direction: "in", body: message }],
    customer: "uji",
  });

  const res = await runAgentModel(prompt, String(profile.model || "") || undefined);
  if (!res.ok) return NextResponse.json({ ok: false, error: res.error }, { status: 502 });
  const reply = String(res.text || "").replace(/^["'`]+|["'`]+$/g, "").trim();
  const guard = guardReply(reply);
  const handoff = /^HANDOFF\b/i.test(reply);

  return NextResponse.json({
    ok: true,
    reply,
    guard,
    handoff,
    verdict: handoff ? "HANDOFF (dialihkan ke manusia)" : guard ? `DITOLAK: ${guard}` : "AMAN",
    priceSource: source,
    usedPrices: prices ? prices.split("\n").length : 0,
    usedKnowledge: knowledge ? knowledge.split("\n### ").length : 0,
  });
}
