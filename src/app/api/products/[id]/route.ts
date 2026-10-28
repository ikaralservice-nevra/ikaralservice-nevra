import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso, logProductHistory } from "@/lib/db";
import { mapProduct } from "@/lib/mappers";
import { normalizeProductName } from "@/lib/utils";
import type { Product } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json()) as Partial<Product>;

  const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });
  }

  const name = body.name?.trim() ? normalizeProductName(body.name) : String(existing.name);
  const sku = body.sku?.trim() ?? String(existing.sku);
  const description = body.description ?? String(existing.description);
  const price = body.price ?? Number(existing.price);
  const cost = body.cost ?? Number(existing.cost ?? 0);
  const brand = body.brand?.trim() ?? String(existing.brand ?? "");
  const stock = body.stock ?? Number(existing.stock);
  const category = body.category ?? String(existing.category);
  const sellingPoints = body.sellingPoints ?? String(existing.selling_points ?? "");
  const unit = body.unit ?? String(existing.unit ?? "pcs");
  const active = body.active === undefined ? Number(existing.active) === 1 : body.active;
  const image = typeof body.image === "string" ? body.image : (existing.image as string | null) ?? null;

  db.prepare(
    `UPDATE products SET name = ?, sku = ?, description = ?, price = ?, cost = ?, brand = ?, stock = ?, category = ?, selling_points = ?, unit = ?, active = ?, image = ? WHERE id = ?`
  ).run(name, sku, description, price, cost, brand, stock, category, sellingPoints, unit, active ? 1 : 0, image, id);

  // Histori perubahan (icon mata): catat field yang berubah saja.
  const diff: import("@/lib/db").HistoryEntryInput[] = [];
  const cmp: [string, unknown, unknown][] = [
    ["name", existing.name, name],
    ["cost", Number(existing.cost ?? 0), Number(cost)],
    ["price", Number(existing.price ?? 0), Number(price)],
    ["stock", Number(existing.stock ?? 0), Number(stock)],
  ];
  for (const [field, before, after] of cmp) {
    if (String(before) !== String(after)) {
      diff.push({ productId: id, field, oldValue: before as string | number, newValue: after as string | number, source: "manual", actor: __auth.userId });
    }
  }
  logProductHistory(diff);

  const row = db.prepare(`SELECT * FROM products WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ product: mapProduct(row) });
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

  const existing = db.prepare(`SELECT id, name FROM products WHERE id = ?`).get(id);
  if (!existing) {
    return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });
  }
  db.prepare(`DELETE FROM products WHERE id = ?`).run(id);
  logProductHistory([
    { productId: id, field: "deleted", oldValue: String((existing as { name?: string }).name ?? id), newValue: null, source: "manual", actor: __auth.userId },
  ]);
  return NextResponse.json({ ok: true });
}