import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso, logProductHistory } from "@/lib/db";
import { mapProduct } from "@/lib/mappers";
import { normalizeProductName } from "@/lib/utils";
import type { Product } from "@/lib/types";

export const dynamic = "force-dynamic";

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const category = searchParams.get("category")?.trim() ?? "";

  let sql = `SELECT id, sku, name, description, price, brand, stock, category, active, image, sold, selling_points, unit, created_at FROM products WHERE 1=1`;
  const params: (string | number)[] = [];

  if (q) {
    sql += ` AND (name LIKE ? OR sku LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`);
  }
  if (category) {
    sql += ` AND category = ?`;
    params.push(category);
  }
  sql += ` ORDER BY created_at DESC`;

  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  const products = rows.map((row) => mapProduct(row, false));

  const categories = db
    .prepare(`SELECT DISTINCT category FROM products ORDER BY category`)
    .all() as { category: string }[];

  return NextResponse.json({ products, categories: categories.map((c) => c.category) });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json()) as Partial<Product>;

  if (!body.name?.trim()) {
    return NextResponse.json({ error: "Nama produk wajib diisi" }, { status: 400 });
  }

  const id = uid("prod");
  const name = normalizeProductName(body.name);
  const sku = body.sku?.trim() || `SKU-${Math.floor(Math.random() * 9000) + 1000}`;
  const price = body.price ?? 0;
  const cost = body.cost ?? 0;
  const brand = body.brand?.trim() || "";
  const stock = body.stock ?? 0;
  const category = body.category?.trim() || "Umum";
  const description = body.description?.trim() || "";
  const sellingPoints = body.sellingPoints?.trim() || "";
  const unit = body.unit?.trim() || "pcs";
  const active = body.active === undefined ? true : body.active;
  const image = typeof body.image === "string" ? body.image : null;
  const createdAt = nowIso(0, new Date().getHours(), new Date().getMinutes());

  db.prepare(
    `INSERT INTO products (id, sku, name, description, price, cost, brand, stock, category, active, image, sold, selling_points, unit, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).run(id, sku, name, description, price, cost, brand, stock, category, active ? 1 : 0, image, sellingPoints, unit, createdAt);

  logProductHistory([
    { productId: id, field: "created", newValue: name, source: "manual", actor: __auth.userId },
    { productId: id, field: "cost", oldValue: 0, newValue: cost, source: "manual", actor: __auth.userId },
    { productId: id, field: "price", oldValue: 0, newValue: price, source: "manual", actor: __auth.userId },
    { productId: id, field: "stock", oldValue: 0, newValue: stock, source: "manual", actor: __auth.userId },
  ]);

  const row = db.prepare(`SELECT * FROM products WHERE id = ?`).get(id) as Record<string, unknown>;
  return NextResponse.json({ product: mapProduct(row) });
}