import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { importMasterRows } from "@/lib/master";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST /api/master/import — impor Excel Master Barang POS.
 * Header yang dipakai: kodeBarang, namaBarang, kategori, supplier, hargaBeli,
 * nilaiMargin, hargaJual, stok, stokMinimum, barcode, cabang, fotoUrl.
 */
export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner" && auth.role !== "admin") {
    return NextResponse.json({ error: "Hanya owner/admin." }, { status: 403 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "File Excel wajib diunggah." }, { status: 400 });
  }
  if (file.size > 25 * 1024 * 1024) {
    return NextResponse.json({ error: "Ukuran Excel maksimal 25 MB." }, { status: 400 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const wb = XLSX.read(buffer, { type: "buffer" });
    const sheetName = wb.SheetNames.includes("Master Barang") ? "Master Barang" : wb.SheetNames[0];
    if (!sheetName) throw new Error("Workbook kosong.");
    const sheet = wb.Sheets[sheetName]!;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
    const result = importMasterRows(rows);
    return NextResponse.json({ ...result, sheet: sheetName });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal membaca Excel." },
      { status: 400 }
    );
  }
}
