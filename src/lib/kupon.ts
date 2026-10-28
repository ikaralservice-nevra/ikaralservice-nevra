// KUPON ORDER — renderer (desain mengikuti referensi Kapten, 11 Okt 2026).
// Kupon = representasi ORDER (bukan voucher): dibuat saat order jadi,
// dikirim ke pelanggan (WA) & tampil di laman order. Saat transaksi selesai,
// kupon hilang dari laman orderan → pindah ke halaman Penjualan (omset).
// Renderer: SVG → PNG (sharp), tanpa dependensi tambahan.

const RED = "#a51c23";
const RED_DARK = "#7a1418";
const CARD = "#f1f1f1";
const INK = "#3b3b3b";
const MUTED = "#8a8a8a";
const DOT = "#22262e";

export interface KuponItem {
  productName: string;
  qty: number;
  price: number;
}

export interface KuponInput {
  code: string;
  createdAt: string;
  customerName?: string;
  items: KuponItem[];
  total: number;
  paymentMethod?: string;
  statusLabel?: string; // mis. "MENUNGGU TRANSAKSI"
  storeName?: string;
  storeLine?: string;
  phone?: string;
  sales?: string;
}

const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const fmtRp = (n: unknown) => "Rp" + Math.round(Number(n) || 0).toLocaleString("id-ID");

