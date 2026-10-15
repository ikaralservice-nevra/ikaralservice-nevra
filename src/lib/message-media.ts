import fs from "node:fs/promises";
import path from "node:path";
import { MESSAGE_MEDIA_DIR } from "./runtime-paths";

const MEDIA_DIR = MESSAGE_MEDIA_DIR;

function safeExtension(mediaType: string): string {
  const subtype = String(mediaType).split("/")[1]?.split(";")[0]?.toLowerCase() || "bin";
  return subtype.replace(/[^a-z0-9]+/g, "").slice(0, 12) || "bin";
}

/**
 * Simpan media (masuk/keluar) ke disk. Menerima SEMUA tipe media agar
 * gambar, video, audio, dokumen, dan stiker bisa dilihat kembali di Inbox.
 * Best-effort: kegagalan menyimpan tidak boleh menggagalkan alur pesan.
 */
export async function saveMessageMedia(
  buffer: Buffer,
  mediaType: string,
  messageId: string
): Promise<{ path: string; mime: string; size: number } | null> {
  if (!buffer || !buffer.length) return null;
  const mime = String(mediaType || "application/octet-stream");
  try {
    await fs.mkdir(MEDIA_DIR, { recursive: true });
    const filename = `${messageId}.${safeExtension(mime)}`;
    await fs.writeFile(path.join(MEDIA_DIR, filename), buffer, { mode: 0o600 });
    return { path: filename, mime, size: buffer.length };
  } catch {
    return null;
  }
}

// Alias kompatibilitas — dipakai jalur pesan masuk (gambar dsb).
export const saveIncomingMessageMedia = saveMessageMedia;

// Alias eksplisit untuk jalur pesan keluar (kupon, nota, form, foto produk).
export const saveOutgoingMessageMedia = saveMessageMedia;

export async function readMessageMedia(filename: string): Promise<Buffer> {
  const safe = path.basename(filename);
  if (!safe || safe !== filename) throw new Error("Invalid media path");
  return fs.readFile(path.join(MEDIA_DIR, safe));
}
