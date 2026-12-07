// NEVRA COD — pickup.ts
// Sequence pesan otomatis setelah barang diambil & dibayar OJOL
// (perintah Kapten 10 Nov 2026).
// Alur: ojol bayar ke toko sesuai kupon → customer bayar ke ojol saat terima.
// Modul murni (mudah diuji, tanpa dependensi).

export const RATING_URL = "https://training.ikaral.id/rating";

export function fmtRupiah(n: unknown): string {
  return "Rp" + Math.round(Number(n) || 0).toLocaleString("id-ID");
}

/** Estimasi menit tiba dari jarak (meter). Kecepatan rata-rata kota 25 km/jam
 *  + 8 menit waktu siap/ambil barang. Dibulatkan 5 menit, batas 10–60 menit. */
export function estimateEtaMin(distanceM: number): number {
  const dist = Number(distanceM) || 0;
  if (dist <= 0) return 20;
  const raw = (dist / 1000 / 25) * 60 + 8;
  const rounded = Math.round(raw / 5) * 5;
  return Math.min(60, Math.max(10, rounded));
}

/** #1 — tepat saat admin klik "Diambil & dibayar ojol". */
export function pickupTakenText(opts: {
  code: string;
  total: number;
  storeName: string;
  mapsUrl: string;
}): string {
  return (
    `✅ Barang pesanan ${opts.code} sudah diambil kurir OJOL ya kak.\n` +
    `💵 Kakak bayar ke kurir saat barang diterima: *${fmtRupiah(opts.total)}* + ongkir sesuai aplikasi ojol.\n` +
    `📹 Wajib rekam *video unboxing tanpa putus* saat terima — itu syarat garansi toko ya kak.\n` +
    `📍 Ambil barang: ${opts.storeName}\n${opts.mapsUrl}`
  );
}

/** #2 — beberapa menit setelah barang diambil. */
export function pickupTravelText(code: string): string {
  return `🛵 Kurir sedang dalam perjalanan ke alamat kakak (pesanan ${code}). Mohon ditunggu ya kak 🙏`;
}

/** #3 — setelah estimasi tiba: minta rating + ingatkan syarat garansi. */
export function pickupRatingText(code: string): string {
  return (
    `Kak, kalau barang pesanan ${code} sudah diterima, bantu beri rating ya ⭐\n` +
    `${RATING_URL}\n` +
    `Garansi toko hanya berlaku kalau ada video unboxing tanpa putus ya kak 🙏`
  );
}

/** #4 — penutup setelah customer balas / 24 jam. */
export function pickupThanksText(): string {
  return (
    `Terima kasih sudah belanja di *iKARAL Store online* 🙏\n` +
    `Kalau ada kendala atau mau pesan lagi, balas chat ini ya kak 😊`
  );
}
