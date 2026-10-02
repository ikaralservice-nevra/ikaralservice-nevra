import crypto from "node:crypto";
import { getDb } from "./db";
import { decryptSecret } from "./crypto";

export type AgentScope = "catalog_master" | "service_pricelist" | "product_media";

export interface AgentAccess {
  catalog_master: boolean;
  service_pricelist: boolean;
  product_media: boolean;
}

export interface AgentProductScope {
  mode: "all" | "categories" | "products";
  categories: string[];
  productIds: string[];
  excludeCategories: string[];
}

/**
 * ── API AGENT (03 Sep 2026, perintah Kapten) ──
 * Lapisan akses untuk AGENT AI (Thex/OpenClaw & agent eksternal) via API key.
 * KEY: satu key publik (settings.public_api_key_enc), dikirim sebagai header `X-API-Key`.
 * READ: semua data relevan (produk, customer, order, payment, tracking, dashboard).
 * WRITE (transaksi): create order & trigger payment — hanya aktif bila
 * settings.agent_write_enabled = 1 (default 0 = OFF, fail-closed).
 * Keamanan by design: harga modal/margin TIDAK pernah dikirim ke agent.
 */

export function checkAgentApiKey(apiKey: string | null | undefined, agentId?: string | null): boolean {
  if (!apiKey) return false;
  try {
    const db = getDb();
    const row = agentId
      ? db.prepare(`SELECT api_key_enc AS key_enc FROM ai_agents WHERE id = ? AND active = 1`).get(agentId) as { key_enc?: string } | undefined
      : db.prepare(`SELECT public_api_key_enc AS key_enc FROM settings LIMIT 1`).get() as { key_enc?: string } | undefined;
    const stored = decryptSecret(String(row?.key_enc ?? ""));
    if (!stored) return false;
    const a = Buffer.from(String(apiKey));
    const b = Buffer.from(stored);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** Validasi key sekaligus mengambil permission agent. X-Agent-Id wajib agar
 * key tidak dapat dipakai ambigu sebagai public/settings key. */
export function getAgentAccess(
  apiKey: string | null | undefined,
  agentId: string | null | undefined
): AgentAccess | null {
  if (!agentId || !checkAgentApiKey(apiKey, agentId)) return null;
  try {
    const row = getDb().prepare(`
      SELECT catalog_master, service_pricelist, product_media
      FROM ai_agent_data_access WHERE agent_id = ?
    `).get(agentId) as Record<string, unknown> | undefined;
    return {
      catalog_master: Number(row?.catalog_master ?? 0) === 1,
      service_pricelist: Number(row?.service_pricelist ?? 0) === 1,
      product_media: Number(row?.product_media ?? 0) === 1,
    };
  } catch {
    return null;
  }
}

export function requireAgentScope(
  apiKey: string | null | undefined,
  agentId: string | null | undefined,
  scope: AgentScope
): { ok: true; access: AgentAccess } | { ok: false; status: 401 | 403; error: string } {
  const access = getAgentAccess(apiKey, agentId);
  if (!access) return { ok: false, status: 401, error: "Invalid or missing API key / X-Agent-Id" };
  if (!access[scope]) return { ok: false, status: 403, error: `Agent tidak memiliki scope ${scope}` };
  return { ok: true, access };
}

export function getAgentProductScope(agentId: string): AgentProductScope {
  try {
    const row = getDb().prepare(`SELECT product_scope FROM ai_agents WHERE id = ? AND active = 1`).get(agentId) as { product_scope?: string } | undefined;
    const parsed = JSON.parse(String(row?.product_scope ?? "{}")) as Record<string, unknown>;
    return {
      mode: parsed.mode === "categories" || parsed.mode === "products" ? parsed.mode : "all",
      categories: Array.isArray(parsed.categories) ? parsed.categories.map(String) : [],
      productIds: Array.isArray(parsed.productIds) ? parsed.productIds.map(String) : [],
      excludeCategories: Array.isArray(parsed.excludeCategories) ? parsed.excludeCategories.map(String) : [],
    };
  } catch {
    return { mode: "all", categories: [], productIds: [], excludeCategories: [] };
  }
}

export function getAgentDataAccess(agentId: string): AgentAccess {
  try {
    const row = getDb().prepare(`
      SELECT catalog_master, service_pricelist, product_media
      FROM ai_agent_data_access WHERE agent_id = ?
    `).get(agentId) as Record<string, unknown> | undefined;
    return {
      catalog_master: Number(row?.catalog_master ?? 0) === 1,
      service_pricelist: Number(row?.service_pricelist ?? 0) === 1,
      product_media: Number(row?.product_media ?? 0) === 1,
    };
  } catch {
    return { catalog_master: false, service_pricelist: false, product_media: false };
  }
}

export function productIsInAgentScope(product: Record<string, unknown>, scope: AgentProductScope): boolean {
  const category = String(product.category ?? "").toLowerCase();
  if (scope.excludeCategories.some((item) => item.toLowerCase() === category)) return false;
  if (scope.mode === "categories") return scope.categories.some((item) => item.toLowerCase() === category);
  if (scope.mode === "products") return scope.productIds.includes(String(product.id ?? ""));
  return true;
}

export function agentWriteEnabled(): boolean {
  try {
    const db = getDb();
    const row = db
      .prepare(`SELECT agent_write_enabled FROM settings LIMIT 1`)
      .get() as { agent_write_enabled?: number } | undefined;
    return Number(row?.agent_write_enabled ?? 0) === 1;
  } catch {
    return false;
  }
}

export function nextInvoiceCode(db: ReturnType<typeof getDb>): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const prefix = `INV-${year}${month}`;
  const row = db
    .prepare(`SELECT code FROM orders WHERE code LIKE ? ORDER BY code DESC LIMIT 1`)
    .get(`${prefix}-%`) as { code: string } | undefined;
  let seq = 1;
  if (row) {
    const m = row.code.match(/-(\d+)$/);
    if (m) seq = Number(m[1]) + 1;
  }
  return `${prefix}-${String(seq).padStart(5, "0")}`;
}
