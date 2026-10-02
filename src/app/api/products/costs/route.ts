import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Harga modal adalah data privat toko.
 * Endpoint ini sengaja terpisah dari katalog biasa agar cost tidak ikut
 * terkirim ke browser/agent hanya karena user membuka daftar produk.
 * Hanya owner dan admin yang boleh meminta harga modal.
 */
export async function GET(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json(
      { error: "Harga modal hanya dapat diakses owner atau admin." },
      { status: 403 }
    );
  }

  const db = getDb();
  const { searchParams } = new URL(req.url);
  const ids = [...new Set(
    (searchParams.get("ids") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
  )];

  const rows = ids.length
    ? (db
        .prepare(
          `SELECT id, cost FROM products WHERE id IN (${ids.map(() => "?").join(",")})`
        )
        .all(...ids) as { id: string; cost: number }[])
    : (db.prepare(`SELECT id, cost FROM products ORDER BY created_at DESC`).all() as {
        id: string;
        cost: number;
      }[]);

  const costs: Record<string, number> = {};
  for (const row of rows) costs[String(row.id)] = Number(row.cost ?? 0);
  return NextResponse.json({ costs });
}