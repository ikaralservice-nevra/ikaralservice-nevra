import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { buildKuponPng, kuponStatusLabel } from "@/lib/kupon";

export const dynamic = "force-dynamic";

/** GET /api/orders/[id]/kupon?format=png[&download=1]
 *  Kupon order (representasi order, bukan voucher) — dipakai laman order &
 *  dikirim ke pelanggan via WA saat order dibuat. */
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
  const isSulut = /manado|tondano/i.test(String(devRow?.store ?? ""));

  const png = await buildKuponPng({
    code: String(order.code ?? id),
    createdAt: String(order.created_at ?? ""),
    customerName: String(order.customer_name ?? "Pelanggan"),
    items,
    total: Number(order.total ?? 0),
    paymentMethod: String(order.payment_method ?? "cod"),
    statusLabel: kuponStatusLabel(String(order.status ?? ""), String(order.cod_state ?? "")),
    storeName: isSulut ? "iKARAL Tondano" : "iKARAL Palu",
    storeLine: isSulut
      ? "Jl. Sam Ratulangi Lingkar I, Wawalintouan, Tondano Timur"
      : "Jl. H. Hayun, Besusu Bar., Palu Timur",
    phone: String(devRow?.number ?? ""),
    sales: "Nevra",
  });

  const download = req.nextUrl.searchParams.get("download");
  const safeCode = String(order.code ?? id).replace(/[^a-zA-Z0-9-]/g, "");
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Kupon-${safeCode}.png"`,
    },
  });
}
