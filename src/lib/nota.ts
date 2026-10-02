// NOTA / STRUK THERMAL 80mm — iKARAL (dibangun dari schema orders nyata)
// Mengembalikan HTML siap-print (browser → printer thermal 80mm via @media print).
// Lebar aman 79–80mm. QR order id via qrcode (sudah jadi dependency).

const QRCode = require("qrcode");

const fmtRp = (n: number) => "Rp" + Number(n || 0).toLocaleString("id-ID");

interface NotaItem { productName: string; qty: number; price: number; }

interface NotaInput {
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
}

async function qrDataUrl(text: string): Promise<string> {
  try {
    return await QRCode.toDataURL(text, { width: 220, margin: 0, scale: 3 });
  } catch {
    return "";
  }
}

export async function buildNotaHtml(input: NotaInput): Promise<string> {
  const qr = await qrDataUrl(input.code);
  const dateStr = input.createdAt
    ? new Date(input.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Makassar", hour12: false })
    : "";
  const items = (input.items || []).map((it) => ({
    ...it,
    subtotal: (Number(it.price) || 0) * (Number(it.qty) || 0),
  }));
  const subtotal = items.reduce((s, it) => s + it.subtotal, 0);

  const row = (l: string, r: string) =>
    `<tr><td class="l">${l}</td><td class="r">${r}</td></tr>`;

  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NOTA ${input.code}</title>
<style>
  @page { size: 79mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Courier New', monospace; }
  body { color: #000; background: #fff; }
  #print { width: 79mm; margin: 0 auto; padding: 2mm 2mm; font-size: 10px; line-height: 1.25; }
  .c { text-align: center; }
  .b { font-weight: bold; }
  .t { text-transform: uppercase; }
  hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
  .dashed { border-top: 1px dashed #000; margin: 1mm 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 0.5mm 0; vertical-align: top; }
  td.l { text-align: left; } td.r { text-align: right; }
  .hdr { font-size: 15px; font-weight: bold; }
  .muted { font-size: 8.5px; color: #444; }
  .qr { text-align: center; margin: 1mm 0; }
  .qr img { width: 30mm; height: 30mm; }
  @media print { body { width: 79mm; } #print { width: 79mm; } .no-print { display: none; } }
</style></head>
<body><div id="print">
  <div class="c"><div class="hdr">${input.storeName || "iKARAL"}</div>
    <div class="muted">${input.storeInfo || ""}</div>
    <div class="t b">NOTA / STRUK</div></div>
  <hr>
  ${row("No. Order", `<b>${input.code}</b>`)}
  ${row("Tanggal", dateStr)}
  ${row("Customer", input.customer?.name || "-")}
  ${row("WhatsApp", input.customer?.wa || "-")}
  ${input.customer?.address ? row("Alamat", String(input.customer.address)) : ""}
  <div class="dashed"></div>
  <table>
    <thead><tr><td class="l b">Barang</td><td class="r b">Qty</td><td class="r b">Harga</td><td class="r b">Subtotal</td></tr></thead>
    <tbody>
      ${items.map((it) => `<tr><td class="l">${it.productName}</td><td class="r">${it.qty}</td><td class="r">${fmtRp(it.price)}</td><td class="r">${fmtRp(it.subtotal)}</td></tr>`).join("")}
    </tbody>
  </table>
  <div class="dashed"></div>
  <table>
    ${row("Subtotal", fmtRp(subtotal))}
    ${row("Ongkir", fmtRp(input.shipping || 0))}
    ${row("Diskon", fmtRp(input.discount || 0))}
    ${row("GRAND TOTAL", fmtRp(input.total || subtotal))}
  </table>
  <div class="dashed"></div>
  ${row("Metode", input.paymentMethod || "-")}
  ${row("Status", input.status || "-")}
  ${input.notes ? row("Catatan", String(input.notes)) : ""}
  <div class="qr">${qr ? `<img src="${qr}" alt="QR"/>` : ""}<div class="muted">${input.code}</div></div>
  <div class="c muted" style="margin-top:1mm">~ Terima kasih ~<br/>${input.storeName || "iKARAL"}</div>
</div></body></html>`;
}

/** SVG nota (untuk di-render jadi PNG via sharp) — layout ringan, lebar ~80mm. */
async function buildNotaSvg(input: NotaInput): Promise<string> {
  const qr = await qrDataUrl(input.code);
  const dateStr = input.createdAt
    ? new Date(input.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Makassar", hour12: false })
    : "";
  const W = 340;
  const items = (input.items || []).map((it) => ({
    ...it,
    subtotal: (Number(it.price) || 0) * (Number(it.qty) || 0),
  }));
  const subtotal = items.reduce((s, it) => s + it.subtotal, 0);
  const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  let y = 14;
  const line = (t: string, s = 9) => {
    const el = `<text x="${W / 2}" y="${y}" font-size="${s}" text-anchor="middle" font-family="Courier New, monospace">${esc(t)}</text>`;
    y += s + 3;
    return el;
  };
  const kv = (l: string, r: string) => {
    const el = `<text x="12" y="${y}" font-size="9" font-family="Courier New, monospace">${esc(l)}</text><text x="${W - 12}" y="${y}" font-size="9" text-anchor="end" font-family="Courier New, monospace">${esc(r)}</text>`;
    y += 12;
    return el;
  };
  const ruler = () => {
    const el = `<line x1="12" y1="${y - 4}" x2="${W - 12}" y2="${y - 4}" stroke="#000" stroke-dasharray="3 2" stroke-width="1"/>`;
    y += 4;
    return el;
  };

  let body = `<svg width="${W}" height="${y + 170}" xmlns="http://www.w3.org/2000/svg">`;
  body += `<rect width="${W}" height="${y + 170}" fill="#fff"/>`;
  body += line(input.storeName || "iKARAL", 16);
  body += line("NOTA / STRUK", 9);
  body += ruler();
  body += kv("No. Order", input.code);
  body += kv("Tanggal", dateStr);
  body += kv("Customer", input.customer?.name || "-");
  body += kv("WhatsApp", input.customer?.wa || "-");
  if (input.customer?.address) body += kv("Alamat", String(input.customer.address));
  body += ruler();
  for (const it of items) {
    body += kv(`${it.productName} x${it.qty}`, fmtRp(it.subtotal));
  }
  body += ruler();
  body += kv("Subtotal", fmtRp(subtotal));
  body += kv("Ongkir", fmtRp(input.shipping || 0));
  body += kv("Diskon", fmtRp(input.discount || 0));
  body += kv("TOTAL", fmtRp(input.total || subtotal));
  body += ruler();
  body += kv("Metode", input.paymentMethod || "-");
  body += kv("Status", input.status || "-");
  if (input.notes) body += kv("Catatan", String(input.notes));
  // QR
  if (qr) {
    const qy = y + 6;
    body += `<image x="${(W - 92) / 2}" y="${qy}" width="92" height="92" href="${qr}"/>`;
    body += line(input.code, 8);
  }
  body += `</svg>`;
  return body;
}

/** Render nota jadi PNG buffer (ringan, bisa dibuka di dashboard & WA, bisa diprint 80mm). */
export async function buildNotaPng(input: NotaInput): Promise<Buffer> {
  const svg = await buildNotaSvg(input);
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(svg), { density: 150 }).png().toBuffer();
}

/** Render nota jadi PDF (80mm thermal) — 30 Agu 2026, nota digital resmi utk transaksi. */
export async function buildNotaPdf(input: NotaInput): Promise<Buffer> {
  const PDFDocument = (await import("pdfkit")).default;
  const W = 226.8; // 80mm
  const M = 16;
  const doc = new PDFDocument({ size: [W, 680], margin: 0, info: { Title: `Nota ${input.code}` } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const dateStr = input.createdAt
    ? new Date(input.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Makassar", hour12: false })
    : "";
  const items = (input.items || []).map((it) => ({
    ...it,
    subtotal: (Number(it.price) || 0) * (Number(it.qty) || 0),
  }));
  const subtotal = items.reduce((s, it) => s + it.subtotal, 0);

  doc.font("Courier");
  const c = (t: string, s = 9, align: "left" | "center" | "right" = "center") => {
    doc.fontSize(s).text(t, M, doc.y, { width: W - M * 2, align });
    doc.moveDown(0.15);
  };
  const kv = (l: string, r: string) => {
    doc.fontSize(9);
    doc.text(l, M, doc.y, { width: (W - M * 2) * 0.58 });
    const y = doc.y - 12;
    doc.text(r, M + (W - M * 2) * 0.58, y, { width: (W - M * 2) * 0.42, align: "right" });
    doc.moveDown(0.1);
  };
  const dash = () => {
    doc.moveDown(0.3);
    doc.text("------------------------------------", M, doc.y, { width: W - M * 2, align: "center" });
    doc.moveDown(0.3);
  };

  c((input.storeName || "iKARAL").toUpperCase(), 13);
  c("NOTA / STRUK", 9);
  dash();
  kv("No. Order", input.code);
  kv("Tanggal", dateStr);
  kv("Customer", input.customer?.name || "-");
  kv("WhatsApp", input.customer?.wa || "-");
  if (input.customer?.address) kv("Alamat", String(input.customer.address));
  dash();
  for (const it of items) kv(`${it.productName} x${it.qty}`, fmtRp(it.subtotal));
  dash();
  kv("Subtotal", fmtRp(subtotal));
  kv("Ongkir", fmtRp(input.shipping || 0));
  kv("Diskon", fmtRp(input.discount || 0));
  kv("TOTAL", fmtRp(input.total || subtotal));
  dash();
  kv("Metode", input.paymentMethod || "-");
  kv("Status", input.status || "-");
  if (input.notes) kv("Catatan", String(input.notes));
  dash();
  c("~ Terima kasih ~");
  c(input.storeName || "iKARAL", 8);

  doc.end();
  return await done;
}
