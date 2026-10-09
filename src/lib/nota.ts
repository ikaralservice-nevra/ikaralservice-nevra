// NOTA / STRUK THERMAL — iKARAL (desain baru 9 Okt 2026, perintah Kapten)
// Gaya struk termal klasik sesuai contoh Kapten: monospace (Courier), garis
// putus-putus (dash), dua kolom (Nama Barang | Subtotal).
// Konten DINAMIS mengikuti barang yang di-order customer (dari schema orders).
// Renderer: HTML (print browser), PNG (SVG→sharp), PDF (pdfkit, 80mm thermal).

const fmtRp = (n: number) => "Rp" + Number(n || 0).toLocaleString("id-ID");

const SEP = "--------------------------------"; // 32 dash, seperti contoh struk

const WIDTH = 40; // lebar baris struk (karakter monospace)

interface NotaItem { productName: string; qty: number; price: number; }

export interface NotaInput {
  code: string;
  createdAt: string;
  items: NotaItem[];
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  paymentMethod: string;
  status: string;
  customer?: { name?: string; wa?: string; address?: string };
  notes?: string;
  storeName?: string;
  storeInfo?: string;
  phone?: string;
  sales?: string;
  kasir?: string;
}

interface NotaLine { t: string; b?: boolean; }

/** Bungkus teks panjang jadi beberapa baris (maks `width` karakter). */
function wrapText(text: string, width = WIDTH): string[] {
  const t = String(text ?? "").trim();
  if (!t) return [""];
  if (t.length <= width) return [t];
  const words = t.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > width) {
      if (cur) lines.push(cur.trim());
      cur = w;
    } else {
      cur = (cur + " " + w).trim();
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

function fmtDate(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  const pad = (n: number) => String(n).padStart(2, "0");
  const wita = new Date(d.getTime() + 8 * 3600 * 1000); // WITA (UTC+8)
  return `${pad(wita.getUTCDate())}/${pad(wita.getUTCMonth() + 1)}/${wita.getUTCFullYear()} ${pad(wita.getUTCHours())}:${pad(wita.getUTCMinutes())}`;
}

function fmtPhone(p?: string): string {
  const s = String(p ?? "").replace(/[^\d]/g, "");
  if (!s) return "-";
  // 62xxxx → 0xxxx
  const n = s.replace(/^620/, "0").replace(/^62/, "0");
  return n;
}

function payLabel(m?: string): string {
  const t = String(m ?? "").toUpperCase();
  if (t.includes("COD")) return "COD";
  if (t.includes("TRANSFER")) return "TRANSFER";
  if (t.includes("QRIS")) return "QRIS";
  return t || "-";
}

function center(text: string, width = WIDTH): string {
  const pad = Math.max(0, Math.floor((width - text.length) / 2));
  return " ".repeat(pad) + text;
}

/** Susun baris struk (konten dinamis dari input order). */
export function buildNotaLines(input: NotaInput): NotaLine[] {
  const L: NotaLine[] = [];
  const push = (t: string, b?: boolean) => L.push({ t: String(t).slice(0, 60), b });

  const brand = String(input.storeName ?? "iKARAL").trim().toUpperCase();
  if (brand === "IKARAL" || brand.includes("PROFESSIONAL SERVICE") || brand.includes("IKARAL")) {
    push("IKARAL PROFESSIONAL", true);
    push("SERVICE", true);
  } else {
    push(brand, true);
  }
  const info = String(input.storeInfo ?? "ikaral palu haji hayun\njl. haji hayun");
  for (const line of info.split("\n")) {
    const t = line.trim();
    if (t) push(t.toLowerCase());
  }
  push(`Tel: ${fmtPhone(input.phone)}`);
  push(SEP);
  push(`Nota: ${input.code}`);
  push(`Tgl: ${fmtDate(input.createdAt)}`);
  push(`Kasir: ${input.kasir || "-"}`);
  push(`Sales: ${input.sales || "-"}`);
  push(`Customer: ${input.customer?.name || "-"}`);
  push(SEP);
  push("Nama Barang".padEnd(26) + "Subtotal".padStart(14), true);
  push(SEP);

  const items = (input.items || []).map((it) => ({
    ...it,
    sub: (Number(it.price) || 0) * (Number(it.qty) || 0),
  }));
  for (const it of items) {
    for (const wl of wrapText(it.productName, WIDTH)) push(wl);
    push(("  " + it.qty + " x " + fmtRp(it.price)).padEnd(26) + fmtRp(it.sub).padStart(14));
  }
  push(SEP);

  const subtotal = items.reduce((s, it) => s + it.sub, 0);
  push("Subtotal".padEnd(26) + fmtRp(subtotal).padStart(14));
  if (Number(input.shipping || 0) > 0) push("Ongkir".padEnd(26) + fmtRp(input.shipping).padStart(14));
  if (Number(input.discount || 0) > 0) push("Diskon".padEnd(26) + fmtRp(input.discount).padStart(14));
  push("TOTAL".padEnd(26) + fmtRp(input.total || subtotal).padStart(14), true);
  push("Metode".padEnd(26) + payLabel(input.paymentMethod).padStart(14));
  push(SEP);
  push(center("Terima kasih telah berkunjung!"));
  push(center("IKARAL Professional Service"));

  return L;
}

/** HTML siap-print (browser → printer thermal 79mm). */
export async function buildNotaHtml(input: NotaInput): Promise<string> {
  const lines = buildNotaLines(input);
  const body = lines
    .map((l) => (l.b ? `<span class="b">${escHtml(l.t)}</span>` : escHtml(l.t)))
    .join("\n");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NOTA ${input.code}</title>
<style>
  @page { size: 79mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { color: #000; background: #fff; font-family: 'Courier New', Courier, monospace; }
  #print { width: 79mm; margin: 0 auto; padding: 2mm 2mm; font-size: 10px; line-height: 1.3; white-space: pre-wrap; }
  .b { font-weight: bold; }
  @media print { body { width: 79mm; } #print { width: 79mm; } }
</style></head>
<body><div id="print">${body}</div></body></html>`;
}

function escHtml(s: string): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escXml(s: string): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** SVG struk (di-render ke PNG via sharp) — monospace, lebar ±240px. */
function buildNotaSvg(input: NotaInput): string {
  const lines = buildNotaLines(input);
  const charW = 5.4; // Courier 9px ≈ 0.6em
  const lineH = 13;
  const padX = 10;
  const padY = 12;
  const W = Math.ceil(padX * 2 + WIDTH * charW + 8);
  const H = Math.ceil(padY * 2 + lines.length * lineH);
  const els: string[] = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
  lines.forEach((l, i) => {
    const y = padY + i * lineH + 8;
    els.push(
      `<text x="${padX}" y="${y}" font-size="9" font-family="Courier New, Courier, monospace"${l.b ? ' font-weight="bold"' : ""}>${escXml(l.t)}</text>`
    );
  });
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${els.join("")}</svg>`;
}

/** Render nota jadi PNG (struk siap print 79–80mm). */
export async function buildNotaPng(input: NotaInput): Promise<Buffer> {
  const svg = buildNotaSvg(input);
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(svg), { density: 150 }).png().toBuffer();
}

/** Render nota jadi PDF (thermal 80mm, monospace) — nota digital resmi. */
export async function buildNotaPdf(input: NotaInput): Promise<Buffer> {
  const PDFDocument = (await import("pdfkit")).default;
  const W = 226.8; // 80mm
  const M = 12;
  const lines = buildNotaLines(input);
  const H = Math.max(320, M * 2 + lines.length * 12.5);
  const doc = new PDFDocument({ size: [W, H], margin: 0, info: { Title: `Nota ${input.code}` } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  for (const l of lines) {
    doc.font(l.b ? "Courier-Bold" : "Courier").fontSize(9);
    doc.text(l.t, M, doc.y, { width: W - M * 2, lineBreak: false });
    doc.moveDown(0.05);
  }

  doc.end();
  return await done;
}
