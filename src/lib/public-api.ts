/**
 * ── API PUBLIK KATALOG (29 Agu 2026, perintah Kapten) ──
 * Akses data produk untuk AGENT LUAR (LORD/Atlas/teknisi/dll) via API key.
 * KEAMANAN BY DESIGN: hanya sku, nama, kategori, HARGA JUAL, stok —
 * harga modal & margin TIDAK PERNAH dikirim.
 */
import crypto from "node:crypto";
import { getDb } from "./db";
import { decryptSecret } from "./crypto";

export function checkPublicApiKey(apiKey: string | null | undefined, agentId?: string | null): boolean {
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

export interface PublicProduct {
  sku: string;
  name: string;
  brand: string;
  category: string;
  price: number;
  stock: number;
  unit?: string;
}

/** Field publik aman — TANPA cost/margin. */
export function toPublicProduct(r: Record<string, unknown>): PublicProduct {
  return {
    sku: String(r.sku ?? ""),
    name: String(r.name ?? ""),
    brand: String(r.brand ?? ""),
    category: String(r.category ?? "Umum"),
    price: Number(r.price ?? 0),
    stock: Number(r.stock ?? 0),
    unit: String(r.unit ?? "pcs"),
  };
}
