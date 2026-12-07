"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const DB = "/opt/marketing-ikaral/.data/ikaral.db";
const DATA = "/tmp/apple-products.json";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dir = path.join("/opt/marketing-ikaral/.data/backup-products-2026-12-05", stamp);
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

const db = new DatabaseSync(DB);
db.exec("PRAGMA foreign_keys = ON");

// 1) Backup konsisten seluruh DB + ekspor tabel produk.
db.exec(`VACUUM INTO '${path.join(dir, "ikaral-before-apple.db").replace(/'/g, "''")}'`);
const old = db.prepare("SELECT * FROM products").all();
fs.writeFileSync(path.join(dir, "products-before.json"), JSON.stringify(old, null, 2), { mode: 0o600 });

const rows = JSON.parse(fs.readFileSync(DATA, "utf8"));
if (!Array.isArray(rows) || rows.length !== 1016) throw new Error("data Excel tidak valid: " + (rows && rows.length));

const now = new Date().toISOString();
const insert = db.prepare(`INSERT INTO products
  (id, sku, name, description, price, cost, brand, stock, category, active, image, sold, created_at, selling_points, unit, variant_group, margin)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

let inserted = 0;
function tx() {
  // 2) Arsipkan semua produk lama, lalu kosongkan katalog.
  db.exec("INSERT INTO products_archive SELECT * FROM products");
  db.exec("DELETE FROM products");
  // 3) Impor data Apple dari Excel.
  const ids = new Set();
  for (const r of rows) {
    let id;
    do { id = "prod_" + crypto.randomBytes(5).toString("hex"); } while (ids.has(id));
    ids.add(id);
    const cost = Math.max(0, Math.round(Number(r.cost) || 0));
    const price = Math.max(0, Math.round(Number(r.price) || 0));
    const margin = cost > 0 ? Math.round(((price - cost) / cost) * 10000) / 100 : 0;
    insert.run(
      id, String(r.sku), String(r.name), String(r.description || ""),
      price, cost, "", Math.max(0, Math.round(Number(r.stock) || 0)),
      String(r.category || ""), 1, null, 0, now, "", "pcs", "", margin
    );
    inserted++;
  }
}
db.exec("BEGIN");
try { tx(); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }

const active = db.prepare("SELECT COUNT(*) n FROM products WHERE active=1").get().n;
const total = db.prepare("SELECT COUNT(*) n FROM products").get().n;
const stock = db.prepare("SELECT SUM(stock) s FROM products WHERE active=1").get().s;
const cats = db.prepare("SELECT COUNT(DISTINCT category) n FROM products WHERE active=1").get().n;
const sample = db.prepare("SELECT sku,name,price,cost,stock,category FROM products ORDER BY rowid LIMIT 3").all();
console.log(JSON.stringify({ inserted, active, total, stock, categories: cats, archive_old: old.length, backup: dir, sample }, null, 1));
