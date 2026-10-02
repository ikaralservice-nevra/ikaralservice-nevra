import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { buildNotaHtml, buildNotaPng, buildNotaPdf } from "@/lib/nota";

export const dynamic = "force-dynamic";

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
      `SELECT o.*, c.name AS customer_name, c.wa AS customer_wa, c.address AS customer_address
       FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!order) return NextResponse.json({ error: "Order tidak ditemukan" }, { status: 404 });

  const settings = db.prepare(`SELECT store_name, whatsapp_number FROM settings LIMIT 1`).get() as
    | { store_name?: string; whatsapp_number?: string }
    | undefined;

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

  const notaInput = {
    code: String(order.code ?? id),
    createdAt: String(order.created_at ?? ""),
    items,
    subtotal: Number(order.subtotal ?? 0),
    shipping: Number(order.shipping ?? 0),
    discount: Number(order.discount ?? 0),
    total: Number(order.total ?? 0),
    paymentMethod: String(order.payment_method ?? "-"),
    status: String(order.status ?? "-"),
    customer: {
      name: String(order.customer_name ?? ""),
      wa: String(order.customer_wa ?? ""),
      address: String(order.customer_address ?? ""),
    },
    notes: String(order.notes ?? ""),
    storeName: settings?.store_name || "iKARAL",
    storeInfo: "Palu · Sulawesi Tengah",
  };

  const format = req.nextUrl.searchParams.get("format");
  if (format === "png") {
    const png = await buildNotaPng(notaInput);
    return new NextResponse(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Content-Disposition": `inline; filename="${notaInput.code}.png"` },
    });
  }

  if (format === "pdf") {
    const pdf = await buildNotaPdf(notaInput);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${notaInput.code}.pdf"`,
        "Content-Length": String(pdf.length),
      },
    });
  }

  const html = await buildNotaHtml(notaInput);
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
