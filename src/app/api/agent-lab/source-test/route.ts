import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { fetchSourcePrices, listSourceCategories, readProfile, setCache } from "@/lib/agent-brain";

// UJI KONEKSI SUMBER HARGA (pos.ikaral.id / service.ikaral.id) — OWNER ONLY.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function owner(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner") return NextResponse.json({ error: "Hanya owner." }, { status: 403 });
  return null;
}

export async function POST(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const body = (await req.json().catch(() => null)) as { source?: string; saveKey?: string } | null;
  const source = body?.source === "service" ? "service" : "pos";
  const profile = readProfile();
  const res = await fetchSourcePrices(source, profile);
  const categories = source === "pos" ? await listSourceCategories(profile) : res.categories;
  if (res.ok && source === "pos") {
    // simpan cuplikan agar prompt berikutnya cepat (tanpa menunggu cache kedaluwarsa)
    setCache(`src_pos_${String(profile.source_pos_key || "").trim() ? "key" : "pub"}`, JSON.stringify(res.sample.slice(0, 200)));
  }
  return NextResponse.json({
    ok: res.ok,
    source,
    error: res.error || null,
    count: res.count,
    sample: res.sample,
    categories: categories.slice(0, 80),
  });
}