/** dd/mm/yyyy hh:mm WITA (UTC+8). */
function fmtDateWita(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  const w = new Date(d.getTime() + 8 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(w.getUTCDate())}/${pad(w.getUTCMonth() + 1)}/${w.getUTCFullYear()} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())} WITA`;
}

/** 6281221200789 → 0812-1200-789 (tampilan ramah). */
function fmtPhone(p?: string): string {
  const s = String(p ?? "").replace(/[^\d]/g, "").replace(/^620/, "0").replace(/^62/, "0");
  if (!s) return "-";
  if (s.length === 11 || s.length === 12) return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
  return s;
}

/** Label status kupon dari status order + cod_state. */
export function kuponStatusLabel(status: string, codState?: string): string {
  const s = String(status || "").toLowerCase();
  if (["paid", "shipped", "completed"].includes(s)) return "SUDAH TRANSAKSI";
  if (["cancelled", "refunded", "expired"].includes(s)) return "DIBATALKAN";
  const cs = String(codState || "").toLowerCase();
  const map: Record<string, string> = {
    draft: "MENUNGGU TRANSAKSI",
    struk_terkirim: "MENUNGGU PICKUP",
    menunggu_pickup: "MENUNGGU TRANSAKSI",
    dikirim: "DIKIRIM",
    cod_lunas: "SUDAH TRANSAKSI",
    batal: "DIBATALKAN",
  };
  return map[cs] || "MENUNGGU TRANSAKSI";
}

/** Bungkus teks panjang berdasarkan perkiraan lebar karakter. */
function wrap(text: string, maxChars: number): string[] {
  const t = String(text ?? "").trim();
  if (!t) return [""];
  const words = t.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars) {
      if (cur) lines.push(cur.trim());
      cur = w;
    } else {
      cur = (cur + " " + w).trim();
    }
  }
  if (cur) lines.push(cur.trim());
  return lines.length ? lines : [""];
}

/** SVG kupon (1600x1135, rasio mengikuti referensi). */
export function buildKuponSvg(input: KuponInput): string {
  const W = 1600;
  const H = 1135;
  const PAD = 36;
  const SPINE_W = 384;
  const cardX = PAD + SPINE_W;
  const cardW = W - PAD * 2 - SPINE_W;

  const store = esc(input.storeName || "iKARAL");
  const storeLine = esc(input.storeLine || "Sulawesi Tengah");
  const phone = fmtPhone(input.phone);
  const statusLabel = esc(input.statusLabel || "MENUNGGU TRANSAKSI");

  const items = Array.isArray(input.items) ? input.items : [];
  const first = items[0];
  const moreCount = Math.max(0, items.length - 1);

  const parts: string[] = [];
  parts.push(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="DejaVu Sans, Liberation Sans, sans-serif">`);
  parts.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

  // ── Kartu putih dalam (rounded) & spine merah kiri ──
  const r = 30;
  parts.push(
    `<path d="M ${PAD + r} ${PAD} H ${cardX} V ${H - PAD} H ${PAD + r} Q ${PAD} ${H - PAD} ${PAD} ${H - PAD - r} V ${PAD + r} Q ${PAD} ${PAD} ${PAD + r} ${PAD} Z" fill="${RED}"/>`
  );
  parts.push(
    `<path d="M ${cardX} ${PAD} H ${W - PAD - r} Q ${W - PAD} ${PAD} ${W - PAD} ${PAD + r} V ${H - PAD - r} Q ${W - PAD} ${H - PAD} ${W - PAD - r} ${H - PAD} H ${cardX} Z" fill="${CARD}"/>`
  );

  // Notch setengah lingkaran di tepi kiri (dekorasi tiket).
  parts.push(`<circle cx="${PAD}" cy="${H / 2}" r="56" fill="#ffffff"/>`);

  // ── Perforasi: titik-titik di garis sambung ──
  for (let y = PAD + 46; y <= H - PAD - 40; y += 64) {
    parts.push(`<circle cx="${cardX}" cy="${y}" r="11" fill="${DOT}"/>`);
  }
  // Notch atas & bawah di garis sambung.
  parts.push(`<circle cx="${cardX}" cy="${PAD}" r="21" fill="#ffffff"/>`);
  parts.push(`<circle cx="${cardX}" cy="${H - PAD}" r="21" fill="#ffffff"/>`);

  // ── Teks vertikal di spine ──
  parts.push(
    `<text transform="translate(${PAD + SPINE_W / 2}, ${H / 2}) rotate(-90)" text-anchor="middle" font-size="58" font-weight="bold" fill="#ffffff" letter-spacing="2">Kupon Order Ai</text>`
  );

  // ── Ornamen kanan-atas (lingkaran merah + swipe) ──
  parts.push(`<circle cx="1452" cy="200" r="118" fill="${RED}"/>`);
  parts.push(`<path d="M 1330 210 C 1370 96, 1520 78, 1522 168 C 1524 236, 1408 250, 1352 208" fill="none" stroke="${RED}" stroke-width="24" stroke-linecap="round"/>`);
  parts.push(`<circle cx="1358" cy="88" r="26" fill="${RED}"/>`);
  parts.push(`<circle cx="1540" cy="62" r="46" fill="#ffffff"/>`);

  // ── Judul ──
  parts.push(`<text x="520" y="238" font-size="106" font-weight="bold" fill="${RED}" letter-spacing="1">ORDERAN</text>`);
  parts.push(`<text x="520" y="346" font-size="106" font-weight="bold" fill="${RED}" letter-spacing="1">NEVRA AI</text>`);

  // ── Blok data order ──
  let y = 420;
  const LX = 520;
  const VX = 790;
  const row = (label: string, value: string, opts?: { size?: number; fill?: string; bold?: boolean }) => {
    parts.push(`<text x="${LX}" y="${y}" font-size="32" font-weight="bold" fill="${RED_DARK}">${esc(label)}</text>`);
    parts.push(
      `<text x="${VX}" y="${y}" font-size="${opts?.size ?? 32}" fill="${opts?.fill ?? INK}"${opts?.bold ? ' font-weight="bold"' : ""}>${esc(value)}</text>`
    );
    y += 50;
  };
  row("No. Nota:", input.code || "-", { bold: true, fill: "#222222", size: 36 });
  row("Tanggal:", fmtDateWita(input.createdAt));
  row("Pelanggan:", input.customerName || "Pelanggan");
  {
    const nmLines = wrap(first?.productName ?? "-", 36);
    parts.push(`<text x="${LX}" y="${y}" font-size="32" font-weight="bold" fill="${RED_DARK}">Barang:</text>`);
    nmLines.forEach((ln, i) => {
      parts.push(`<text x="${VX}" y="${y + i * 42}" font-size="32" fill="${INK}">${esc(ln)}</text>`);
    });
    y += nmLines.length * 42;
  }
  row("Jumlah:", `${Number(first?.qty) || 1}${moreCount > 0 ? ` (+${moreCount} item lain)` : ""}`);
  row("Total:", `${fmtRp(input.total)}  (${String(input.paymentMethod || "COD").toUpperCase()})`, { bold: true, fill: RED, size: 38 });
  row("Status:", statusLabel, { bold: true, fill: RED });

  // ── Petunjuk pengambilan OJOL (13 Okt 2026 — perintah Kapten: kupon dikirim
  //    pelanggan ke driver ojol; admin toko mencocokkan No. Nota dgn transaksi) ──
  const hintY = Math.min(812, y + 16);
  parts.push(
    `<text x="${LX}" y="${hintY}" font-size="28" font-weight="bold" fill="${RED}">Untuk penjemputan: kirim/tunjukkan kupon ini ke driver ojol.</text>`
  );

  // ── Syarat & ketentuan (fungsi kupon order) ──
  const skY = H - PAD - 236;
  parts.push(`<text x="${LX}" y="${skY}" font-size="36" font-weight="bold" fill="${RED_DARK}">Syarat dan ketentuan:</text>`);
  const sk = [
    "Kirim/tunjukkan kupon ini ke driver ojol saat pengambilan.",
    "Admin mencocokkan No. Nota kupon dengan data transaksi.",
    "COD: kurir bayar ke toko; kakak bayar ke kurir saat terima.",
  ];
  let sy = skY + 54;
  for (const s of sk) {
    const lines = wrap(s, 62);
    parts.push(`<text x="${LX}" y="${sy}" font-size="28" fill="${RED}">◆</text>`);
    lines.forEach((ln, i) => {
      parts.push(`<text x="${LX + 42}" y="${sy + i * 34}" font-size="28" fill="#4a4a4a">${esc(ln)}</text>`);
    });
    sy += lines.length * 34 + 12;
  }

  // ── Catatan kecil bawah (perintah Kapten 28 Okt 2026) ──
  parts.push(
    `<text x="${LX}" y="${H - PAD - 56}" font-size="20" font-style="italic" fill="${MUTED}">Harga dapat berubah, tanpa ada pemberitahuan.</text>`
  );

  // ── Footer kecil ──
  parts.push(
    `<text x="${LX}" y="${H - PAD - 26}" font-size="25" fill="${MUTED}">${store} · ${storeLine} · WA ${phone}</text>`
  );

  parts.push(`</svg>`);
  return parts.join("");
}

/** Render kupon → PNG (siap dikirim WA / tampil di laman order).
 *  28 Okt 2026 (perintah Kapten): PNG dikompresi agar ringan dikirim. */
export async function buildKuponPng(input: KuponInput): Promise<Buffer> {
  const svg = buildKuponSvg(input);
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(svg))
    .png({ compressionLevel: 9, adaptiveFiltering: true, palette: true, quality: 95, effort: 7 })
    .toBuffer();
}
