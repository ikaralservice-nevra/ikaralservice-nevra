import fs from "node:fs";
import path from "node:path";

/**
 * GERBANG ISOLASI (22 Agu 2026):
 * Sinkronisasi konfigurasi AI Agent dari aplikasi ke folder dock/ di workspace
 * agent OpenClaw. Agent OpenClaw (AGENTS.md) WAJIB membaca folder dock/ sebagai
 * aturan terbaru — Kapten mengedit lewat dashboard, agent mengikuti versi baru.
 *
 * Lokasi default: /root/.openclaw/workspace-<agentId>/dock/agent-<id>.json
 * (agentId = kolom model saat provider = openclaw).
 */

const OPENCLAW_HOME = "/root/.openclaw";

function workspaceOf(agentId: string): string {
  return path.join(OPENCLAW_HOME, `workspace-${agentId}`);
}

/** Tulis konfigurasi agent ke dock workspace-nya. Best effort, tidak throw. */
export function syncAgentDock(row: Record<string, unknown>): string | null {
  try {
    const agentId = String(row.model ?? "").trim();
    if (!agentId) return null;

    const dockDir = path.join(workspaceOf(agentId), "dock");
    fs.mkdirSync(dockDir, { recursive: true });

    const payload = {
      agentId: row.id,
      name: row.name,
      provider: row.provider ?? "openclaw",
      openclawAgentId: agentId,
      description: row.description ?? "",
      tone: row.tone ?? "friendly",
      language: row.language ?? "id",
      basePrompt: row.base_prompt ?? "",
      rules: parseJsonArray(row.rules),
      knowledge: row.knowledge ?? "",
      productScope: parseJsonArray(row.product_scope),
      priceSource: row.price_source ?? "catalog",
      waNumbers: parseJsonArray(row.wa_numbers),
      schedule: parseJsonArray(row.schedule),
      timezone: row.timezone ?? "Asia/Makassar",
      escalationRules: parseJsonArray(row.escalation_rules),
      allowedActions: parseJsonArray(row.allowed_actions),
      prohibitions: parseJsonArray(row.prohibitions),
      salesSop: parseJsonObject(row.sales_sop),
      active: Number(row.active ?? 1) === 1,
      updatedAt: new Date().toISOString(),
    };

    const file = path.join(dockDir, `agent-${String(row.id)}.json`);
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), "utf8");

    // config.json = aturan terbaru yang dibaca agent OpenClaw saat melayani.
    const configFile = path.join(dockDir, "config.json");
    fs.writeFileSync(configFile, JSON.stringify(payload, null, 2), "utf8");
    return file;
  } catch {
    return null;
  }
}

function parseJsonArray(value: unknown): unknown[] {
  if (value === null || value === undefined || value === "") return [];
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined || value === "") return {};
  if (typeof value === "object") return value as Record<string, unknown>;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
