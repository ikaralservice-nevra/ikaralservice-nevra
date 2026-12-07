import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Platform = "APPLE" | "ANDROID";

interface ServicePriceItem {
  platform: string;
  brand: string;
  model: string;
  serviceCategory: string;
  subCategory: string;
  grade: string;
  warranty: string;
  partPrice: number | null;
  servicePrice: number | null;
  totalPrice: number | null;
  stock: number;
  status: string;
  source: string;
}

const CACHE_MS = 5 * 60 * 1000;
const g = globalThis as {
  __marketingServicePriceCache?: Partial<Record<Platform, { at: number; items: ServicePriceItem[] }>>;
};
g.__marketingServicePriceCache ??= {};

function baseUrl(): string {
  return String(process.env.PRODUK_SERVICE_API_URL || "").trim().replace(/\/+$/, "");
}

function verifiedBaseUrl(): string {
  const base = baseUrl();
  let host = "";
  try { host = new URL(base).hostname.toLowerCase(); } catch {}
  // 07 Des 2026 (perintah Kapten): sumber pricelist service yang DISETUJUI =
  // master data service produk.ikaral.id (tab Apple & Android, API publik + token).
  // Domain lain tetap diblokir — jangan mengalihkan diam-diam.
  if (host !== "produk.ikaral.id") {
    throw new Error("Pricelist service source harus produk.ikaral.id (perintah Kapten 07 Des 2026); request ke domain lain diblokir.");
  }
  return base;
}

async function loadPlatform(platform: Platform, force = false): Promise<ServicePriceItem[]> {
  const cached = g.__marketingServicePriceCache?.[platform];
  if (!force && cached && Date.now() - cached.at < CACHE_MS) return cached.items;
  const sourceBase = verifiedBaseUrl();
  const token = process.env.PRODUK_SERVICE_API_TOKEN || "";
  if (!token) throw new Error("Token service pricelist belum dikonfigurasi.");
  const res = await fetch(`${sourceBase}/api/v1/public/pricelist/${platform}`, {
    headers: { Accept: "application/json", "x-api-key": token },
    signal: AbortSignal.timeout(45_000),
  });
  const json = (await res.json().catch(() => null)) as
    | { success?: boolean; data?: Record<string, unknown>[]; error?: string }
    | null;
  if (!res.ok || !json?.success || !Array.isArray(json.data)) {
    throw new Error(json?.error || `Gagal mengambil pricelist ${platform} (HTTP ${res.status}).`);
  }
  const items = json.data.map((raw) => ({
    platform: String(raw.platform ?? platform),
    brand: String(raw.brand ?? ""),
    model: String(raw.model ?? ""),
    serviceCategory: String(raw.serviceCategory ?? ""),
    subCategory: String(raw.subCategory ?? ""),
    grade: String(raw.grade ?? ""),
    warranty: String(raw.warranty ?? ""),
    partPrice: raw.partPrice === null || raw.partPrice === undefined ? null : Number(raw.partPrice) || 0,
    servicePrice: raw.servicePrice === null || raw.servicePrice === undefined ? null : Number(raw.servicePrice) || 0,
    totalPrice: raw.totalPrice === null || raw.totalPrice === undefined ? null : Number(raw.totalPrice) || 0,
    stock: Number(raw.stock) || 0,
    status: String(raw.status ?? ""),
    source: String(raw.source ?? ""),
  }));
  g.__marketingServicePriceCache![platform] = { at: Date.now(), items };
  return items;
}

/** GET /api/service-pricelist?platform=APPLE|ANDROID&q=...&refresh=1 */
export async function GET(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const platform: Platform = String(url.searchParams.get("platform") ?? "APPLE").toUpperCase() === "ANDROID" ? "ANDROID" : "APPLE";
  const q = String(url.searchParams.get("q") ?? "").trim().toLowerCase();
  const refresh = url.searchParams.get("refresh") === "1";
  try {
    const all = await loadPlatform(platform, refresh);
    const items = q
      ? all.filter((it) =>
          [it.brand, it.model, it.serviceCategory, it.subCategory, it.grade, it.warranty]
            .join(" ")
            .toLowerCase()
            .includes(q)
        )
      : all;
    return NextResponse.json({
      platform,
      count: items.length,
      total: all.length,
      updatedAt: new Date().toISOString(),
      source: "approved pricelist feed",
      items,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Gagal memuat pricelist." }, { status: 502 });
  }
}
