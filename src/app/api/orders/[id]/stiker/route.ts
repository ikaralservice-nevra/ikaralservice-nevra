import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { buildStikerPng, buildStikerHtml } from "@/lib/stiker";
import { storeForDevice } from "@/lib/nevra-cod/geo";

export const dynamic = "force-dynamic";

/** GET /api/orders/[id]/stiker?format=html|png
 *  Stiker thermal (80mm) — dicetak manusia setelah kurir OJOL menjemput &
 *  pembayaran diterima. format=html → halaman siap print browser + tombol cetak. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  const order = db
    .prepare(
      `SELECT o.*, c.name AS customer_name FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!order) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });

  const items = (() => {
    try {
      const arr = JSON.parse(String(order.items ?? "[]"));
      return (Array.isArray(arr) ? arr : []).map((it: Record<string, unknown>) => ({
        productName: String(it.productName ?? it.name ?? ""),
        qty: Number(it.qty ?? 1),
        price: Number(it.price ?? 0),
      }));
    } catch {
      return [];
    }
  })();

  const devRow = db
    .prepare(`SELECT number, store FROM devices WHERE id = ?`)
    .get(String(order.device_id ?? "")) as { number?: string; store?: string } | undefined;
  const isSulut = storeForDevice(String(devRow?.store ?? ""))?.id === "tondano";

  const input = {
    code: String(order.code ?? id),
    createdAt: String(order.created_at ?? ""),
    customerName: String(order.customer_name ?? "Pelanggan"),
    items,
    subtotal: Number(order.subtotal ?? 0),
    shipping: Number(order.shipping ?? 0),
    discount: Number(order.discount ?? 0),
    total: Number(order.total ?? 0),
    paymentMethod: String(order.payment_method ?? "cod"),
    status: String(order.status ?? "created"),
    storeName: isSulut ? "iKARAL Tondano" : "iKARAL Palu",
    storeLine: isSulut
      ? "Tondano · Jl. Sam Ratulangi Lingkar I, Wawalintouan"
      : "Palu · Jl. H. Hayun, Besusu Bar.",
    phone: String(devRow?.number ?? ""),
    sales: "Nevra",
    kasir: String(order.printed_by ?? ""),
    printedAt: String(order.printed_at ?? "") || undefined,
  };

  const format = (req.nextUrl.searchParams.get("format") ?? "png").toLowerCase();
  if (format === "html") {
    // 17 Okt 2026 (perintah Kapten): autoprint=1 → window.print() otomatis
    // (dipakai Print Center untuk mencetak stiker thermal TANPA klik manual).
    const autoprint = (req.nextUrl.searchParams.get("autoprint") ?? "") === "1";
    const html = await buildStikerHtml(input, id, autoprint);
    return new NextResponse(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  if (format === "pdf") {
    // PDF tidak disediakan untuk stiker (cetak langsung dari HTML 80mm).
    return NextResponse.json({ error: "Format stiker: html atau png" }, { status: 400 });
  }
  const png = await buildStikerPng(input);
  const safeCode = String(order.code ?? id).replace(/[^a-zA-Z0-9-]/g, "");
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `inline; filename="Stiker-${safeCode}.png"`,
    },
  });
}
