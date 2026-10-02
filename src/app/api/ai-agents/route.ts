import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAiAgentConfig } from "@/lib/mappers";
import { isProviderId, providerModels } from "@/lib/ai";
import { encryptSecret } from "@/lib/crypto";
import type { AiAgentConfig } from "@/lib/types";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";

function uid() {
  return `aia_${Math.random().toString(36).slice(2, 10)}`;
}

function stringify(value: unknown): string {
  return JSON.stringify(value ?? []);
}

function makeApiKey(): string {
  return `ik_${randomUUID().replace(/-/g, "")}`;
}

function validateProviderModel(provider: string, model: string): string | null {
  if (!isProviderId(provider)) return `Provider "${provider}" tidak valid.`;
  if (!providerModels(provider).includes(model)) {
    return `Model "${model}" tidak dikenal untuk provider ${provider}.`;
  }
  return null;
}

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM ai_agents ORDER BY created_at DESC`).all() as Record<string, unknown>[];
  const agents = rows.map((row) => {
    const access = db.prepare(`SELECT catalog_master, service_pricelist, product_media FROM ai_agent_data_access WHERE agent_id = ?`).get(String(row.id)) as Record<string, unknown> | undefined;
    return mapAiAgentConfig({ ...row, ...access });
  });

  // Enrich with chat counts.
  const enriched = agents.map((a) => {
    const totalChats = (db
      .prepare(`SELECT COUNT(*) AS c FROM ai_agent_logs WHERE agent_id = ?`)
      .get(a.id) as { c: number }).c;
    const autoReplied = (db
      .prepare(
        `SELECT COUNT(*) AS c FROM ai_agent_logs WHERE agent_id = ? AND direction = 'out'`
      )
      .get(a.id) as { c: number }).c;
    const escalated = (db
      .prepare(`SELECT COUNT(*) AS c FROM ai_agent_logs WHERE agent_id = ? AND kind = 'escalate'`)
      .get(a.id) as { c: number }).c;
    return { ...a, totalChats, autoReplied, escalated };
  });

  return NextResponse.json({ agents: enriched });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as (Partial<AiAgentConfig> & { generateApiKey?: boolean; apiKey?: string }) | null;

  if (!body?.name?.trim()) {
    return NextResponse.json({ error: "Nama agent wajib diisi" }, { status: 400 });
  }
  // 30 Agu 2026: alamat toko WAJIB — agent harus tahu dia di toko mana.
  if (!body?.storeAddress?.trim()) {
    return NextResponse.json({ error: "Alamat toko wajib diisi" }, { status: 400 });
  }

  const provider = body.provider ?? "deepseek";
  const model = body.model ?? providerModels(provider)[0];
  // Provider OpenClaw: model = agentId OpenClaw (bebas string, tidak divalidasi
  // ke daftar model provider biasa).
  const vErr = provider === "openclaw" ? null : validateProviderModel(provider, model);
  if (vErr) {
    return NextResponse.json({ error: vErr }, { status: 400 });
  }

  const id = uid();
  const createdAt = new Date().toISOString();
  const apiKey = body?.generateApiKey ? String(body.apiKey || makeApiKey()).trim() : "";
  if (apiKey && !/^ik_[A-Za-z0-9_-]{16,}$/.test(apiKey)) {
    return NextResponse.json({ error: "Format API key agent tidak valid" }, { status: 400 });
  }

  db.prepare(
    `INSERT INTO ai_agents (id, name, description, tone, language, model, base_prompt, rules, knowledge, product_scope, price_source, wa_numbers, schedule, timezone, escalation_rules, allowed_actions, prohibitions, sales_sop, store_name, store_address, media, reference_links, handoff_routing, live_direction, active, created_at, provider, api_key_enc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    body.name.trim(),
    body.description ?? "",
    body.tone ?? "friendly",
    body.language ?? "id",
    model,
    body.basePrompt ?? "",
    body.rules ?? "",
    body.knowledge ?? "",
    stringify(body.productScope ?? { mode: "all", categories: [], productIds: [] }),
    body.priceSource ?? "catalog",
    stringify(body.waNumbers ?? []),
    stringify(body.schedule ?? []),
    body.timezone ?? "Asia/Makassar",
    stringify(body.escalationRules ?? []),
    stringify(body.allowedActions ?? []),
    stringify(body.prohibitions ?? []),
    stringify(body.salesSop ?? {}),
    body.storeName ?? "",
    body.storeAddress.trim(),
    stringify(body.media ?? []),
    stringify(body.referenceLinks ?? []),
    body.liveDirection ?? "",
    stringify(body.handoffRouting ?? []),
    body.active === undefined ? 1 : body.active ? 1 : 0,
    createdAt,
    provider,
    apiKey ? encryptSecret(apiKey) : ""
  );

  db.prepare(`
    INSERT INTO ai_agent_data_access (agent_id, catalog_master, service_pricelist, product_media, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    id,
    body.dataAccess?.catalogMaster ? 1 : 0,
    body.dataAccess?.servicePricelist ? 1 : 0,
    body.dataAccess?.productMedia ? 1 : 0,
    createdAt
  );

  const row = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get(id) as Record<string, unknown>;

  // ── GERBANG ISOLASI: sinkronisasi konfigurasi ke dock workspace agent OpenClaw ──
  if (provider === "openclaw") {
    try {
      const { syncAgentDock } = await import("@/lib/dock-sync");
      syncAgentDock(row);
    } catch {
      /* best effort */
    }
  }

  const access = db.prepare(`SELECT catalog_master, service_pricelist, product_media FROM ai_agent_data_access WHERE agent_id = ?`).get(id) as Record<string, unknown> | undefined;
  return NextResponse.json({ agent: mapAiAgentConfig({ ...row, ...access }), ...(apiKey ? { apiKey } : {}) });
}