// STIKER THERMAL — renderer (perintah Kapten 11 Okt 2026).
// Contoh struk thermal (gambar referensi) dijadikan STIKER: dicetak manusia
// setelah kurir OJOL datang & pembayaran diterima. Lebar 80mm (≈203dpi → 640px).
// Renderer: SVG → PNG (sharp) + QR (qrcode). HTML siap print browser thermal.

const INK = "#111111";
const MUTED = "#555555";

export interface StikerItem {
  productName: string;
  qty: number;
  price: number;
}

export interface StikerInput {
  code: string;
  createdAt: string;
  customerName?: string;
  items: StikerItem[];
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  paymentMethod?: string;
  status?: string;
  storeName?: string;
  storeLine?: string;
  phone?: string;
  sales?: string;
  kasir?: string;
  printedAt?: string;
}

const W = 640; // 80mm @ ~203dpi
const PAD = 30;

const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const fmtRp = (n: unknown) => "Rp" + Math.round(Number(n) || 0).toLocaleString("id-ID");

function fmtDateWita(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return "-";
  const w = new Date(d.getTime() + 8 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(w.getUTCDate())}/${pad(w.getUTCMonth() + 1)}/${w.getUTCFullYear()} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`;
}

function fmtPhone(p?: string): string {
  const s = String(p ?? "").replace(/[^\d]/g, "");
  if (!s) return "-";
  return s.replace(/^620/, "0").replace(/^62/, "0");
}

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

function isLunas(status: string): boolean {
  return ["paid", "shipped", "completed"].includes(String(status || "").toLowerCase());
}

interface Layout {
  svg: string;
  qrTop: number; // posisi QR (composite) dalam px
  height: number;
}

/** Bangun SVG stiker (tanpa QR — QR ditempel saat render PNG). */
function buildLayout(input: StikerInput): Layout {
  const p: string[] = [];
  let y = 0;
  const CX = W / 2;

  const T = (
    text: string,
    opts: { x?: number; anchor?: "start" | "middle" | "end"; size?: number; bold?: boolean; fill?: string } = {}
  ) => {
    p.push(
      `<text x="${opts.x ?? CX}" y="${y}" text-anchor="${opts.anchor ?? "middle"}" font-size="${opts.size ?? 20}"${opts.bold ? ' font-weight="bold"' : ""} fill="${opts.fill ?? INK}" font-family="DejaVu Sans Mono, Liberation Mono, monospace">${esc(text)}</text>`
    );
  };
  const SEP = () => {
    y += 12;
    p.push(`<text x="${PAD}" y="${y}" font-size="17" fill="${MUTED}" font-family="DejaVu Sans Mono, monospace">${"-".repeat(52)}</text>`);
    y += 22;
  };
  const ROW = (left: string, right: string, opts: { bold?: boolean; size?: number } = {}) => {
    p.push(
      `<text x="${PAD}" y="${y}" font-size="${opts.size ?? 19}"${opts.bold ? ' font-weight="bold"' : ""} fill="${INK}" font-family="DejaVu Sans Mono, monospace">${esc(left)}</text>`
    );
    p.push(
      `<text x="${W - PAD}" y="${y}" text-anchor="end" font-size="${opts.size ?? 19}"${opts.bold ? ' font-weight="bold"' : ""} fill="${INK}" font-family="DejaVu Sans Mono, monospace">${esc(right)}</text>`
    );
    y += 27;
  };

  // ── Header ──
  y = 66;
  T("iKARAL PROFESSIONAL SERVICE", { size: 26, bold: true });
  y += 32;
  T(input.storeLine || "Palu · Sulawesi Tengah", { size: 17, fill: MUTED });
  y += 26;
  T(`Tel: ${fmtPhone(input.phone)}`, { size: 17, fill: MUTED });
  SEP();

  // ── Identitas order ──
  y += 6;
  ROW("No.", input.code || "-", { bold: true, size: 21 });
  ROW("Tgl", fmtDateWita(input.createdAt));
  ROW("Sales", input.sales || "Nevra");
  ROW("Kasir", input.kasir || "-");
  ROW("Customer", input.customerName || "-");
  SEP();

  // ── Item ──
  y += 4;
  const items = Array.isArray(input.items) ? input.items : [];
  for (const it of items) {
    for (const ln of wrap(it.productName, 44)) {
      T(ln, { x: PAD, anchor: "start", size: 19 });
      y += 26;
    }
    p.push(
      `<text x="${PAD + 14}" y="${y}" font-size="18" fill="${MUTED}" font-family="DejaVu Sans Mono, monospace">${esc(`${it.qty} x ${fmtRp(it.price)}`)}</text>`
    );
    p.push(
      `<text x="${W - PAD}" y="${y}" text-anchor="end" font-size="18" fill="${INK}" font-family="DejaVu Sans Mono, monospace">${esc(fmtRp(Number(it.qty) * Number(it.price)))}</text>`
    );
    y += 28;
  }
  SEP();

  // ── Total ──
  y += 4;
  ROW("Subtotal", fmtRp(input.subtotal));
  if (Number(input.shipping) > 0) ROW("Ongkir", fmtRp(input.shipping));
  if (Number(input.discount) > 0) ROW("Diskon", `-${fmtRp(input.discount)}`);
  ROW("TOTAL", fmtRp(input.total), { bold: true, size: 24 });
  y += 4;
  ROW("Bayar", String(input.paymentMethod || "COD").toUpperCase(), { size: 18 });
  SEP();

  // ── Stempel status ──
  y += 12;
  const lunas = isLunas(String(input.status || ""));
  T(lunas ? "*** LUNAS ***" : "*** BELUM DIBAYAR ***", { size: 30, bold: true, fill: lunas ? "#0b6b2f" : "#8a1414" });
  y += 40;

  // ── Blok QR (ruang kosong; QR di-composite saat render) ──
  const qrTop = y - 10; // QR 170x170 di tengah
  y += 170 + 34;
  T("Scan untuk cek pesanan", { size: 16, fill: MUTED });
  y += 30;

  // ── Footer ──
  y += 6;
  T("TERIMA KASIH!", { size: 26, bold: true });
  y += 30;
  T("iKARAL Professional Service", { size: 16, fill: MUTED });
  y += 24;
  T(`Dicetak: ${fmtDateWita(input.printedAt)} WITA`, { size: 14, fill: MUTED });
  y += 18;
  p.push(`<text x="${PAD}" y="${y}" font-size="17" fill="${MUTED}" font-family="DejaVu Sans Mono, monospace">${"~".repeat(52)}</text>`);

  const height = y + PAD;
  const svg = `<svg width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" xmlns="http://www.w3.org/2000/svg"><rect width="${W}" height="${height}" fill="#ffffff"/>${p.join("")}</svg>`;
  return { svg, qrTop, height };
}

