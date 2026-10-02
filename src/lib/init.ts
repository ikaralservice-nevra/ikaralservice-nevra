import { ensureSchema, seedAiProvidersIfEmpty, seedSettingsIfEmpty, seedUsersIfEmpty } from "./db";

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
}
