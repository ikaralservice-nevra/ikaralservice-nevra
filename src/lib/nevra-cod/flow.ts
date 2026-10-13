// NEVRA COD — flow.ts
// Keputusan & teks alur COD (murni, mudah diuji).
// Perintah Kapten 9 Okt 2026: share-location = trigger struk + link OJOL;
// "minta struk/nota" = kirim ulang nota / template data pesanan.

export type CodLocationDecision = "outside" | "with_order" | "no_order";

export function decideLocation(areaOk: boolean, hasOrder: boolean): CodLocationDecision {
  if (!areaOk) return "outside";
  return hasOrder ? "with_order" : "no_order";
}

/** Customer minta struk/nota (bukan ranah service — itu iKiko).
 *  9 Okt 2026: JANGAN salah sambar — balasan yang menyalin/mengisi template data
 *  (berisi "Form Data Pesanan" / field nama-hp-alamat-barang) BUKAN permintaan struk. */
export function isStrukRequest(body: string): boolean {
  const t = String(body || "").toLowerCase();
  if (!/\b(struk|nota|receipt)\b/.test(t)) return false;
  // "nota service/nota servis" = ranah CS — jangan intersep.
  if (/(nota|struk|receipt)\s*(service|servis)/.test(t)) return false;
  if (/(service|servis|perbaikan|garansi|klaim)\b/.test(t) && !/\b(order|pesanan|beli)\b/.test(t)) return false;
  // Echo/salinan template data pesanan → ini PENGISIAN DATA, bukan minta struk.
  if (/form data pesanan|lengkapi data|balas dengan format/.test(t)) return false;
  if (isFilledDataForm(t)) return false;
  return /(minta|kirim|kasi|kasih|buat|bikin|bikinin|mana|dong|lihat|tampilkan|share|ulang|lagi|print|cetak)/.test(
    t
  );
}

/** Pesan berisi DATA pesanan terisi (nama/hp/alamat/barang) — template berlabel ATAU format bernomor. */
export function isFilledDataForm(body: string): boolean {
  const t = String(body || "");
  const fields = [
    /(?:^|\n)\s*[0-9)\-–•]*\s*(nama|name)\s*[:=]\s*\S+/im,
    /(no\.?\s*hp|telepon|wa|whatsapp|nomor)\s*[:=]\s*\S+/i,
    /alamat\s*[:=]\s*\S+/i,
    /(barang|produk|item|pesanan)\s*[:=]\s*\S+/i,
  ];
  if (fields.filter((re) => re.test(t)).length >= 3) return true;
  // Format nomor urut: "1. yanri / 2. 0821xxxx / 3. jl. ... / 4. barang"
  const lines = t
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const num = lines
    .map((l) => /^\s*\d+\s*[).\-–•]\s*(.+)$/.exec(l)?.[1] ?? "")
    .filter(Boolean);
  if (num.length >= 3) {
    const joined = num.join(" ");
    const hasPhone = /\d{9,}/.test(joined);
    const hasAddr = /(jl\.?|jalan|alamat|desa|kel|kec|kota|rt|rw|lokasi)/i.test(joined);
    const hasProd = num.length >= 4;
    if (hasPhone && (hasAddr || hasProd)) return true;
  }
  return false;
}

/** Minta share lokasi dengan bahasa natural (anti order fiktif). */
export function askLocationText(customerName?: string): string {
  const nm =
    customerName && !/^(0[0-9]+|kontak|pelanggan|unknown)/i.test(customerName)
      ? ` ${customerName}`
      : "";
  return (
    `Siap${nm}! 😊 Saya segera siapkan pesanannya.\n` +
    `Boleh dibantu kirim/share lokasinya dulu ya kak, biar alamat penjemputan ojol-nya tidak salah 🙏\n` +
    `(Di WhatsApp: ikon klip 📎 → Lokasi → kirim lokasi kakak saat ini)`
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
    `Biar kupon pesanannya bisa saya siapkan, lengkapi data ini ya ${nm}:`,
    ``,
    `1) Nama:`,
    `2) No. HP:`,
    `3) Alamat lengkap (untuk ojol):`,
    `4) Barang yang dipesan:`,
    ``,
    `Balas dengan format di atas — nanti saya buatkan kupon pesanannya ✅`,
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
    `🎟️ Kupon pesanan + pilihan OJOL saya kirim di bawah ya 👇`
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
    `Belum ada pesanan aktif di chat ini. Info dulu barang yang mau diambil ya kak, biar saya siapkan kupon pesanannya.\n\n` +
    identityTemplateText(customerName)
  );
}

export function strukCaption(code: string): string {
  return `📄 Nota ${code} — iKARAL. Simpan ya kak 😊`;
}

/** Kupon order (11 Okt 2026 — perintah Kapten; 13 Okt 2026: petunjuk ojol). */
export function kuponCaption(code: string): string {
  return (
    `🎟️ Kupon order ${code} — iKARAL\n` +
    `Kirim/tunjukkan kupon ini ke driver ojol saat pengambilan barang ya kak 😊`
  );
}