/** Render stiker → PNG (640px = 80mm @203dpi, siap print thermal / download). */
export async function buildStikerPng(input: StikerInput): Promise<Buffer> {
  const { svg, qrTop } = buildLayout(input);
  const sharp = (await import("sharp")).default;
  const QRCode = (await import("qrcode")).default;
  const base = await sharp(Buffer.from(svg)).png().toBuffer();
  const qr = await QRCode.toBuffer(String(input.code || "-"), { type: "png", margin: 0, width: 170 });
  const left = Math.round(W / 2 - 85);
  const top = Math.round(Math.max(0, qrTop));
  return sharp(base)
    .composite([{ input: qr, left, top }])
    .png()
    .toBuffer();
}

/** HTML siap print browser → printer thermal 80mm (tombol cetak + tandai terkirim). */
export async function buildStikerHtml(input: StikerInput, orderId: string, autoprint = false): Promise<string> {
  const QRCode = (await import("qrcode")).default;
  const qrData = await QRCode.toDataURL(String(input.code || "-"), { margin: 0, width: 240 });
  const lunas = isLunas(String(input.status || ""));
  const items = Array.isArray(input.items) ? input.items : [];
  const itemHtml = items
    .map((it) => {
      const sub = fmtRp(Number(it.qty) * Number(it.price));
      return `<div class="row"><span>${esc(it.productName)}</span></div>
<div class="row sub"><span class="muted">${it.qty} x ${fmtRp(it.price)}</span><span>${sub}</span></div>`;
    })
    .join("\n");

  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>STIKER ${esc(input.code)}</title>
<style>
  /* 26 Okt 2026 (perintah Kapten): kertas stiker thermal 79 x 89 mm. */
  @page { size: 79mm 89mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 79mm; height: 89mm; }
  body { color:#111; background:#fff; font-family: 'DejaVu Sans Mono','Courier New',monospace; }
  #print { width: 79mm; height: 89mm; padding: 2mm 2.5mm; font-size: 8.5px; line-height: 1.22; overflow: hidden; }
  .c { text-align: center; } .b { font-weight: bold; } .muted { color:#444; }
  .sep { border-top: 1px dashed #000; margin: 2.2px 0; }
  .row { display:flex; justify-content:space-between; gap:6px; }
  .row span:first-child { overflow-wrap:anywhere; }
  .sub { color:#333; }
  .lunas { text-align:center; font-size:12px; font-weight:bold; letter-spacing:.5px; margin:3px 0; }
  .qr { text-align:center; margin:3px 0 1px; }
  .tools { text-align:center; margin:6px 0; }
  .tools button { font-size:13px; padding:5px 12px; cursor:pointer; }
  @media print { .tools { display:none; } }
</style></head>
<body><div id="print">
  <div class="c b" style="font-size:11.5px">iKARAL PROFESSIONAL SERVICE</div>
  <div class="c muted" style="font-size:7.5px">${esc(input.storeLine || "")}</div>
  <div class="c muted" style="font-size:7.5px">Tel: ${esc(fmtPhone(input.phone))}</div>
  <div class="sep"></div>
  <div class="row"><span class="b">No.</span><span class="b">${esc(input.code)}</span></div>
  <div class="row"><span class="muted">Tgl</span><span>${esc(fmtDateWita(input.createdAt))}</span></div>
  <div class="row"><span class="muted">Sales</span><span>${esc(input.sales || "Nevra")}</span></div>
  <div class="row"><span class="muted">Customer</span><span>${esc(input.customerName || "-")}</span></div>
  <div class="sep"></div>
  ${itemHtml}
  <div class="sep"></div>
  <div class="row"><span>Subtotal</span><span>${fmtRp(input.subtotal)}</span></div>
  ${Number(input.shipping) > 0 ? `<div class="row"><span>Ongkir</span><span>${fmtRp(input.shipping)}</span></div>` : ""}
  ${Number(input.discount) > 0 ? `<div class="row"><span>Diskon</span><span>-${fmtRp(input.discount)}</span></div>` : ""}
  <div class="row b" style="font-size:10.5px"><span>TOTAL</span><span>${fmtRp(input.total)}</span></div>
  <div class="row"><span class="muted">Bayar</span><span>${esc(String(input.paymentMethod || "COD").toUpperCase())}</span></div>
  <div class="sep"></div>
  <div class="lunas" style="color:${lunas ? "#0b6b2f" : "#8a1414"}">${lunas ? "*** LUNAS ***" : "*** BELUM DIBAYAR ***"}</div>
  <div class="qr"><img src="${qrData}" width="68" height="68" alt="QR ${esc(input.code)}"><div class="muted" style="font-size:6.5px">Scan untuk cek pesanan</div></div>
  <div class="c b" style="font-size:10px; margin-top:2px">TERIMA KASIH!</div>
  <div class="c muted" style="font-size:6.5px">Dicetak: ${esc(fmtDateWita(input.printedAt))} WITA</div>
  <div class="tools">
    <button onclick="window.print()">🖨️ CETAK STIKER</button>
  </div>
</div>
<script>
  // Catat waktu cetak ke sistem (best-effort, tidak menunggu).
  try { fetch('/api/orders/${encodeURIComponent(orderId)}/printed', { method: 'POST' }).catch(function(){}); } catch (e) {}
</script>
${autoprint ? `<script>setTimeout(function(){ try { window.print(); } catch(e){} }, 900);</script>` : ""}
</body></html>`;
}
