// KUPON SERVICE iKIKO — renderer (perintah Kapten 28 Okt 2026).
// TERPISAH dari kupon order Nevra (kupon.ts) — jangan disatukan:
// kupon ini mewakili BOOKING SERVICE, bukan order produk.
// Desain mengikuti referensi Kapten: kartu oranye "KUPON SERVICE",
// footer iKiko AI, badge sumber (WhatsApp / Instagram).
// Renderer: SVG → PNG (sharp), sama seperti kupon.ts.

const ORANGE = "#f58220";
const ORANGE_DARK = "#c25e0e";
const ORANGE_DEEP = "#7a3d05";
const INK = "#3b3b3b";
const MUTED = "#8a8a8a";
const CARD = "#f1f1f1";
const DOT = "#22262e";
const WA_GREEN = "#25d366";

export type KuponSource = "whatsapp" | "instagram";

export interface ServiceKuponInput {
  code: string;
  createdAt: string;
  customerName?: string;
  phone?: string;
  address?: string;
  brand?: string;
  model?: string;
  complaint?: string;
  actualDamage?: string;
  estCost?: string;
  estDuration?: string;
  technician?: string;
  source?: KuponSource;
  storeName?: string;
  storeLine?: string;
}

const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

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

/** Bungkus teks, maksimal maxLines baris (lebihnya dipotong + elipsis). */
function wrapClamp(text: string, maxChars: number, maxLines: number): string[] {
  const lines = wrap(text, maxChars);
  if (lines.length <= maxLines) return lines;
  const out = lines.slice(0, maxLines);
  out[maxLines - 1] = out[maxLines - 1].replace(/\s*\S*$/, "") + "…";
  return out;
}

/** Badge sumber: icon WA (hijau) atau IG (kamera) — perintah Kapten. */
function sourceBadge(source: KuponSource): string {
  const x = 1180;
  const y = 88;
  if (source === "instagram") {
    // Badge Instagram: kotak membulat ungu-oranye + glyph kamera.
    return [
      `<rect x="${x - 150}" y="${y - 46}" width="300" height="92" rx="26" fill="#c13584"/>`,
      `<rect x="${x - 78}" y="${y - 26}" width="52" height="52" rx="14" fill="none" stroke="#ffffff" stroke-width="7"/>`,
      `<circle cx="${x - 52}" cy="${y}" r="13" fill="none" stroke="#ffffff" stroke-width="7"/>`,
      `<circle cx="${x - 34}" cy="${y - 15}" r="4.5" fill="#ffffff"/>`,
      `<text x="${x + 12}" y="${y + 11}" font-size="34" font-weight="bold" fill="#ffffff">Instagram</text>`,
    ].join("");
  }
  // Badge WhatsApp: lingkaran hijau + glyph handset sederhana.
  return [
    `<rect x="${x - 150}" y="${y - 46}" width="300" height="92" rx="26" fill="${WA_GREEN}"/>`,
    `<path d="M ${x - 72} ${y - 20} c -3 14 8 32 22 38 l 10 -11 c 2 -2 5 -2 7 0 l 8 8 c 2 2 2 5 0 7 l -7 8 c 12 3 27 -8 31 -20 c 2 -8 -2 -18 -12 -22 c -5 -2 -11 -1 -15 2 l -7 6 c -4 -7 -11 -14 -18 -18 l 6 -7 c 3 -4 4 -10 2 -15 c -4 -10 -16 -12 -27 -8 z" fill="#ffffff"/>`,
    `<text x="${x + 12}" y="${y + 11}" font-size="34" font-weight="bold" fill="#ffffff">WhatsApp</text>`,
  ].join("");
}

