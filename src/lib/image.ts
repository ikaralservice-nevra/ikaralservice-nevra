/**
 * ── Kompres & konversi gambar (02 Sep 2026) ──
 * Dipakai oleh modul Galeri untuk mengompres otomatis semua foto yang diupload
 * menjadi WebP (format paling ringan & didukung WhatsApp). Menggunakan `sharp`.
 *
 * Hasil kompresi:
 *  - Ukuran foto dibatasi (maxDim, default 900px) agar DB & payload API kecil.
 *  - Format diubah ke image/webp (statis, universal, lossy ringan).
 *  - Thumbnail kecil (max 240px) dibuat terpisah untuk grid galeri yang cepat.
 */

import fs from "node:fs";

/** Path logo watermark — bisa dioverride via env WATERMARK_LOGO. */
const WATERMARK_LOGO = process.env.WATERMARK_LOGO || "/opt/marketing-ikaral/public/logo-ikaral.png";
let _logoBuf: Buffer | null | undefined;

/** Baca logo watermark sekali (cache). */
async function getLogoBuffer(): Promise<Buffer | null> {
  if (_logoBuf !== undefined) return _logoBuf;
  try {
    _logoBuf = await fs.promises.readFile(WATERMARK_LOGO);
  } catch {
    _logoBuf = null;
  }
  return _logoBuf;
}

export interface CompressedImage {
  buffer: Buffer;
  mediaType: string; // image/webp
  width: number;
  height: number;
  sizeBytes: number;
}

export interface CompressedWithThumb extends CompressedImage {
  thumbBuffer: Buffer;
  thumbBytes: number;
  /** Ukuran file asli sebelum kompres (base64 di-decode) — untuk bandingkan hemat. */
  originalBytes: number;
}

async function sharpModule() {
  return (await import("sharp")).default;
}

/** Kompres satu buffer gambar jadi WebP ukuran maks maxDim. */
export async function compressImageToWebp(
  input: Buffer,
  opts: { maxDim?: number; quality?: number; watermark?: boolean; logoWidth?: number } = {}
): Promise<CompressedImage> {
  const maxDim = opts.maxDim ?? 900;
  const quality = opts.quality ?? 75;
  const sharp = await sharpModule();
  const meta = await sharp(input).metadata();
  let pipeline = sharp(input)
    .rotate()
    .resize({ width: maxDim, height: maxDim, fit: "inside", withoutEnlargement: true });
  // Watermark logo iKARAL (pojok kanan-bawah, semi-transparan). Aktif saat watermark=true.
  if (opts.watermark) {
    const logo = await getLogoBuffer();
    if (logo) {
      const logoWidth = opts.logoWidth ?? Math.max(90, Math.round(maxDim * 0.12));
      const logoResized = await sharp(logo).resize({ width: logoWidth }).png().toBuffer();
      pipeline = pipeline.composite([
        { input: logoResized, gravity: "southeast", blend: "over", opacity: 0.55 } as unknown as import("sharp").OverlayOptions,
      ]);
    }
  }
  const resized = await pipeline.webp({ quality }).toBuffer();
  const outMeta = await sharp(resized).metadata();
  return {
    buffer: resized,
    mediaType: "image/webp",
    width: outMeta.width ?? meta.width ?? 0,
    height: outMeta.height ?? meta.height ?? 0,
    sizeBytes: resized.length,
  };
}

/** Kompres + buat thumbnail (untuk galeri). */
export async function compressImageWithThumb(
  input: Buffer,
  opts: { maxDim?: number; quality?: number; thumbDim?: number; watermark?: boolean; logoWidth?: number } = {}
): Promise<CompressedWithThumb> {
  const originalBytes = input.length;
  const main = await compressImageToWebp(input, opts);
  const thumbDim = opts.thumbDim ?? 240;
  const thumb = await compressImageToWebp(main.buffer, {
    maxDim: thumbDim,
    quality: 65,
    watermark: false,
  });
  return {
    ...main,
    thumbBuffer: thumb.buffer,
    thumbBytes: thumb.buffer.length,
    originalBytes,
  };
}

/** Decode base64 (bisa dengan/ tanpa prefix data:) lalu kompres. */
export async function compressBase64Image(
  data: string,
  opts?: { maxDim?: number; quality?: number; watermark?: boolean; logoWidth?: number }
): Promise<CompressedWithThumb> {
  const clean = String(data || "").replace(/^data:[^;]+;base64,/, "");
  const buf = Buffer.from(clean, "base64");
  return compressImageWithThumb(buf, opts);
}

export function bufferToBase64(buf: Buffer): string {
  return buf.toString("base64");
}

/**
 * Produk kolom `products.image` ditampilkan frontend sebagai `data:image/jpeg;base64`.
 * Fungsi ini mengubah gambar apa pun (termasuk WebP galeri) jadi JPEG base64 agar
 * kompatibel & tetap kecil. Dipakai saat "Jadikan Foto Produk".
 */
export async function toJpegBase64(
  input: Buffer,
  opts: { maxDim?: number; quality?: number } = {}
): Promise<string> {
  const maxDim = opts.maxDim ?? 900;
  const quality = opts.quality ?? 80;
  const sharp = await sharpModule();
  const buf = await sharp(input)
    .rotate()
    .resize({ width: maxDim, height: maxDim, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality })
    .toBuffer();
  return buf.toString("base64");
}
