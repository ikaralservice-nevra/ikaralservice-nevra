/**
 * Regression test (07 Des 2026, perintah Kapten):
 * 1. Sumber pricelist service PATEN = produk.ikaral.id (API master data service).
 * 2. Harga modal/margin TIDAK BOLEH muncul di konteks yang dibangun untuk agent.
 * Jalankan: node tests/service-price-source.test.cjs
 */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

// muat .env aplikasi (tanpa menimpa env yang sudah ada)
const envPath = path.join(__dirname, "..", ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
  }
}

const readSrc = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

(async () => {
  // ── 1. Guard masking: modul konteks agent tidak boleh menyentuh kolom cost/margin ──
  for (const rel of [
    "src/lib/produk-pricelist.ts",
    "src/lib/service-pricelist.ts",
  ]) {
    const src = readSrc(rel);
    assert.ok(!/\bcost\b/.test(src), rel + " memuat token 'cost' — kolom modal tidak boleh masuk konteks agent");
    assert.ok(!/\bmargin\b/.test(src), rel + " memuat token 'margin' — margin tidak boleh masuk konteks agent");
    assert.ok(!/harga_modal/.test(src), rel + " memuat 'harga_modal'");
  }

  // ── 2. Halaman & agent memakai sumber yang sama: produk.ikaral.id ──
  const pageSrc = readSrc("src/app/api/service-pricelist/route.ts");
  assert.ok(pageSrc.includes('host !== "produk.ikaral.id"'), "guard halaman harus mengizinkan produk.ikaral.id saja");
  const libSrc = readSrc("src/lib/service-pricelist.ts");
  assert.ok(libSrc.includes("/api/v1/public/pricelist/"), "agent harus memakai API pricelist produk.ikaral.id");

  // ── 3. Uji live: fetch pricelist produk.ikaral.id + validasi bentuk data ──
  // (kontrak yang sama dengan yang dikonsumsi src/lib/service-pricelist.ts)
  const base = (process.env.PRODUK_SERVICE_API_URL || "https://produk.ikaral.id").replace(/\/+$/, "");
  const token = (process.env.PRODUK_SERVICE_API_TOKEN || "").trim();
  assert.ok(token, "PRODUK_SERVICE_API_TOKEN wajib ada di .env");
  const items = [];
  for (const platform of ["APPLE", "ANDROID"]) {
    const res = await fetch(base + "/api/v1/public/pricelist/" + platform + "?limit=5000", {
      headers: { Accept: "application/json", "x-api-key": token },
      signal: AbortSignal.timeout(20000),
    });
    const json = await res.json();
    assert.ok(res.ok && json.success && Array.isArray(json.data), "pricelist " + platform + " gagal: HTTP " + res.status);
    for (const raw of json.data) {
      const total = raw.totalPrice == null ? (Number(raw.partPrice) || 0) + (Number(raw.servicePrice) || 0) : Number(raw.totalPrice) || 0;
      if (!total || !String(raw.model ?? "").trim()) continue;
      items.push({
        model: String(raw.model),
        harga: total,
        garansi: String(raw.warranty ?? "-"),
        stok: Number(raw.stock) || 0,
        status: String(raw.status ?? ""),
      });
    }
  }
  assert.ok(items.length > 500, "pricelist produk.ikaral.id harus berisi >500 item, dapat " + items.length);
  const sample = items.slice(0, 50);
  for (const it of sample) {
    assert.ok(it.harga > 0, "item tanpa harga harus dibuang: " + it.model);
    assert.ok(typeof it.garansi === "string" && it.garansi.length > 0, "garansi wajib tampil: " + it.model);
    assert.ok(!JSON.stringify(it).includes("cost"), "cost bocor di JSON item");
  }
  const withApple = items.filter((x) => /iphone/i.test(x.model));
  assert.ok(withApple.length > 100, "master data service iPhone harus tersedia, dapat " + withApple.length);

  console.log("OK tests/service-price-source.test.cjs — items:", items.length, "| apple models:", withApple.length);
  process.exit(0);
})().catch((e) => {
  console.error("FAIL:", e && e.message ? e.message : e);
  process.exit(1);
});
