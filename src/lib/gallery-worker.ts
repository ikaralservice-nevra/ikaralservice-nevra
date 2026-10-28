import { autoNameGallery } from "./master";

/**
 * 28 Okt 2026 — WORKER GALERI OTOMATIS (Fase B, perintah Kapten).
 * Foto baru yang belum diproses otomatis dianalisis AI:
 * vision → cocokkan Master Barang POS → publish ke katalog bila yakin
 * (skor ≥ 0.9 / kode sama persis); bila tidak yakin → status review manual.
 * Foto yang sudah diproses TIDAK diproses ulang (ai_processed_at/ai_source).
 * Web search TIDAK pernah auto-publish (wajib review manual).
 *
 * Jalan di dalam service marketing-ikaral (interval 30 detik, max 8 foto/tick).
 * Matikan sementara dengan env GALLERY_WORKER=off.
 */

let running = false;

export function startGalleryWorker() {
  // Guard global: modul bisa ter-bundle ganda oleh Next.js dalam satu proses.
  const g = globalThis as { __galleryWorkerStarted?: boolean };
  if (g.__galleryWorkerStarted) return;
  if (process.env.GALLERY_WORKER === "off") {
    console.log("[gallery-worker] dimatikan via env GALLERY_WORKER=off");
    return;
  }
  g.__galleryWorkerStarted = true;

  const tick = async () => {
    if (running) return; // jangan tumpuk bila tick sebelumnya masih jalan
    running = true;
    try {
      const res = await autoNameGallery({ limit: 8, publish: true });
      if (res.processed > 0) {
        console.log(
          `[gallery-worker] diproses ${res.processed} foto, publish ${res.published}: ` +
            res.results.map((r) => `${r.id}=${r.status}`).join(", ")
        );
      }
    } catch (e) {
      console.warn("[gallery-worker]", e instanceof Error ? e.message : String(e));
    } finally {
      running = false;
    }
  };

  setTimeout(tick, 15_000); // mulai 15 detik setelah service hidup
  setInterval(tick, 30_000); // 30 detik: batch besar (250 foto) selesai ±15–25 menit
  console.log("[gallery-worker] aktif — polling foto baru tiap 30 detik (max 8/tick)");
}
