const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const standalone = path.join(root, ".next", "standalone");

if (!fs.existsSync(standalone)) {
  throw new Error("Folder .next/standalone tidak ditemukan. Jalankan next build terlebih dahulu.");
}

function copyDirectory(source, target) {
  fs.cpSync(source, target, { recursive: true, force: true });
}

copyDirectory(path.join(root, "public"), path.join(standalone, "public"));
copyDirectory(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"));

// Secret runtime hanya dibaca oleh systemd EnvironmentFile dari root deploy.
// Jangan ikut mengirim .env ke artefak standalone.
for (const secretFile of [".env", ".env.local", ".env.production"]) {
  const target = path.join(standalone, secretFile);
  if (fs.existsSync(target)) fs.rmSync(target, { force: true });
}

// Data bisnis, sesi WA, dan media harus tetap berada di volume runtime
// persisten, bukan di dalam artefak build.
const standaloneData = path.join(standalone, ".data");
if (fs.existsSync(standaloneData)) {
  fs.rmSync(standaloneData, { recursive: true, force: true });
}
console.log("Standalone assets copied: public and .next/static");