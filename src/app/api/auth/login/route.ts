import { NextRequest, NextResponse } from "next/server";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { signToken, verifyPassword, hashPassword, COOKIE_NAME, type Role } from "@/lib/auth";
import { monitorEvent, clientIp } from "@/lib/monitor";
import { checkLoginRateLimit, recordLoginFailure, clearLoginFailures } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// 02 Sep 2026 (audit keamanan): hash dummy agar verifikasi password SELALU
// dijalankan dengan biaya scrypt yang sama — tidak membocorkan apakah email
// terdaftar (mencegah timing attack).
const DUMMY_HASH = hashPassword("ikaral-dummy-password");

export async function POST(req: NextRequest) {
  initDb();
  const db = getDb();
  const body = (await req.json().catch(() => null)) as { email?: string; password?: string } | null;
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");

  if (!email || !password) {
    return NextResponse.json({ error: "Email dan password wajib diisi" }, { status: 400 });
  }

  const ip = clientIp(req.headers);

  // Rate-limit login (audit keamanan 29 Agu 2026): maks 5 gagal / 15 menit per IP.
  const rl = checkLoginRateLimit(ip);
  if (!rl.allowed) {
    if (rl.justBlocked) {
      monitorEvent("login_fail", `Login DIBLOKIR (rate-limit): ${email}`, `IP ${ip} terkunci 15 menit`, {
        email,
        ip,
      });
    }
    return NextResponse.json(
      { error: "Terlalu banyak percobaan gagal. Coba lagi nanti." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const user = db.prepare(`SELECT * FROM users WHERE email = ? AND active = 1`).get(email) as
    | { id: string; email: string; name: string; password_hash: string; role: string }
    | undefined;

  // Verifikasi password SELALU dijalankan (dummy hash utk user tak dikenal)
  // agar waktu respons seragam & tidak membocorkan keberadaan email.
  const valid = verifyPassword(password, user?.password_hash ?? DUMMY_HASH);

  // 08 Sep 2026 (login human agent): kalau bukan user dashboard, coba tabel agents.
  // Agent login = role SANGAT TERBATAS "agent" (hanya lihat + balas chat).
  // Catatan: kalau email ADA di tabel users, tabel agents TIDAK dicek (users menang).
  let sessionUser: { id: string; email: string; name: string; role: Role } | null = null;
  if (user && valid) {
    sessionUser = { id: user.id, email: user.email, name: user.name, role: user.role as Role };
  } else if (!user) {
    const agent = db.prepare(`SELECT * FROM agents WHERE email = ?`).get(email) as
      | { id: string; email: string; name: string; password_hash: string | null; role: string }
      | undefined;
    if (agent && agent.password_hash && verifyPassword(password, agent.password_hash)) {
      // 28 Okt 2026 (perintah Kapten): role kasir/teknisi dari agents.role.
      // KEAMANAN: role owner/admin di tabel agents TIDAK pernah diangkat ke
      // session (mencegah eskalasi privilege) — selain kasir/teknisi tetap "agent".
      const agentRole =
        agent.role === "kasir" || agent.role === "teknisi" ? (agent.role as Role) : ("agent" as Role);
      sessionUser = { id: agent.id, email: agent.email, name: agent.name, role: agentRole };
    }
  }

  if (!sessionUser) {
    recordLoginFailure(ip);
    // Bot Telegram: alarm percobaan login gagal (keamanan).
    monitorEvent("login_fail", `Login GAGAL: ${email}`, `IP ${ip}`, { email, ip });
    return NextResponse.json({ error: "Email atau password salah" }, { status: 401 });
  }

  clearLoginFailures(ip);
  if (sessionUser.role !== "agent") {
    db.prepare(`UPDATE users SET last_login_at = ? WHERE id = ?`).run(new Date().toISOString(), sessionUser.id);
  }
  // Bot Telegram: catat login sukses.
  monitorEvent("login", `Login: ${sessionUser.name}`, `IP ${ip}`, {
    email: sessionUser.email,
    name: sessionUser.name,
    ip,
  });

  const token = signToken(sessionUser.id, sessionUser.role);
  const res = NextResponse.json({
    ok: true,
    user: { id: sessionUser.id, email: sessionUser.email, name: sessionUser.name, role: sessionUser.role },
  });
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    // AUTH_COOKIE_SECURE=false memaksa cookie non-Secure (khusus uji via http:// IP,
    // mis. klon VPS tanpa HTTPS). Default tetap mengikuti environment produksi.
    secure:
      process.env.AUTH_COOKIE_SECURE === "false"
        ? false
        : process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  return res;
}
