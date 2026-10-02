import { createHmac, timingSafeEqual as cryptoTimingSafeEqual } from "node:crypto";

/**
 * ── VERIFIKASI SIGNATURE WEBHOOK (02 Sep 2026, audit keamanan) ──
 * Helper murni (tanpa DB/Next) untuk memvalidasi keaslian payload webhook
 * masuk (pembayaran & Meta/WhatsApp Cloud). Dipakai oleh:
 *   - /api/wa/payment-webhook  (HMAC-SHA256 atau token Xendit)
 *   - /api/wa/webhook          (X-Hub-Signature-256 Meta)
 */

function hmacHex(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("hex");
}

function safeEqual(a: string | Buffer, b: string | Buffer): boolean {
  const ba = Buffer.isBuffer(a) ? a : Buffer.from(String(a));
  const bb = Buffer.isBuffer(b) ? b : Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return cryptoTimingSafeEqual(ba, bb);
}

/** Verifikasi HMAC-SHA256 (hex) dari body mentah terhadap secret. */
export function verifyHmacSha256(
  secret: string,
  rawBody: string,
  signature: string | null | undefined
): boolean {
  if (!secret || !signature) return false;
  const expect = hmacHex(secret, rawBody);
  return safeEqual(expect, String(signature).trim().toLowerCase());
}

/** Verifikasi token rahasia polos (gaya Xendit x-callback-token). */
export function verifySecretToken(
  secret: string,
  token: string | null | undefined
): boolean {
  if (!secret || !token) return false;
  return safeEqual(secret, String(token).trim());
}

/** Verifikasi header `X-Hub-Signature-256` Meta: "sha256=<hex>". */
export function verifyMetaSignature(
  secret: string,
  rawBody: string,
  header: string | null | undefined
): boolean {
  if (!secret || !header) return false;
  const m = /^sha256=([a-f0-9]+)$/i.exec(String(header).trim());
  if (!m) return false;
  const expect = hmacHex(secret, rawBody);
  return safeEqual(expect, m[1].toLowerCase());
}

