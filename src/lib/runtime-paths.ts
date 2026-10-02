import path from "node:path";

/**
 * Runtime data harus terpisah dari artefak Next standalone.
 * Lokal tetap memakai .data; VPS menetapkan IKARAL_DATA_DIR ke folder data
 * production yang persisten.
 */
export const RUNTIME_DATA_DIR = path.resolve(
  process.env.IKARAL_DATA_DIR || path.join(process.cwd(), ".data")
);

export const WA_SESSIONS_DIR = path.join(RUNTIME_DATA_DIR, "wa-sessions");
export const MESSAGE_MEDIA_DIR = path.join(RUNTIME_DATA_DIR, "message-media");