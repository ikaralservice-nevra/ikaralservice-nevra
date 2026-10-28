import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { getBranchPrices } from "@/lib/master";

export const dynamic = "force-dynamic";

/**
 * GET /api/products/history?productId=... | ?masterItemId=...
 * 28 Okt 2026 — panel "icon mata" (perintah Kapten):
 * histori perubahan + harga modal & harga jual per cabang + supplier.
 * Data `cost`/`harga_beli` hanya untuk owner/admin (role user = monitoring).
 */
export async function GET(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const sp = new URL(req.url).searchParams;
  const productId = sp.get("productId")?.trim() ?? "";
  const masterItemId = sp.get("masterItemId")?.trim() ?? "";
  if (!productId && !masterItemId) {
    return NextResponse.json(
      { error: "productId atau masterItemId wajib diisi" },
      { status: 400 }
    );
  }
  const canSeeCost = auth.role === "owner" || auth.role === "admin";

  const idWhere: string[] = [];
  const params: string[] = [];
  if (productId) {
    idWhere.push("product_id = ?");
    params.push(productId);
  }
  if (masterItemId) {
    idWhere.push("master_item_id = ?");
    params.push(masterItemId);
  }
  const costFilter = canSeeCost ? "" : `AND field <> 'cost'`;

  const history = db
    .prepare(
      `SELECT id, product_id, master_item_id, field, old_value, new_value, source, actor, created_at
       FROM product_history
       WHERE (${idWhere.join(" OR ")}) ${costFilter}
       ORDER BY created_at DESC, id DESC
       LIMIT 200`
    )
    .all(...params) as Record<string, unknown>[];

  // Harga per cabang (produk)
  let branchPrices: Record<string, { cost?: number; price: number; stock: number }> = {};
  if (productId) {
    branchPrices = getBranchPrices([productId])[productId] ?? {};
    if (!canSeeCost) {
      for (const key of Object.keys(branchPrices)) delete branchPrices[key].cost;
    }
  }

  // Supplier: via foto galeri yang terhubung ke master
  let supplier = "";
  if (productId) {
    const row = db
      .prepare(
        `SELECT m.supplier FROM gallery g
         JOIN master_items m ON m.id = g.master_item_id
         WHERE g.product_id = ? AND COALESCE(m.supplier,'') <> '' LIMIT 1`
      )
      .get(productId) as { supplier?: string } | undefined;
    supplier = row?.supplier ?? "";
  }

  // Detail master bila query per master item
  let master: Record<string, unknown> | null = null;
  if (masterItemId) {
    master =
      (db
        .prepare(
          `SELECT id, kode_barang, nama, kategori, supplier, harga_beli, margin, harga_jual,
                  stok, stok_min, barcode, cabang, imported_at
           FROM master_items WHERE id = ?`
        )
        .get(masterItemId) as Record<string, unknown> | undefined) ?? null;
    if (master && !canSeeCost) master.harga_beli = null;
    if (master && !canSeeCost) master.margin = null;
  }

  return NextResponse.json({ history, branchPrices, supplier, master });
}
