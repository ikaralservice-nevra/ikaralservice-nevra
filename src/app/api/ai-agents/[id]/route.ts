import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAiAgentConfig } from "@/lib/mappers";
import { isProviderId, providerModels } from "@/lib/ai";
import type { AiAgentConfig } from "@/lib/types";
import { encryptSecret } from "@/lib/crypto";
import { randomUUID } from "node:crypto";

// 4 Des 2026 (perintah Kapten): setiap simpan -> isi lama otomatis masuk riwayat versi (bisa dikembalikan).
const { snapshotAgent } = require("../../../../lib/agent-versions.cjs") as {
  snapshotAgent: (db: unknown, agentId: string, meta?: { by?: string; source?: string; note?: string }) => number | null;
};

export const dynamic = "force-dynamic";

function stringify(value: unknown): string {
  return JSON.stringify(value ?? []);
}

function field(existing: unknown, incoming: unknown): string {
  return incoming === undefined ? String(existing ?? "") : stringify(incoming);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const row = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    return NextResponse.json({ error: "AI Agent tidak ditemukan" }, { status: 404 });
  }
  const access = db.prepare(`SELECT catalog_master, service_pricelist, product_media FROM ai_agent_data_access WHERE agent_id = ?`).get(id) as Record<string, unknown> | undefined;
  return NextResponse.json({ agent: mapAiAgentConfig({ ...row, ...access }) });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as (Partial<AiAgentConfig> & { generateApiKey?: boolean; apiKey?: string; clearApiKey?: boolean }) | null;

  const existing = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "AI Agent tidak ditemukan" }, { status: 404 });
  }

  const currentAccess = db.prepare(`SELECT catalog_master, service_pricelist, product_media FROM ai_agent_data_access WHERE agent_id = ?`).get(id) as Record<string, unknown> | undefined;

  const name = body?.name?.trim() ?? String(existing.name);
  const basePrompt = body?.basePrompt ?? String(existing.base_prompt);

  if (!name) {
    return NextResponse.json({ error: "Nama agent wajib diisi" }, { status: 400 });
  }

  // 30 Agu 2026: alamat toko WAJIB diisi.
  const storeAddress = String(body?.storeAddress?.trim() ?? String(existing.store_address ?? ""));
  if (!storeAddress) {
    return NextResponse.json({ error: "Alamat toko wajib diisi" }, { status: 400 });
  }

  const provider = body?.provider ?? String(existing.provider ?? "deepseek");
  const model = body?.model ?? String(existing.model);
  if (!isProviderId(provider)) {
    return NextResponse.json({ error: `Provider "${provider}" tidak valid.` }, { status: 400 });
  }
  // Provider OpenClaw: model = agentId OpenClaw (bebas string, tidak divalidasi
  // ke daftar model provider biasa).
  if (provider !== "openclaw" && !providerModels(provider).includes(model)) {
    return NextResponse.json(
      { error: `Model "${model}" tidak dikenal untuk provider ${provider}.` },
      { status: 400 }
    );
  }
  if (provider === "openclaw" && !model.trim()) {
    return NextResponse.json({ error: "AgentId OpenClaw wajib diisi (mis. ikaral-wa-engine)." }, { status: 400 });
  }

  const generatedApiKey = body?.generateApiKey ? String(body.apiKey || `ik_${randomUUID().replace(/-/g, "")}`).trim() : "";
  if (generatedApiKey && !/^ik_[A-Za-z0-9_-]{16,}$/.test(generatedApiKey)) {
    return NextResponse.json({ error: "Format API key agent tidak valid" }, { status: 400 });
  }
  try {
    snapshotAgent(db, id, { by: String(__auth.userId), source: "dashboard", note: "simpan dari dashboard" });
  } catch { /* riwayat tidak boleh menggagalkan penyimpanan */ }
  db.prepare(
    `UPDATE ai_agents SET
      name = ?, description = ?, tone = ?, language = ?, model = ?,
      base_prompt = ?, rules = ?, knowledge = ?, product_scope = ?, price_source = ?,
      wa_numbers = ?, schedule = ?, timezone = ?, escalation_rules = ?,
      allowed_actions = ?, prohibitions = ?, sales_sop = ?, store_name = ?, store_address = ?,
      media = ?, reference_links = ?, live_direction = ?, handoff_routing = ?, active = ?, provider = ?
     WHERE id = ?`
  ).run(
    name,
    String(body?.description ?? existing.description ?? ""),
    String(body?.tone ?? existing.tone ?? "friendly"),
    String(body?.language ?? existing.language ?? "id"),
    model,
    basePrompt,
    String(body?.rules ?? existing.rules ?? ""),
    String(body?.knowledge ?? existing.knowledge ?? ""),
    field(existing.product_scope, body?.productScope),
    String(body?.priceSource ?? existing.price_source ?? "catalog"),
    field(existing.wa_numbers, body?.waNumbers),
    field(existing.schedule, body?.schedule),
    String(body?.timezone ?? existing.timezone ?? "Asia/Makassar"),
    field(existing.escalation_rules, body?.escalationRules),
    field(existing.allowed_actions, body?.allowedActions),
    field(existing.prohibitions, body?.prohibitions),
    field(existing.sales_sop, body?.salesSop),
    String(body?.storeName ?? existing.store_name ?? ""),
    storeAddress,
    field(existing.media, body?.media),
    field(existing.reference_links, body?.referenceLinks),
    String(body?.liveDirection ?? existing.live_direction ?? ""),
    field(existing.handoff_routing, body?.handoffRouting),
    body?.active === undefined ? Number(existing.active ?? 1) : body.active ? 1 : 0,
    provider,
    id
  );

  if (generatedApiKey) {
    db.prepare(`UPDATE ai_agents SET api_key_enc = ? WHERE id = ?`).run(encryptSecret(generatedApiKey), id);
  } else if (body?.clearApiKey === true) {
    db.prepare(`UPDATE ai_agents SET api_key_enc = '' WHERE id = ?`).run(id);
  }

  db.prepare(`
    INSERT INTO ai_agent_data_access (agent_id, catalog_master, service_pricelist, product_media, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(agent_id) DO UPDATE SET
      catalog_master = excluded.catalog_master,
      service_pricelist = excluded.service_pricelist,
      product_media = excluded.product_media,
      updated_at = excluded.updated_at
  `).run(
    id,
    body?.dataAccess?.catalogMaster === undefined ? Number(currentAccess?.catalog_master ?? 0) : body.dataAccess.catalogMaster ? 1 : 0,
    body?.dataAccess?.servicePricelist === undefined ? Number(currentAccess?.service_pricelist ?? 0) : body.dataAccess.servicePricelist ? 1 : 0,
    body?.dataAccess?.productMedia === undefined ? Number(currentAccess?.product_media ?? 0) : body.dataAccess.productMedia ? 1 : 0,
    new Date().toISOString()
  );

  try {
    db.prepare(`INSERT INTO audit_logs (id, actor, action, target, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(
        `log_${Math.random().toString(36).slice(2, 10)}`,
        String(__auth.userId),
        "update_agent_data_access",
        id,
        JSON.stringify({ dataAccess: body?.dataAccess ?? currentAccess ?? {} }),
        req.headers.get("x-forwarded-for") ?? "127.0.0.1",
        new Date().toISOString()
      );
  } catch {
    /* audit tidak boleh menggagalkan penyimpanan konfigurasi */
  }

  // ── GERBANG ISOLASI (22 Agu 2026): sinkronisasi konfigurasi agent ke dock
  //    workspace agent OpenClaw. Agent WAJIB membaca file ini sebelum melayani.
  if (provider === "openclaw") {
    try {
      const { syncAgentDock } = await import("@/lib/dock-sync");
      const rowNow = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get(id) as Record<string, unknown>;
      syncAgentDock(rowNow);
    } catch {
      /* best effort — jangan sampai PATCH gagal gara-gara sync */
    }
  }

  const row = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get(id) as Record<string, unknown>;
  const access = db.prepare(`SELECT catalog_master, service_pricelist, product_media FROM ai_agent_data_access WHERE agent_id = ?`).get(id) as Record<string, unknown> | undefined;
  return NextResponse.json({ agent: mapAiAgentConfig({ ...row, ...access }), ...(generatedApiKey ? { apiKey: generatedApiKey } : {}) });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  const existing = db.prepare(`SELECT id FROM ai_agents WHERE id = ?`).get(id);
  if (!existing) {
    return NextResponse.json({ error: "AI Agent tidak ditemukan" }, { status: 404 });
  }
  try {
    snapshotAgent(db, id, { by: String(__auth.userId), source: "dashboard", note: "dihapus dari dashboard" });
  } catch { /* riwayat opsional */ }
  db.prepare(`DELETE FROM ai_agent_logs WHERE agent_id = ?`).run(id);
  db.prepare(`DELETE FROM ai_agents WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}