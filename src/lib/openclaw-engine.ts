import { getDb } from "./db";

/**
 * 07 Des 2026 (perintah Kapten): pemilih mesin AI aplikasi marketing.
 * - "api"   : perilaku lama — provider API key (OpenAI/Gemini/DeepSeek).
 * - "agent" : agent OpenClaw gateway jadi otak; WA tetap di aplikasi.
 *
 * Agent gateway tidak menggantikan dashboard: pesan tetap masuk DB, bisa
 * diambil alih manusia, dan ai_paused per nomor tetap dihormati.
 */
export type EngineMode = "api" | "agent";

export const OPENCLAW_AGENT_BY_AI_AGENT: Record<string, string> = {
  aia_mkn22deb: "mkt-sales",
  aia_ikiko_cs: "mkt-cs",
  aia_ikpos: "mkt-complain",
};

export const OPENCLAW_DEFAULT_AGENT = "mkt-cs";

export function getEngineMode(): EngineMode {
  try {
    const db = getDb();
    const row = db.prepare(`SELECT ai_engine FROM settings LIMIT 1`).get() as
      | { ai_engine?: string }
      | undefined;
    return row?.ai_engine === "agent" ? "agent" : "api";
  } catch {
    return "api";
  }
}

/** Kembalikan provider+model efektif untuk satu ai_agents row. */
export function resolveBrain(
  agentId: string | undefined,
  provider: string,
  model: string
): { provider: string; model: string } {
  if (getEngineMode() !== "agent") return { provider, model };
  const gw = OPENCLAW_AGENT_BY_AI_AGENT[String(agentId ?? "")] || OPENCLAW_DEFAULT_AGENT;
  return { provider: "openclaw", model: gw };
}