/** SVG kupon service (1600x1135, mengikuti referensi Kapten). */
export function buildServiceKuponSvg(input: ServiceKuponInput): string {
  const W = 1600;
  const H = 1135;
  const PAD = 36;
  const SPINE_W = 384;
  const cardX = PAD + SPINE_W;
  const store = esc(input.storeName || "iKARAL");
  const storeLine = esc(input.storeLine || "Sulawesi Tengah");
  const source: KuponSource = input.source === "instagram" ? "instagram" : "whatsapp";

  const parts: string[] = [];
  parts.push(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="DejaVu Sans, Liberation Sans, sans-serif">`);
  parts.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

  // Kartu putih dalam (rounded) & spine oranye kiri.
  const r = 30;
  parts.push(
    `<path d="M ${PAD + r} ${PAD} H ${cardX} V ${H - PAD} H ${PAD + r} Q ${PAD} ${H - PAD} ${PAD} ${H - PAD - r} V ${PAD + r} Q ${PAD} ${PAD} ${PAD + r} ${PAD} Z" fill="${ORANGE}"/>`
  );
  parts.push(
    `<path d="M ${cardX} ${PAD} H ${W - PAD - r} Q ${W - PAD} ${PAD} ${W - PAD} ${PAD + r} V ${H - PAD - r} Q ${W - PAD} ${H - PAD} ${W - PAD - r} ${H - PAD} H ${cardX} Z" fill="${CARD}"/>`
  );
  // Notch & perforasi (khas tiket).
  parts.push(`<circle cx="${PAD}" cy="${H / 2}" r="56" fill="#ffffff"/>`);
  for (let y = PAD + 46; y <= H - PAD - 40; y += 64) {
    parts.push(`<circle cx="${cardX}" cy="${y}" r="11" fill="${DOT}"/>`);
  }
  parts.push(`<circle cx="${cardX}" cy="${PAD}" r="21" fill="#ffffff"/>`);
  parts.push(`<circle cx="${cardX}" cy="${H - PAD}" r="21" fill="#ffffff"/>`);

  // Teks vertikal di spine.
  parts.push(
    `<text transform="translate(${PAD + SPINE_W / 2}, ${H / 2}) rotate(-90)" text-anchor="middle" font-size="52" font-weight="bold" fill="#ffffff" letter-spacing="2">Booking Service Ai</text>`
  );

  // Ornamen kanan-atas.
  parts.push(`<circle cx="1452" cy="238" r="86" fill="${ORANGE}"/>`);
  parts.push(`<path d="M 1360 246 C 1394 152, 1518 138, 1520 214 C 1522 270, 1428 282, 1382 246" fill="none" stroke="${ORANGE}" stroke-width="20" stroke-linecap="round"/>`);
  parts.push(`<circle cx="1534" cy="386" r="34" fill="#ffffff"/>`);

  // Judul.
  parts.push(`<text x="520" y="230" font-size="96" font-weight="bold" fill="${ORANGE_DEEP}" letter-spacing="1">KUPON</text>`);
  parts.push(`<text x="520" y="330" font-size="96" font-weight="bold" fill="${ORANGE}" letter-spacing="2">SERVICE</text>`);

  // Badge sumber (WA / IG).
  parts.push(sourceBadge(source));

  // Blok data booking.
  let y = 398;
  const LX = 520;
  const VX = 880;
  const row = (label: string, value: string, opts?: { size?: number; fill?: string; bold?: boolean }) => {
    parts.push(`<text x="${LX}" y="${y}" font-size="28" font-weight="bold" fill="${ORANGE_DARK}">${esc(label)}</text>`);
    parts.push(
      `<text x="${VX}" y="${y}" font-size="${opts?.size ?? 28}" fill="${opts?.fill ?? INK}"${opts?.bold ? ' font-weight="bold"' : ""}>${esc(value)}</text>`
    );
    y += 38;
  };
  row("TANGGAL:", fmtDateWita(input.createdAt));
  row("ORDER:", input.code || "-", { bold: true, fill: "#222222", size: 30 });
  row("NAMA:", input.customerName || "-");
  row("NOMOR WA:", fmtPhone(input.phone));
  {
    const addrLines = wrapClamp(input.address || "-", 42, 2);
    parts.push(`<text x="${LX}" y="${y}" font-size="28" font-weight="bold" fill="${ORANGE_DARK}">ALAMAT:</text>`);
    addrLines.forEach((ln, i) => {
      parts.push(`<text x="${VX}" y="${y + i * 34}" font-size="28" fill="${INK}">${esc(ln)}</text>`);
    });
    y += addrLines.length * 34 + 4;
  }
  row("MERK:", input.brand || "-");
  row("TYPE:", input.model || "-");
  {
    const kelLines = wrapClamp(input.complaint || "-", 42, 2);
    parts.push(`<text x="${LX}" y="${y}" font-size="28" font-weight="bold" fill="${ORANGE_DARK}">KELUHAN SINGKAT:</text>`);
    kelLines.forEach((ln, i) => {
      parts.push(`<text x="${VX}" y="${y + i * 34}" font-size="28" fill="${INK}">${esc(ln)}</text>`);
    });
    y += kelLines.length * 34 + 4;
  }
  row("KERUSAKAN NYATA:", input.actualDamage || "dicek saat unit diterima");
  row("ESTIMASI BIAYA:", input.estCost || "menunggu diagnosa teknisi", { bold: true, fill: ORANGE_DEEP, size: 30 });
  row("ESTIMASI WAKTU KERJA:", input.estDuration || "dicek teknisi");
  row("TEKNISI YANG HANDLE:", input.technician || "(opsional — diisi saat unit diterima)");

  // Syarat & ketentuan (posisi tetap — hindari tabrakan dgn baris data).
  const skY = 936;
  parts.push(`<text x="${LX}" y="${skY}" font-size="26" font-weight="bold" fill="${ORANGE_DARK}">Syarat dan ketentuan:</text>`);
  const sk = [
    "Tunjukkan kupon ini ke admin saat menyerahkan unit di store.",
    "Semua angka ESTIMASI adalah perkiraan — fix setelah dicek teknisi.",
    "Kupon booking bukan nota pembayaran; biaya final mengikuti hasil cek.",
  ];
  let sy = skY + 32;
  for (const s of sk) {
    parts.push(`<text x="${LX}" y="${sy}" font-size="21" fill="${ORANGE}">◆</text>`);
    parts.push(`<text x="${LX + 36}" y="${sy}" font-size="21" fill="#4a4a4a">${esc(s)}</text>`);
    sy += 24;
  }

  // Catatan kecil bawah (perintah Kapten 28 Okt 2026).
  parts.push(
    `<text x="${LX}" y="${H - PAD - 62}" font-size="19" font-style="italic" fill="${MUTED}">Harga dapat berubah, tanpa ada pemberitahuan.</text>`
  );

  // Footer: nama toko + pill iKiko AI.
  parts.push(`<text x="${LX}" y="${H - PAD - 28}" font-size="22" fill="${MUTED}">${store} · ${storeLine}</text>`);
  parts.push(`<rect x="${W - PAD - 240}" y="${H - PAD - 74}" width="204" height="56" rx="28" fill="${ORANGE}"/>`);
  parts.push(`<text x="${W - PAD - 138}" y="${H - PAD - 36}" font-size="30" font-weight="bold" fill="#ffffff" text-anchor="middle">iKiko AI</text>`);

  parts.push(`</svg>`);
  return parts.join("");
}

/** Render kupon service → PNG (dikirim ke WA pelanggan / tampil di laman booking).
 *  28 Okt 2026 (perintah Kapten): PNG dikompresi agar ringan dikirim. */
export async function buildServiceKuponPng(input: ServiceKuponInput): Promise<Buffer> {
  const svg = buildServiceKuponSvg(input);
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(svg))
    .png({ compressionLevel: 9, adaptiveFiltering: true, palette: true, quality: 95, effort: 7 })
    .toBuffer();
}

/** Render the same verified coupon artwork as a customer-downloadable PDF. */
export async function buildServiceKuponPdf(input: ServiceKuponInput): Promise<Buffer> {
  const png = await buildServiceKuponPng(input);
  const PDFDocument = (await import("pdfkit")).default;
  const width = 842;
  const height = 595;
  const doc = new PDFDocument({
    size: [width, height],
    margin: 0,
    info: { Title: `Kupon Booking Service ${String(input.code || "").slice(0, 40)}` },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.image(png, 0, 0, { width, height });
  doc.end();
  return done;
}
