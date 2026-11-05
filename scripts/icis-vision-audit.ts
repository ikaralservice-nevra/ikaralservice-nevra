/* Audit massal gambar ICIS — label isi gambar via vision AI (5 Nov 2026, perintah Kapten).
 * Baca groups.json (hash -> daftar nama file), kirim tiap gambar unik ke Gemini/OpenAI,
 * simpan hasil JSON: hash -> {jenis, merek, model, desc, raw}.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { callVision } from "../src/lib/ai";

const BACKUP = "/root/backups/icis-image-audit-20261105-1750";
const UNIQ = "/root/.openclaw/workspace/.audit-icis/uniq";
const OUT = join(BACKUP, "vision-labels.json");
const GROUPS: Record<string, string[]> = JSON.parse(readFileSync(join(BACKUP, "groups.json"), "utf8"));

const done: Record<string, any> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};

const SYSTEM = "Kamu auditor katalog toko HP/sparepart. Identifikasi isi foto produk. Jawab HANYA satu baris format: jenis-barang|merek|tipe-model-bila-terlihat|deskripsi-singkat. Bila bukan foto produk (label, resi, spanduk, dokumen), tulis: DOKUMEN|<jenis dokumen>. Bila gambar kosong/rusak, tulis: KOSONG.";

const hashes = Object.keys(GROUPS).filter((h) => !done[h]);
console.log(`total uniq: ${Object.keys(GROUPS).length} | sisa: ${hashes.length}`);

async function analyzeOne(hash: string): Promise<void> {
  const file = readdirSync(UNIQ).find((f) => f.startsWith(hash + "."));
  if (!file) { done[hash] = { err: "file tidak ada" }; return; }
  const ext = file.split(".").pop()?.toLowerCase() || "webp";
  const buf = readFileSync(join(UNIQ, file));
  const mediaType = ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "image/webp";
  const providers: [any, string][] = [
    ["gemini", "gemini-3.5-flash"],
    ["openai", "gpt-4o-mini"],
  ];
  let lastErr = "";
  for (const [provider, model] of providers) {
    try {
      const txt = await callVision(provider, model, SYSTEM, "Identifikasi barang di foto ini.", [{ data: buf.toString("base64"), mediaType }], 120, 0.2);
      const parts = String(txt).trim().split("\n")[0].split("|").map((s) => s.trim());
      done[hash] = { jenis: parts[0] || "", merek: parts[1] || "", model: parts[2] || "", desc: parts[3] || "", raw: String(txt).trim().slice(0, 200), provider };
      writeFileSync(OUT, JSON.stringify(done, null, 0));
      return;
    } catch (e: any) {
      lastErr = String(e?.message || e).slice(0, 120);
    }
  }
  done[hash] = { err: lastErr || "semua provider gagal" };
  writeFileSync(OUT, JSON.stringify(done, null, 0));
}

async function main() {
  let idx = 0;
  const queue = [...hashes];
  async function worker() {
    while (queue.length) {
      const h = queue.shift()!;
      await analyzeOne(h);
      idx++;
      if (idx % 25 === 0) console.log(`progress ${idx}/${hashes.length}`);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log("SELESAI. total:", Object.keys(done).length, "| error:", Object.values(done).filter((d: any) => d.err).length);
}
main().catch((e) => { console.error("FATAL", e); process.exit(1); });
