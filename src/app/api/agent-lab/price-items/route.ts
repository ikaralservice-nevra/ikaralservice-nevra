import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { addPriceItem, clearAutoPrices, deletePriceItem, listPriceItems } from "@/lib/agent-brain";

// DAFTAR HARGA TERSTRUKTUR (item manual) — OWNER ONLY.
export const dynamic = "force-dynamic";

function owner(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner") return NextResponse.json({ error: "Hanya owner." }, { status: 403 });
  return null;
}

export async function GET(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  return NextResponse.json({ items: listPriceItems() });
}

export async function POST(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const body = (await req.json().catch(() => null)) as { name?: string; price?: number; category?: string } | null;
  if (!body?.name || String(body.name).trim().length < 2) {
    return NextResponse.json({ error: "Nama item minimal 2 huruf" }, { status: 400 });
  }
  const id = addPriceItem(String(body.name).trim(), Number(body.price) || 0, String(body.category || "").trim());
  return NextResponse.json({ ok: true, id, items: listPriceItems() });
}

export async function DELETE(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const url = new URL(req.url);
  if (url.searchParams.get("all") === "auto") {
    clearAutoPrices();
    return NextResponse.json({ ok: true });
  }
  const id = url.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id wajib" }, { status: 400 });
  deletePriceItem(id);
  return NextResponse.json({ ok: true });
}
