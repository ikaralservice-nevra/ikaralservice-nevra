const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const dataDir = path.join(root, ".data");
const backupDir = path.join(
  os.tmpdir(),
  `marketing-ikaral-data-build-${process.pid}-${Date.now()}`
);

let movedData = false;

function moveRuntimeDataOut() {
  if (!fs.existsSync(dataDir)) return;
  fs.renameSync(dataDir, backupDir);
  movedData = true;
  console.log("Production build: .data runtime dipisahkan sementara dari workspace build.");
}

function restoreRuntimeData() {
  if (!movedData) return;

  // Build boleh saja membuat .data kosong ketika modul runtime terinisialisasi.
  // Data tersebut bukan data produksi; hapus hanya direktori hasil build ini.
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  fs.renameSync(backupDir, dataDir);
  movedData = false;
  console.log("Production build: .data runtime asli dipulihkan.");
}

// 29 Sep 2026 — PERBAIKAN INSIDEN: versi lama memanggil process.exit() DI DALAM try,
// sehingga blok finally (restoreRuntimeData) TIDAK PERNAH jalan saat build gagal,
// dan .data runtime tertinggal di /tmp → aplikasi kehilangan database aslinya.
// Sekarang: JANGAN pernah exit di dalam try. Kumpulkan exitCode, restore di finally,
// baru keluar di baris paling akhir.
//
// ⚠️ WAJIB: hentikan service aplikasi dulu (`systemctl stop marketing-ig-uji`) sebelum
// build. Kalau aplikasi masih berjalan, proses yang masih memegang file DB akan tetap
// menulis ke inode lama (yang sudah dipindah ke /tmp), bukan ke .data yang baru.
let exitCode = 0;

try {
  moveRuntimeDataOut();

  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const build = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: root,
    env: { ...process.env, NODE_ENV: "production" },
    stdio: "inherit",
  });

  if (build.error) throw build.error;
  if (build.status !== 0) exitCode = build.status ?? 1;

  if (exitCode === 0) {
    const copy = spawnSync(process.execPath, [
      path.join(root, "scripts", "copy-standalone-assets.cjs"),
    ], {
      cwd: root,
      env: { ...process.env, NODE_ENV: "production" },
      stdio: "inherit",
    });

    if (copy.error) throw copy.error;
    if (copy.status !== 0) exitCode = copy.status ?? 1;
  }
} catch (err) {
  console.error("Production build gagal:", err);
  exitCode = 1;
} finally {
  restoreRuntimeData();
}

process.exit(exitCode);
