import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso, logProductHistory } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * POST /api/products/bulk-price — ubah harga jual MASSAL dari margin %.
 * Body: { margin, scope:{type,value}, branch?: "Palu"|"Tondano" }
 * Rumus: harga_jual = round(modal_cabang × (1 + margin/100)).
 * Bila branch diisi, modal diambil dari product_branch_prices cabang tsb.
 */
export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const body = (await req.json().catch(() => null)) as {
    margin?: number;
    scope?: { type?: string; value?: string };
    branch?: string;
  } | null;

  const margin = Number(body?.margin);
  if (!Number.isFinite(margin) || margin < -99 || margin > 100000) {
    return NextResponse.json({ error: "Margin harus angka antara -99 dan 100000" }, { status: 400 });
  }
  const scopeType = body?.scope?.type ?? "all";
  const scopeValue = body?.scope?.value?.trim() ?? "";
  const branch = String(body?.branch ?? "").trim();

  let sql: string;
  let params: (string | number)[];

  if (branch) {
    sql = `SELECT p.id, p.name, p.cost AS product_cost, p.price AS product_price,
                  b.cost AS branch_cost, b.price AS branch_price, b.stock AS branch_stock
           FROM products p
           LEFT JOIN product_branch_prices b
             ON b.product_id = p.id AND b.branch = ?
           WHERE p.active = 1 AND COALESCE(NULLIF(b.cost,0), p.cost) > 0`;
    params = [branch];
  } else {
    sql = `SELECT p.id, p.name, p.cost AS product_cost, p.price AS product_price,
                  NULL AS branch_cost, NULL AS branch_price, NULL AS branch_stock
           FROM products p WHERE p.active = 1 AND p.cost > 0`;
    params = [];
  }

  if (scopeType === "category" && scopeValue) {
    sql += ` AND p.category = ?`;
    params.push(scopeValue);
  } else if (scopeType === "brand" && scopeValue) {
    sql += ` AND p.brand = ?`;
    params.push(scopeValue);
  } else if (scopeType === "product" && scopeValue) {
    sql += ` AND p.id = ?`;
    params.push(scopeValue);
  }

  const defaultBranch =
    (db.prepare(`SELECT default_price_branch FROM settings WHERE id = 'set'`).get() as
      | { default_price_branch?: string }
      | undefined)?.default_price_branch || "Palu";

  const rows = db.prepare(sql).all(...params) as {
    id: string;
    name: string;
    product_cost: number;
    product_price: number;
    branch_cost: number | null;
    branch_price: number | null;
    branch_stock: number | null;
  }[];
  const factor = 1 + margin / 100;

  const upProduct = db.prepare(`UPDATE products SET price = ? WHERE id = ?`);
  const upBranch = db.prepare(
    `INSERT INTO product_branch_prices (product_id, branch, cost, price, stock, margin, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(product_id, branch) DO UPDATE SET
       cost = excluded.cost, price = excluded.price, stock = excluded.stock,
       margin = excluded.margin, updated_at = excluded.updated_at`
  );

  db.exec("BEGIN");
  try {
    let updated = 0;
    let skipped = 0;
    for (const r of rows) {
      const cost = Number(branch ? r.branch_cost ?? r.product_cost : r.product_cost) || 0;
      if (cost <= 0) {
        skipped += 1;
        continue;
      }
      const newPrice = Math.round(cost * factor);
      // Harga default katalog hanya diubah bila cabang yang dipilih = default.
      // Harga cabang lain tetap tersimpan di product_branch_prices.
      if (!branch || branch === defaultBranch) {
        upProduct.run(newPrice, r.id);
        logProductHistory([
          {
            productId: r.id,
            field: "price",
            oldValue: r.product_price,
            newValue: newPrice,
            source: `bulk_price${branch ? `:${branch}` : ""}`,
            actor: auth.userId,
          },
        ]);
      }
      if (branch) {
        upBranch.run(
          r.id,
          branch,
          cost,
          newPrice,
          Number(r.branch_stock ?? 0),
          margin,
          nowIso()
        );
        logProductHistory([
          {
            productId: r.id,
            field: `price:${branch}`,
            oldValue: r.branch_price ?? r.product_price,
            newValue: newPrice,
            source: `bulk_price:${branch}`,
            actor: auth.userId,
          },
        ]);
      }
      updated += 1;
    }
    db.exec("COMMIT");
    return NextResponse.json({
      updated,
      skipped,
      margin,
      branch: branch || null,
      factor: Number(factor.toFixed(4)),
      scope: { type: scopeType, value: scopeValue || null },
      totalAffected: rows.length,
    });
  } catch (e) {
    db.exec("ROLLBACK");
    return NextResponse.json({ error: (e as Error).message || "Gagal ubah harga" }, { status: 500 });
  }
}
