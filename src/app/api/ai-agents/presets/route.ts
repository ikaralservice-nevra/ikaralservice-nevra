import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

function safeParse<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/**
 * Preset agent OTOMATIS (30 Agu 2026): template persona ikiko (CS) & nevra (Sales)
 * dibaca dari DB (agent bawaan) agar tombol "Tambah Agent → Otomatis" bisa
 * auto-fill persona siap pakai — user tinggal pilih nomor WA + isi alamat toko.
 */
export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM ai_agents WHERE id IN ('aia_ikiko_cs','aia_mkn22deb')`)
    .all() as Record<string, unknown>[];

  const presets = rows.map((r) => {
    const id = String(r.id);
    const isCs = id.includes("ikiko");
    return {
      key: isCs ? "ikiko" : "nevra",
      role: isCs ? "cs" : "sales",
      name: String(r.name),
      description: String(r.description ?? ""),
      tone: String(r.tone ?? "friendly"),
      language: String(r.language ?? "id"),
      provider: String(r.provider ?? "deepseek"),
      model: String(r.model ?? ""),
      basePrompt: String(r.base_prompt ?? ""),
      rules: String(r.rules ?? ""),
      knowledge: String(r.knowledge ?? ""),
      allowedActions: safeParse<string[]>(String(r.allowed_actions ?? "[]"), []),
      prohibitions: safeParse<string[]>(String(r.prohibitions ?? "[]"), []),
    };
  });

  return NextResponse.json({ presets });
}
