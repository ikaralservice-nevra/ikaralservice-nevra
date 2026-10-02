import fs from "node:fs/promises";
import path from "node:path";
import { MESSAGE_MEDIA_DIR } from "./runtime-paths";

const MEDIA_DIR = MESSAGE_MEDIA_DIR;

function safeExtension(mediaType: string): string {
  const subtype = String(mediaType).split("/")[1]?.split(";")[0]?.toLowerCase() || "bin";
  return subtype.replace(/[^a-z0-9]+/g, "").slice(0, 12) || "bin";
}

export async function saveIncomingMessageMedia(
  buffer: Buffer,
  mediaType: string,
  messageId: string
): Promise<{ path: string; mime: string; size: number } | null> {
  if (!buffer.length || !String(mediaType).startsWith("image/")) return null;
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  const filename = `${messageId}.${safeExtension(mediaType)}`;
  await fs.writeFile(path.join(MEDIA_DIR, filename), buffer, { mode: 0o600 });
  return { path: filename, mime: mediaType, size: buffer.length };
}

export async function readMessageMedia(filename: string): Promise<Buffer> {
  const safe = path.basename(filename);
  if (!safe || safe !== filename) throw new Error("Invalid media path");
  return fs.readFile(path.join(MEDIA_DIR, safe));
}
