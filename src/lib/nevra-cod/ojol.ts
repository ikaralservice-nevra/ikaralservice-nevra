// NEVRA COD — ojol.ts
// Pesan pilihan OJOL untuk penjemputan barang (COD).
// Link publik diverifikasi 9 Okt 2026 (gojek.com → 200, taximaxim.com → 200).

export interface OjolOption {
  id: "gojek" | "grab" | "maxim";
  label: string; // tampilan ke customer
  url: string; // link yang dikirim (HTTPS — WA hanya andal buka https)
  appScheme: string; // skema app (untuk tombol "buka aplikasi" bila dipakai webview)
  note: string; // keterangan cara pakai
}

export const OJOL_OPTIONS: OjolOption[] = [
  {
    id: "gojek",
    label: "Gojek / GoSend",
    url: "https://www.gojek.com/id-id/gosend/",
    appScheme: "gojek://",
    note: "Buka Gojek → pilih GoSend → titik ambil di alamat toko.",
  },
  {
    id: "grab",
    label: "Grab / GrabExpress",
    url: "https://grab.com/id/express/",
    appScheme: "grab://",
    note: "Buka Grab → pilih GrabExpress → titik ambil di alamat toko.",
  },
  {
    id: "maxim",
    label: "Maxim",
    url: "https://taximaxim.com/id/",
    appScheme: "maxim://",
    note: "Buka Maxim → pilih layanan kirim/penjemputan barang → titik ambil di toko.",
  },
];

export interface OjolPickupContext {
  storeName: string;
  storeAddress: string;
  storePoint: { lat: number; lng: number };
  orderCode: string;
  mapsUrl?: string;
}

/** Bangun pesan pilihan OJOL (teks + link) untuk dikirim ke customer. */
export function buildOjolMessage(ctx: OjolPickupContext): string {
  const gmaps =
    ctx.mapsUrl || `https://www.google.com/maps?q=${ctx.storePoint.lat},${ctx.storePoint.lng}`;
  return [
    `Untuk pengiriman COD, silakan pilih salah satu OJOL di bawah ini 👇`,
    ``,
    ...OJOL_OPTIONS.map((o) => `${o.label}: ${o.url}`),
    ``,
    `📍 Ambil barang di: ${ctx.storeName}`,
    `${ctx.storeAddress}`,
    `🗺 Peta toko: ${gmaps}`,
    ``,
    `Caranya: klik salah satu link di atas — kalau aplikasi OJOL sudah terpasang di HP, linknya otomatis langsung membuka aplikasinya ya kak 🙏 Lalu pilih layanan kirim/penjemputan barang → masukkan alamat ambil di atas → antar ke alamat kakak.`,
    `Kurir membayar barang ke toko kami (tunai), lalu kakak membayar ke kurir saat barang diterima (COD).`,
    ``,
    `Setelah pesanan ojol dibuat, kirimkan screenshot/bukti pesanannya ya kak 🙏`,
  ].join("\n");
}

export function getOjolOptions(): OjolOption[] {
  return OJOL_OPTIONS;
}
