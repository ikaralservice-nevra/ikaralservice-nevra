/**
 * 07 Des 2026 (perintah Kapten): audit trail sumber harga per balasan AI.
 * Setiap blok harga yang dibangun untuk prompt dicatat: sumber, jumlah item, dan
 * query-nya — supaya klaim "harga asal-asal" bisa dibuktikan dengan data.
 * Tabel dibuat idempoten (CREATE TABLE IF NOT EXISTS) — tidak mengubah migrasi lama.
 */
import { getDb } from "./db";

export type PriceSourceKind =
  | "produk_service_pricelist" // produk.ikaral.id master data service (paten utk service)
  | "pos_services"             // POS /api/v1/services (fallback)
  | "legacy_service_api"       // service.ikaral.id (fallback lama)
  | "pos_live_produk"          // POS live per cabang (katalog sales Nevra)
  | "catalog_local";           // tabel products lokal

let ensured = false;
function ensureTable(): void {
  if (ensured) return;
  try {
    getDb().exec(
      "CREATE TABLE IF NOT EXISTS price_source_logs (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT," +
        "kind TEXT NOT NULL," +
        "agent_hint TEXT NOT NULL DEFAULT ''," +
        "query TEXT NOT NULL DEFAULT ''," +
        "item_count INTEGER NOT NULL DEFAULT 0," +
        "detail TEXT NOT NULL DEFAULT ''," +
        "created_at TEXT NOT NULL" +
        ")"
    );
    ensured = true;
  } catch { /* logging tidak boleh menjatuhkan alur balasan */ }
}

export function logPriceSource(
  kind: PriceSourceKind,
  query: string,
  itemCount: number,
  detail = "",
  agentHint = ""
): void {
  try {
    ensureTable();
    getDb()
      .prepare(
        "INSERT INTO price_source_logs (kind, agent_hint, query, item_count, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(
        kind,
        String(agentHint ?? "").slice(0, 60),
        String(query ?? "").slice(0, 200),
        Number(itemCount) || 0,
        String(detail ?? "").slice(0, 300),
        new Date().toISOString()
      );
  } catch { /* logging opsional */ }
}
