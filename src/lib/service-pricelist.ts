/**
 * ── INTEGRASI HARGA SERVICE IKARAL (08 Sep 2026, perintah Kapten) ──
 * iKiko (CS service) ambil harga dari service.ikaral.id (API pricelist).
 * ISOLASI: data harga di-inject ke prompt, LINK TIDAK PERNAH dikirim ke customer.
 * Cache 30 menit di memori; tanpa key (endpoint publik, rate-limit aman).
 */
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
export async function buildServicePriceContext(body: string): Promise<string> {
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
      `DAFTAR HARGA SERVICE IKARAL (estimasi resmi toko — JANGAN kirim link/sumber ke customer, JANGAN sebut harga jual produk, selalu bilang "estimasi, fix setelah dicek teknisi"):\n` +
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
