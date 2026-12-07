import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { buildServiceKuponPdf, buildServiceKuponPng, type ServiceKuponInput } from "@/lib/service-kupon";

export const dynamic = "force-dynamic";

/** GET /api/service-bookings/[id]/kupon?format=png[&download=1]
 *  Kupon BOOKING SERVICE iKiko — terpisah dari kupon order Nevra.
 *  Kupon hanya tersedia untuk booking berstatus terverifikasi ke atas
 *  (sudah sharelok). Booking tanpa sharelok TIDAK punya kupon. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;

  const b = db
    .prepare(`SELECT * FROM service_bookings WHERE id = ?`)
    .get(id) as Record<string, unknown> | undefined;
  if (!b) return NextResponse.json({ error: "Booking tidak ditemukan" }, { status: 404 });
  const status = String(b.status ?? "");
  if (["menunggu_data", "menunggu_lokasi", "batal"].includes(status)) {
    return NextResponse.json(
      { error: "Kupon belum terbit — booking masih menunggu sharelok / dibatalkan" },
      { status: 409 }
    );
  }

  const devRow = db
    .prepare(`SELECT number, store FROM devices WHERE id = ?`)
    .get(String(b.device_id ?? "")) as { number?: string; store?: string } | undefined;
  const isSulut = /manado|tondano/i.test(String(devRow?.store ?? ""));

  const kuponInput: ServiceKuponInput = {
    code: String(b.code ?? id),
    createdAt: String(b.created_at ?? ""),
    customerName: String(b.customer_name ?? "Pelanggan"),
    phone: String(b.phone ?? devRow?.number ?? ""),
    address: String(b.address ?? ""),
    brand: String(b.brand ?? ""),
    model: String(b.model ?? ""),
    complaint: String(b.complaint ?? ""),
    actualDamage: String(b.actual_damage ?? ""),
    estCost: String(b.est_cost ?? ""),
    estDuration: String(b.est_duration ?? ""),
    technician: String(b.technician_name ?? ""),
    source: String(b.source ?? "whatsapp") === "instagram" ? "instagram" : "whatsapp",
    storeName: isSulut ? "iKARAL Tondano" : "iKARAL Palu",
    storeLine: isSulut
      ? "Jl. Sam Ratulangi Lingkar I, Wawalintouan, Tondano Timur"
      : "Jl. H. Hayun, Besusu Bar., Palu Timur",
  };

  const download = req.nextUrl.searchParams.get("download");
  const format = req.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "png";
  const safeCode = String(b.code ?? id).replace(/[^a-zA-Z0-9-]/g, "");
  const file = format === "pdf" ? await buildServiceKuponPdf(kuponInput) : await buildServiceKuponPng(kuponInput);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "image/png",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Kupon-Service-${safeCode}.${format}"`,
    },
  });
}
