import { NextRequest, NextResponse } from "next/server";
import { verifyToken, COOKIE_NAME } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value ?? "";
  const data = verifyToken(token);
  if (!data) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  const { getDb } = await import("@/lib/db");
  const db = getDb();

  // 08 Sep 2026: token role "agent" → identitas dari tabel agents (human agent).
  // 28 Okt 2026: role kasir & teknisi (login multi-user) juga dari tabel agents.
  if (data.r === "agent" || data.r === "kasir" || data.r === "teknisi") {
    const a = db.prepare(`SELECT id, name, email, role FROM agents WHERE id = ?`).get(data.u) as
      | { id: string; name: string; email: string; role: string }
      | undefined;
    if (!a) return NextResponse.json({ user: null }, { status: 401 });
    return NextResponse.json({
      user: { id: a.id, email: a.email, name: a.name, role: data.r, agentRole: a.role },
    });
  }

  const user = db.prepare(`SELECT id, email, name, role FROM users WHERE id = ? AND active = 1`).get(data.u) as
    | { id: string; email: string; name: string; role: string }
    | undefined;
  if (!user) return NextResponse.json({ user: null }, { status: 401 });
  return NextResponse.json({ user });
}
