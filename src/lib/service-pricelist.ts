/**
 * ── INTEGRASI HARGA SERVICE IKARAL (08 Sep 2026, perintah Kapten) ──
 * iKiko (CS service) ambil harga dari service.ikaral.id (API pricelist).
 * ISOLASI: data harga di-inject ke prompt, LINK TIDAK PERNAH dikirim ke customer.
 * Cache 30 menit di memori; tanpa key (endpoint publik, rate-limit aman).
 */
import { getDb } from "./db";
import { logPriceSource } from "./price-source-log";

const PRICELIST_URL = "https://service.ikaral.id/api/external/v1/pricelist";
const CACHE_MS = 30 * 60 * 1000;

export interface ServicePriceItem {
  model: string;
  modelSlug: string;
  kategori: string;
  sparepart: string;
  grade: string;
  garansi: string;
  harga: number;
  stok: number;
  status: string;
}

let cache: { at: number; items: ServicePriceItem[] } | null = null;
let inflight: Promise<ServicePriceItem[]> | null = null;

export async function fetchServicePricelist(): Promise<ServicePriceItem[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.items;
  if (inflight) return inflight;
  inflight = (async () => {
    const items: ServicePriceItem[] = [];
    for (let offset = 0; offset < 6000; offset += 500) {
      try {
        const res = await fetch(`${PRICELIST_URL}?limit=500&offset=${offset}`, {
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) break;
        const json = (await res.json()) as { items?: ServicePriceItem[]; total?: number };
        if (!Array.isArray(json.items) || json.items.length === 0) break;
        items.push(...json.items);
        if (json.total && offset + 500 >= json.total) break;
      } catch {
        break;
      }
    }
    cache = { at: Date.now(), items };
    inflight = null;
    return items;
  })();
  return inflight;
}

/* ── 07 Des 2026 (perintah Kapten): sumber pricelist PATEN = master data service
   produk.ikaral.id (API publik yang sama dengan halaman /service-pricelist,
   tab APPLE & ANDROID). Token: PRODUK_SERVICE_API_TOKEN. ── */
const PRODUK_PRICELIST_BASE = String(process.env.PRODUK_SERVICE_API_URL || "https://produk.ikaral.id")
  .trim()
  .replace(/\/+$/, "");
const PRODUK_PRICELIST_CACHE_MS = 30 * 60 * 1000;
let produkCache: { at: number; items: ServicePriceItem[] } | null = null;
let produkInflight: Promise<ServicePriceItem[]> | null = null;

function slugifyModel(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Ambil pricelist service (Apple + Android) dari master data produk.ikaral.id. */
export async function fetchProdukServicePricelist(): Promise<ServicePriceItem[]> {
  if (produkCache && Date.now() - produkCache.at < PRODUK_PRICELIST_CACHE_MS) return produkCache.items;
  if (produkInflight) return produkInflight;
  produkInflight = (async () => {
    const token = String(process.env.PRODUK_SERVICE_API_TOKEN || "").trim();
    if (!token) throw new Error("PRODUK_SERVICE_API_TOKEN belum dikonfigurasi");
    const items: ServicePriceItem[] = [];
    for (const platform of ["APPLE", "ANDROID"] as const) {
      const res = await fetch(`${PRODUK_PRICELIST_BASE}/api/v1/public/pricelist/${platform}?limit=5000`, {
        headers: { Accept: "application/json", "x-api-key": token },
        signal: AbortSignal.timeout(20_000),
      });
      const json = (await res.json().catch(() => null)) as
        | { success?: boolean; data?: Record<string, unknown>[]; error?: string }
        | null;
      if (!res.ok || !json?.success || !Array.isArray(json.data)) {
        throw new Error(json?.error || `Gagal mengambil pricelist ${platform} (HTTP ${res.status})`);
      }
      for (const raw of json.data) {
        const total =
          raw.totalPrice === null || raw.totalPrice === undefined
            ? (Number(raw.partPrice) || 0) + (Number(raw.servicePrice) || 0)
            : Number(raw.totalPrice) || 0;
        if (!total) continue; // item tanpa harga jangan sampai jadi angka karangan
        const model = String(raw.model ?? "").trim();
        if (!model) continue;
        items.push({
          model,
          modelSlug: slugifyModel(model),
          kategori: String(raw.serviceCategory ?? "").trim() || "SERVICE",
          sparepart: String(raw.subCategory ?? raw.serviceCategory ?? "").trim() || "-",
          grade: String(raw.grade ?? "STANDAR").trim() || "STANDAR",
          garansi: String(raw.warranty ?? "-").trim() || "-",
          harga: total,
          stok: Number(raw.stock) || 0,
          status: String(raw.status ?? "").trim() || "TIDAK_DIKETAHUI",
        });
      }
    }
    produkCache = { at: Date.now(), items };
    produkInflight = null;
    return items;
  })();
  return produkInflight;
}

/** Susun blok konteks harga dari daftar item (dipakai sumber produk.ikaral.id & legacy). */
function buildContextFromItems(items: ServicePriceItem[], body: string): string {
  const slugs = matchModels(items, body);
  if (!slugs.length) return "";
  const byModel = new Map<string, Map<string, { harga: number; grade: string; garansi: string; stok: number; status: string }>>();
  for (const it of items) {
    if (!slugs.includes(it.modelSlug)) continue;
    if (!byModel.has(it.modelSlug)) byModel.set(it.modelSlug, new Map());
    const m = byModel.get(it.modelSlug)!;
    const key = `${it.kategori}|${it.sparepart}|${it.grade}`;
    if (!m.has(key) || it.harga < m.get(key)!.harga) {
      m.set(key, { harga: it.harga, grade: it.grade, garansi: it.garansi, stok: it.stok, status: it.status });
    }
  }
  const lines: string[] = [];
  for (const slug of slugs) {
    const cats = byModel.get(slug);
    if (!cats) continue;
    const modelName = items.find((x) => x.modelSlug === slug)?.model ?? slug;
    const rows = [...cats.entries()].slice(0, 6);
    if (!rows.length) continue;
    lines.push(`${modelName}:`);
    for (const [key, v] of rows) {
      const [kategori, sparepart] = key.split("|");
      lines.push(
        `- ${kategori} ${sparepart} [${v.grade}] ${fmt(v.harga)} (${v.status === "TERSEDIA" ? "ready" : "cek stok"}, garansi ${v.garansi})`
      );
    }
    if (lines.length > 18) break;
  }
  if (!lines.length) return "";
  return (
    `DAFTAR HARGA SERVICE IKARAL (harga final resmi toko, sudah termasuk part + jasa pasang — JANGAN kirim link/sumber ke customer, JANGAN sebut harga jual produk, JANGAN pakai kata "estimasi"):\n` +
    lines.join("\n")
  );
}

const MODEL_STOP = new Set([
  "harga", "berapa", "ganti", "service", "servis", "lcd", "layar", "baterai",
  "batre", "battery", "kaca", "back", "glass", "kamera", "speaker", "ic",
  "konektor", "charger", "kabel", "tombol", "home", "flexi", "housing",
  "standar", "super", "premium", "kak", "bang", "min", "gan", "saya", "mau",
  "ingin", "beli", "estimasi", "biaya", "ongkos", "pasang", "perbaiki",
  "iphone", "ip", "hp", "tipe", "seri", "yang", "untuk", "dan", "dengan",
]);

/** Cari kandidat model HP dari teks customer (mis. "iphone 13 pro", "11 promax"). */
function modelTokens(body: string): string[] {
  const t = String(body).toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const words = t.split(/\s+/).filter((w) => w.length >= 1 && !MODEL_STOP.has(w));
  // Gabungkan angka + modifier: "13" "pro" "max" → pertahankan token terpisah.
  return [...new Set(words)];
}

/** Cari model paling cocok di pricelist berdasarkan token teks. */
function matchModels(items: ServicePriceItem[], body: string): string[] {
  const tokens = modelTokens(body);
  const scored = new Map<string, number>();
  for (const it of items) {
    const slug = String(it.modelSlug ?? "").toLowerCase();
    const model = String(it.model ?? "").toLowerCase();
    let s = 0;
    for (const tok of tokens) {
      if (tok.length < 1) continue;
      if (slug.includes(tok)) s += 3;
      else if (model.includes(tok)) s += 2;
    }
    if (s > 0) scored.set(it.modelSlug, (scored.get(it.modelSlug) ?? 0) + s);
  }
  return [...scored.entries()]
    .filter(([, s]) => s >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([slug]) => slug);
}

const fmt = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;

/** Bangun blok konteks harga service utk prompt iKiko (tanpa link). */
const POS_SVC = require("./pos-services.cjs") as {
  fetchPosServices: (opts?: Record<string, unknown>) => Promise<unknown[]>;
  buildPriceBlock: (items: unknown[], message: string, opts?: { fallbackMessages?: string[] }) => string;
  toCompact: (items: unknown[]) => unknown[];
  fromCompact: (arr: unknown[]) => unknown[];
};
let posCache: { at: number; items: unknown[] } | null = null;
let posInflight: Promise<unknown[]> | null = null;

/** Cache bersama di DB (dipakai juga mesin IG): segar -> dipakai; fetch gagal -> pakai cache basi (jangan sampai kosong). */
function readSharedPosCache(): { at: number; items: unknown[] } | null {
  try {
    const r = getDb()
      .prepare("SELECT value, fetched_at FROM agent_price_cache WHERE key = 'pos_services_v1'")
      .get() as { value: string; fetched_at: string } | undefined;
    if (!r) return null;
    const items = POS_SVC.fromCompact(JSON.parse(r.value));
    if (!items.length) return null;
    return { at: new Date(r.fetched_at).getTime() || 0, items };
  } catch {
    return null;
  }
}
function writeSharedPosCache(items: unknown[]): void {
  try {
    getDb()
      .prepare(
        "INSERT INTO agent_price_cache (key,value,fetched_at) VALUES ('pos_services_v1',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, fetched_at=excluded.fetched_at"
      )
      .run(JSON.stringify(POS_SVC.toCompact(items)), new Date().toISOString());
  } catch {
    /* cache opsional */
  }
}

/** 4 Des 2026 (perintah Kapten): harga service dari POS /api/v1/services (baca-saja, key agent CS). */
async function loadPosItems(): Promise<unknown[]> {
  if (!String(process.env.POS_AGENT_CS_KEY ?? "").trim()) return [];
  if (posCache && Date.now() - posCache.at < CACHE_MS) return posCache.items;
  if (posInflight) return posInflight;
  posInflight = (async () => {
    try {
      const shared = readSharedPosCache();
      if (shared && Date.now() - shared.at < CACHE_MS) {
        posCache = shared;
        return shared.items;
      }
      const items = await POS_SVC.fetchPosServices();
      posCache = { at: Date.now(), items };
      writeSharedPosCache(items);
      return items;
    } catch (e) {
      console.warn("[service-pricelist] ambil harga POS gagal:", String((e as Error)?.message ?? e).slice(0, 140));
      const stale = posCache && posCache.items.length ? posCache : readSharedPosCache();
      if (stale) posCache = { at: Date.now() - CACHE_MS + 60_000, items: stale.items }; // coba lagi sekitar 1 menit
      return stale?.items ?? [];
    } finally {
      posInflight = null;
    }
  })();
  return posInflight;
}

export async function buildServicePriceContext(body: string, recentBodies: string[] = []): Promise<string> {
  // 07 Des 2026 (perintah Kapten): sumber pricelist PATEN = master data service
  // produk.ikaral.id — API yang sama dengan halaman /service-pricelist (tab Apple & Android).
  try {
    const items = await fetchProdukServicePricelist();
    const ctx = items.length ? buildContextFromItems(items, body) : "";
    if (ctx) {
      logPriceSource("produk_service_pricelist", body, items.length, "produk.ikaral.id /api/v1/public/pricelist", "ikiko");
      return ctx;
    }
  } catch { /* lanjut fallback */ }
  if (String(process.env.POS_AGENT_CS_KEY ?? "").trim()) {
    try {
      const posItems = await loadPosItems();
      const posCtx = posItems.length ? POS_SVC.buildPriceBlock(posItems, body, { fallbackMessages: recentBodies }) : "";
      if (posCtx) logPriceSource("pos_services", body, posItems.length, "POS /api/v1/services", "ikiko");
      return posCtx;
    } catch {
      return "";
    }
  }
  try {
    const items = await fetchServicePricelist();
    if (!items.length) return "";
    const slugs = matchModels(items, body);
    if (!slugs.length) return "";
    const byModel = new Map<string, Map<string, { harga: number; grade: string; garansi: string; stok: number; status: string }>>();
    for (const it of items) {
      if (!slugs.includes(it.modelSlug)) continue;
      if (!byModel.has(it.modelSlug)) byModel.set(it.modelSlug, new Map());
      const m = byModel.get(it.modelSlug)!;
      const key = `${it.kategori}|${it.sparepart}|${it.grade}`;
      if (!m.has(key) || it.harga < m.get(key)!.harga) {
        m.set(key, { harga: it.harga, grade: it.grade, garansi: it.garansi, stok: it.stok, status: it.status });
      }
    }
    const lines: string[] = [];
    for (const slug of slugs) {
      const cats = byModel.get(slug);
      if (!cats) continue;
      const modelName = items.find((x) => x.modelSlug === slug)?.model ?? slug;
      const rows = [...cats.entries()].slice(0, 6);
      if (!rows.length) continue;
      lines.push(`${modelName}:`);
      for (const [key, v] of rows) {
        const [kategori, sparepart] = key.split("|");
        lines.push(
          `- ${kategori} ${sparepart} [${v.grade}] ${fmt(v.harga)} (${v.status === "TERSEDIA" ? "ready" : "cek stok"}, garansi ${v.garansi})`
        );
      }
      if (lines.length > 18) break;
    }
    if (!lines.length) return "";
    return (
      `DAFTAR HARGA SERVICE IKARAL (harga final resmi toko, sudah termasuk part + jasa pasang — JANGAN kirim link/sumber ke customer, JANGAN sebut harga jual produk, JANGAN pakai kata "estimasi"):\n` +
      lines.join("\n")
    );
  } catch {
    return "";
  }
}

/** Cek status service (nomor nota service) via API publik POS — tanpa link ke customer. */
export async function fetchServiceStatus(code: string): Promise<string> {
  try {
    const res = await fetch(`https://pos.ikaral.id/api/public/service/${encodeURIComponent(code)}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return "";
    const json = (await res.json()) as {
      success?: boolean;
      message?: string;
      data?: {
        nomorService?: string;
        namaCustomer?: string;
        tipePerangkat?: string;
        keluhanCustomer?: string;
        status?: string;
        statusAmbil?: string;
        estimasiSelesai?: string;
        tanggalSelesai?: string | null;
      };
    };
    if (!json.success || !json.data) {
      return `STATUS SERVICE: nomor "${code}" tidak ditemukan di sistem service kami. Minta customer cek kembali nomor service/nota-nya.`;
    }
    const d = json.data;
    const statusLabel =
      String(d.status ?? "").toUpperCase() === "SELESAI"
        ? "SELESAI — siap diambil"
        : String(d.status ?? "");
    return (
      `STATUS SERVICE (data resmi toko — sampaikan natural, JANGAN kirim link):\n` +
      `- Nomor service: ${d.nomorService}\n` +
      `- Nama: ${d.namaCustomer}\n` +
      `- Perangkat: ${d.tipePerangkat}\n` +
      `- Status: ${statusLabel}${d.statusAmbil ? ` · status ambil: ${d.statusAmbil}` : ""}\n` +
      (d.tanggalSelesai ? `- Selesai tanggal: ${d.tanggalSelesai}\n` : "") +
      (d.estimasiSelesai ? `- Estimasi selesai: ${d.estimasiSelesai.slice(0, 10)}\n` : "")
    );
  } catch {
    return "";
  }
}
