import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * OCR lokal via Tesseract (terpasang di VPS) — gratis, cepat, offline.
 * Dipakai untuk MEMBACA TEKS dari gambar (nota/struk, label produk, dokumen)
 * lalu hasilnya diberikan ke model teks DeepSeek. Ini memisahkan peran:
 *   - OpenAI / agent vision  : analisa gambar visual (foto produk).
 *   - DeepSeek / agent CS    : baca teks via OCR (nota, struk, label).
 */
const TESSERACT_BIN = "/usr/bin/tesseract";
const DEFAULT_LANG = "eng+ind";

export async function extractOcrText(
  buffer: Buffer,
  lang = DEFAULT_LANG
): Promise<string> {
  if (!buffer || buffer.length === 0) return "";
  const tmp = path.join(
    os.tmpdir(),
    `ikaral-ocr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`
  );
  fs.writeFileSync(tmp, buffer);
  try {
    return await new Promise<string>((resolve, reject) => {
      execFile(
        TESSERACT_BIN,
        [tmp, "stdout", "-l", lang, "--psm", "3"],
        { timeout: 30000, maxBuffer: 8 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err) {
            return reject(
              new Error(
                `OCR gagal: ${String(stderr || err.message || "").slice(0, 200)}`
              )
            );
          }
          resolve((stdout || "").trim());
        }
      );
    });
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
  }
}

/** Decode base64 gambar (bisa dengan atau tanpa prefix data:) ke Buffer. */
export function imageDataToBuffer(data: string): Buffer {
  const clean = String(data || "").replace(/^data:[^;]+;base64,/, "");
  return Buffer.from(clean, "base64");
}
