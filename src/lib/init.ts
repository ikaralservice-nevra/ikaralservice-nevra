import { ensureSchema, seedAiProvidersIfEmpty, seedSettingsIfEmpty, seedUsersIfEmpty } from "./db";
import { startGalleryWorker } from "./gallery-worker";

// 21 Agu 2026: seedDatabase() & seedAiAgentsIfEmpty() DIHAPUS dari initDb —
// data contoh (produk skincare demo, customer dummy, agent demo) TIDAK boleh
// muncul otomatis lagi. Kapten minta semua data contoh dihapus & sistem bersih.
let initialized = false;

export function initDb() {
  if (initialized) return;
  ensureSchema();
  seedAiProvidersIfEmpty();
  seedSettingsIfEmpty();
  seedUsersIfEmpty();
  initialized = true;
  // 28 Okt 2026 — Fase B: worker galeri otomatis (foto baru → AI → katalog).
  startGalleryWorker();
}
