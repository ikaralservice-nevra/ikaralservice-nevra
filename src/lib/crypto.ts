import crypto from "node:crypto";

// Shared AES-256-GCM helpers for encrypting sensitive values at rest
// (WhatsApp Cloud tokens, AI provider API keys, etc.).
// The encryption secret MUST be provided via ENCRYPTION_SECRET in production;
// the fallback below only keeps local development working.

/**
 * 02 Sep 2026 (audit keamanan): secret enkripsi WAJIB ada di production.
 * Fallback "ikaral-dev-secret" hanya untuk development lokal. Kalau env
 * ENCRYPTION_SECRET kosong saat production, proses GAGAL KERAS (fail-fast)
 * agar data terenkripsi tidak diam-diam pakai kunci default yang bisa dipalsukan.
 */
function secretKey(): Buffer {
  const secret = process.env.ENCRYPTION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "ENCRYPTION_SECRET wajib diisi di production (jangan pakai fallback dev)."
      );
    }
    return crypto.createHash("sha256").update("ikaral-dev-secret").digest();
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptSecret(value: string): string {
  const key = secretKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${enc.toString("base64")}`;
}

export function decryptSecret(value: string): string {
  const key = secretKey();
  try {
    const [ivB64, tagB64, dataB64] = value.split(".");
    const iv = Buffer.from(ivB64, "base64");
    const tag = Buffer.from(tagB64, "base64");
    const data = Buffer.from(dataB64, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
