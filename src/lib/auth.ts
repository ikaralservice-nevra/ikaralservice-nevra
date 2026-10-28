import crypto from "node:crypto";

/**
 * AUTENTIKASI — 22 Agu 2026 (perintah Kapten)
 * Role permanen: owner (full) | admin (tanpa hapus/batal) | user (read-only).
 * Token = payload.signature (HMAC-SHA256, base64url). Diverifikasi di middleware
 * (edge, Web Crypto) DAN di server (node crypto) — format identik.
 */

export type Role = "owner" | "admin" | "user" | "agent" | "kasir" | "teknisi";

// 02 Sep 2026 (audit keamanan): secret token WAJIB ada di production.
// Fallback hanya untuk development. Kalau kosong saat production, GAGAL KERAS.
const SECRET = (): string => {
  const s = process.env.SECRET_GEN || process.env.ENCRYPTION_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "SECRET_GEN / ENCRYPTION_SECRET wajib diisi di production (jangan pakai fallback dev)."
      );
    }
    return "ikaral-dev-secret-2026";
  }
  return s;
};

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  try {
    const [salt, hash] = String(stored).split(":");
    if (!salt || !hash) return false;
    const test = crypto.scryptSync(pw, salt, 32).toString("hex");
    const a = Buffer.from(test, "hex");
    const b = Buffer.from(hash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export interface TokenPayload {
  u: string; // userId
  r: Role; // role
  exp: number; // expiry ms
}

export function signToken(userId: string, role: Role, expiresInMs = 7 * 24 * 3600 * 1000): string {
  const exp = Date.now() + expiresInMs;
  const payload = Buffer.from(JSON.stringify({ u: userId, r: role, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const [payload, sig] = String(token).split(".");
    if (!payload || !sig) return null;
    const expect = crypto.createHmac("sha256", SECRET()).update(payload).digest("base64url");
    if (sig.length !== expect.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TokenPayload;
    if (!data.exp || Date.now() > data.exp) return null;
    if (data.r !== "owner" && data.r !== "admin" && data.r !== "user" && data.r !== "agent" && data.r !== "kasir" && data.r !== "teknisi") return null;
    return data;
  } catch {
    return null;
  }
}

export const COOKIE_NAME = "ik_session";

/** Helper proteksi API (dipanggil di awal tiap route handler).
 *  Verify cookie → return {userId, role}, atau null kalau tidak valid / tidak diizinkan.
 *  Role gate otomatis berdasarkan method request:
 *  - DELETE → hanya owner (admin dilarang hapus/batal)
 *  - POST/PATCH/PUT → owner + admin.
 *    · role "user" = read-only, mutasi SELALU dilarang.
 *    · role "agent" (human agent login) = akses SANGAT TERBATAS: mutasi hanya
 *      diizinkan di route whitelist yang memanggil requireAuth(req, { agentWrite: true })
 *      (balas chat / tandai dibaca / ubah status percakapan). Route lain tetap diblokir.
 *  - GET → semua role (owner/admin/user/agent)
 */
export function requireAuth(
  req: { cookies: { get(name: string): { value: string } | undefined }; method?: string },
  opts?: { agentWrite?: boolean }
): {
  userId: string;
  role: Role;
} | null {
  const token = req.cookies.get(COOKIE_NAME)?.value ?? "";
  const data = verifyToken(token);
  if (!data) return null;
  const method = String(req.method ?? "GET").toUpperCase();
  if (method === "DELETE" && data.r !== "owner") return null;
  if (method === "POST" || method === "PATCH" || method === "PUT") {
    // 28 Okt 2026: role kasir & teknisi = READ-ONLY (semua status hanya lihat).
    if (data.r === "user" || data.r === "kasir" || data.r === "teknisi") return null;
    if (data.r === "agent" && !opts?.agentWrite) return null;
  }
  return { userId: data.u, role: data.r };
}
