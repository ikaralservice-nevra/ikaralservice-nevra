import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * POST /api/products/bulk-price — ubah harga jual MASSAL dari margin % (perintah Kapten 3 Sep 2026).
 * Body: { margin: number, scope: { type: "all"|"category"|"brand", value?: string } }
 * Rumus: harga_jual = round(modal * (1 + margin/100)). Hanya produk dengan modal > 0 yang diubah.
 * Contoh: modal 100.000, margin 20% → harga jual 120.000.
 * Hanya owner/admin (requireAuth POST).
 */
export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const body = (await req.json().catch(() => null)) as {
    margin?: number;
    scope?: { type?: string; value?: string };
  } | null;

  const margin = Number(body?.margin);
  if (!Number.isFinite(margin) || margin < -99 || margin > 100000) {
    return NextResponse.json({ error: "Margin harus angka antara -99 dan 100000" }, { status: 400 });
  }
  const scopeType = body?.scope?.type ?? "all";
  const scopeValue = body?.scope?.value?.trim() ?? "";

  let sql = `SELECT id, name, cost, price FROM products WHERE active = 1 AND cost > 0`;
  const params: string[] = [];
  if (scopeType === "category" && scopeValue) {
    sql += ` AND category = ?`;
    params.push(scopeValue);
  } else if (scopeType === "brand" && scopeValue) {
    sql += ` AND brand = ?`;
    params.push(scopeValue);
  }

  const rows = db.prepare(sql).all(...params) as { id: string; name: string; cost: number; price: number }[];
  const factor = 1 + margin / 100;

  db.exec("BEGIN");
  try {
    let updated = 0;
    let skipped = 0;
    const up = db.prepare(`UPDATE products SET price = ? WHERE id = ?`);
    for (const r of rows) {
      const cost = Number(r.cost ?? 0);
      if (cost <= 0) { skipped++; continue; }
      const newPrice = Math.round(cost * factor);
      up.run(newPrice, r.id);
      updated++;
    }
    db.exec("COMMIT");
    return NextResponse.json({
      updated,
      skipped,
      margin,
      factor: Number(factor.toFixed(4)),
      scope: { type: scopeType, value: scopeValue || null },
      totalAffected: rows.length,
    });
  } catch (e) {
    db.exec("ROLLBACK");
    return NextResponse.json({ error: (e as Error).message || "Gagal ubah harga" }, { status: 500 });
  }
}
