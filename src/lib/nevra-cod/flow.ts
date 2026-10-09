// NEVRA COD — flow.ts
// Keputusan & teks alur COD (murni, mudah diuji).
// Perintah Kapten 9 Okt 2026: share-location = trigger struk + link OJOL;
// "minta struk/nota" = kirim ulang nota / template data pesanan.

export type CodLocationDecision = "outside" | "with_order" | "no_order";

export function decideLocation(areaOk: boolean, hasOrder: boolean): CodLocationDecision {
  if (!areaOk) return "outside";
  return hasOrder ? "with_order" : "no_order";
}

/** Customer minta struk/nota (bukan ranah service — itu iKiko). */
export function isStrukRequest(body: string): boolean {
  const t = String(body || "").toLowerCase();
  if (!/\b(struk|nota|receipt)\b/.test(t)) return false;
  // "nota service/nota servis" = ranah CS — jangan intersep.
  if (/(nota|struk|receipt)\s*(service|servis)/.test(t)) return false;
  if (/(service|servis|perbaikan|garansi|klaim)\b/.test(t) && !/\b(order|pesanan|beli)\b/.test(t)) return false;
  return /(minta|kirim|kasi|kasih|buat|bikin|bikinin|mana|dong|lihat|tampilkan|share|ulang|lagi|print|cetak)/.test(
    t
  );
}

/** Template data pesanan — dilengkapi customer sebelum nota final dibuat/dicetak. */
export function identityTemplateText(customerName?: string): string {
  const nm =
    customerName && !/^(0[0-9]+|kontak|pelanggan|unknown)/i.test(customerName)
      ? customerName
      : "Kak";
  return [
    `📝 *Form Data Pesanan iKARAL*`,
    `Biar nota pesanannya bisa saya siapkan & siap print, lengkapi data ini ya ${nm}:`,
    ``,
    `1) Nama:`,
    `2) No. HP:`,
    `3) Alamat lengkap (untuk ojol):`,
    `4) Barang yang dipesan:`,
    ``,
    `Balas dengan format di atas — nanti saya buatkan nota digital siap print-nya ✅`,
  ].join("\n");
}

export function codOutsideAreaText(): string {
  return (
    `Maaf kak 🙏 Layanan COD iKARAL saat ini baru tersedia untuk area *Sulawesi Tengah* (Palu & sekitar) dan *Sulawesi Utara* (Tondano/Manado & sekitar).\n` +
    `Untuk luar area itu, boleh hubungi admin kami langsung ya kak.`
  );
}

export function codLocationWithOrderText(storeName: string, distLabel: string): string {
  return (
    `✅ Lokasi kakak sudah saya terima!\n` +
    `📍 Terdekat dari *${storeName}* (±${distLabel})\n\n` +
    `🧾 Nota pesanan + pilihan OJOL saya kirim di bawah ya 👇`
  );
}

export function codLocationNoOrderText(
  storeName: string,
  distLabel: string,
  customerName?: string
): string {
  return (
    `✅ Lokasi kakak sudah saya terima!\n` +
    `📍 Terdekat dari *${storeName}* (±${distLabel}) — area kakak TERLAYANI 👍\n\n` +
    `Belum ada pesanan aktif di chat ini. Info dulu barang yang mau diambil ya kak, biar saya siapkan notanya.\n\n` +
    identityTemplateText(customerName)
  );
}

export function strukCaption(code: string): string {
  return `📄 Nota ${code} — iKARAL. Simpan ya kak 😊`;
}
