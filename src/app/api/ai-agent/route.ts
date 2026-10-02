import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAiAgent } from "@/lib/mappers";

export const dynamic = "force-dynamic";

/**
 * 08 Sep 2026 (perintah Kapten — fix bug dashboard):
 * Endpoint ini dulu membaca tabel LEGACY `ai_agent` (kosong) → dashboard selalu
 * tampil "AI Agent: Nonaktif". Data AI agent sebenarnya ada di tabel `ai_agents`.
 * Sekarang baca dari `ai_agents` (aktif) dan petakan ke bentuk `AiAgent` yang
 * dipakai UI dipan, supaya status agent benar & konsisten dengan halaman /ai-agent.
 */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const rows = db
    .prepare(`SELECT * FROM ai_agents WHERE active = 1 ORDER BY created_at ASC`)
    .all() as Record<string, unknown>[];

  if (!rows.length) {
    // 29 Sep 2026: kembalikan 200 + agent:null (bukan 404) supaya dashboard
    // tidak mencatat log error 404 di browser saat AI Agent belum dikonfigurasi.
    return NextResponse.json({ agent: null });
  }

  const r = rows[0];
  return NextResponse.json({
    agent: mapAiAgent({
      ...r,
      persona: String(r.tone ?? "friendly"),
      auto_reply: 1,
      take_order: (String(r.allowed_actions ?? "") as string).includes("create_order") ? 1 : 0,
      close_sale: 1,
      handoff_keyword: "",
      currency: "IDR",
      temperature: 0.7,
    }),
  });
}
