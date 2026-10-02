/**
 * ── RATE LIMIT LOGIN (29 Agu 2026, audit keamanan Kapten) ──
 * Proteksi brute-force endpoint login dashboard.
 * In-memory per IP: maks 5 percobaan gagal / 15 menit.
 * Lebih dari itu → 429 + kunci 15 menit (Retry-After).
 *
 * Catatan: state hilang saat proses restart — memadai untuk standalone
 * Next.js single-process (server.js). Untuk multi-instance butuh store
 * bersama (redis), belum diperlukan.
 */

interface Bucket {
  count: number;
  resetAt: number;
  blockedUntil: number;
  blockLoggedAt: number;
}

const WINDOW_MS = 15 * 60 * 1000; // 15 menit
const MAX_ATTEMPTS = 5;

const buckets = new Map<string, Bucket>();
let lastSweep = 0;

/** Bersihkan bucket kadaluarsa tiap menit agar Map tidak membengkak. */
function sweep(): void {
  const now = Date.now();
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of buckets) {
    if (now > b.resetAt && now > b.blockedUntil) buckets.delete(k);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  /** true hanya saat blokir BARU diterapkan (untuk alarm sekali saja). */
  justBlocked: boolean;
}

export function checkLoginRateLimit(ip: string): RateLimitResult {
  sweep();
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b) {
    b = { count: 0, resetAt: now + WINDOW_MS, blockedUntil: 0, blockLoggedAt: 0 };
    buckets.set(ip, b);
  }

  // Jendela baru: reset counter.
  if (now > b.resetAt) {
    b.count = 0;
    b.resetAt = now + WINDOW_MS;
    b.blockedUntil = 0;
    b.blockLoggedAt = 0;
  }

  // Masih dalam masa kunci.
  if (b.blockedUntil > now) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil((b.blockedUntil - now) / 1000),
      justBlocked: false,
    };
  }

  // Percobaan kelebihan batas → kunci 15 menit.
  if (b.count >= MAX_ATTEMPTS) {
    const justBlocked = b.blockLoggedAt !== b.resetAt;
    b.blockedUntil = now + WINDOW_MS;
    b.blockLoggedAt = b.resetAt;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil(WINDOW_MS / 1000),
      justBlocked,
    };
  }

  return { allowed: true, remaining: MAX_ATTEMPTS - b.count, retryAfterSec: 0, justBlocked: false };
}

export function recordLoginFailure(ip: string): void {
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b) {
    b = { count: 1, resetAt: now + WINDOW_MS, blockedUntil: 0, blockLoggedAt: 0 };
    buckets.set(ip, b);
    return;
  }
  if (now > b.resetAt) {
    b.count = 1;
    b.resetAt = now + WINDOW_MS;
    b.blockedUntil = 0;
    b.blockLoggedAt = 0;
    return;
  }
  b.count += 1;
}

/** Login sukses → hapus catatan gagal untuk IP tsb. */
export function clearLoginFailures(ip: string): void {
  buckets.delete(ip);
}
