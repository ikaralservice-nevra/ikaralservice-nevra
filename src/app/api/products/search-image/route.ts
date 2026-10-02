import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export interface ImageHit {
  url: string;
  thumbnail: string | null;
  title: string;
  source: string | null;
}

/**
 * POST /api/products/search-image
 * Body: { name: string, category?: string }
 * Cari gambar produk berdasarkan nama (reverse of OCR) via SerpAPI Google Images.
 * Butuh env SERPAPI_KEY. Kalau belum diisi, kembalikan pesan konfigurasi yang jelas.
 */
export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { name?: string; category?: string } | null;
  const name = body?.name?.trim();
  if (!name) {
    return NextResponse.json({ error: "Nama produk wajib diisi" }, { status: 400 });
  }

  const key = process.env.SERPAPI_KEY || "";
  if (!key) {
    return NextResponse.json(
      { error: "Fitur cari gambar butuh konfigurasi SERPAPI_KEY (di .env). Isi lalu aktifkan.", code: "NO_KEY" },
      { status: 400 }
    );
  }

  const q = `${name} ${(body?.category ?? "").trim()}`.trim();
  const params = new URLSearchParams({
    engine: "google",
    q,
    tbm: "isch", // google images
    num: "10",
    api_key: key,
  });
  const url = `https://serpapi.com/search.json?${params.toString()}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `Pencarian gambar gagal (${res.status}). ${text.slice(0, 200)}` },
        { status: 502 }
      );
    }
    const data = (await res.json()) as {
      images_results?: { original?: string; thumbnail?: string; title?: string; source?: string }[];
    };
    const images: ImageHit[] = (data.images_results ?? []).slice(0, 10).map((it) => ({
      url: it.original || it.thumbnail || "",
      thumbnail: it.thumbnail || null,
      title: it.title || "",
      source: it.source || null,
    })).filter((it) => it.url);

    if (images.length === 0) {
      return NextResponse.json({ images: [], error: "Tidak ada gambar ditemukan. Coba kata kunci lain." });
    }
    return NextResponse.json({ images, query: q });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Gagal mencari gambar" }, { status: 502 });
  }
}
