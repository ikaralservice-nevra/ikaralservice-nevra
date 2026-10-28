/**
 * 28 Okt 2026 — SURVEY HARGA PASAR (Fase D, perintah Kapten).
 * Sumber: SerpAPI Google Shopping — lokasi Sulawesi Utara & Sulawesi Tengah
 * (Tondano/Manado & Palu). Harga pasar = MEDIAN dari hasil nyata (bukan
 * mengarang); sumber & URL dicatat apa adanya. Harga boleh di bawah modal
 * (data nyata — keputusan Kapten).
 */

export interface MarketPriceResult {
  price: number | null;
  source: string;
  url: string;
  count: number;
  samples: { price: number; source: string; title: string }[];
}

function parseRupiah(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return null;
  const cleaned = v.replace(/[^0-9.,]/g, "").replace(/\./g, "").replace(/,/g, ".");
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function locationForBranch(cabang: string): string {
  const c = (cabang || "").toLowerCase();
  if (c.includes("tondano") || c.includes("tdc") || c.includes("manado")) {
    return "Tondano, Sulawesi Utara, Indonesia";
  }
  return "Palu, Sulawesi Tengah, Indonesia";
}

export async function searchMarketPrice(
  query: string,
  location: string
): Promise<MarketPriceResult> {
  const key = process.env.SERPAPI_KEY;
  if (!key) throw new Error("SERPAPI_KEY belum diisi di .env");

  const url = new URL("https://serpapi.com/search.json");
  url.searchParams.set("engine", "google_shopping");
  url.searchParams.set("q", query);
  url.searchParams.set("location", location);
  url.searchParams.set("hl", "id");
  url.searchParams.set("gl", "id");
  url.searchParams.set("api_key", key);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`SerpAPI HTTP ${res.status}`);
  const json = (await res.json()) as {
    shopping_results?: Record<string, unknown>[];
    error?: string;
  };
  if (json.error) throw new Error(String(json.error));

  const items = json.shopping_results ?? [];
  const samples: { price: number; source: string; title: string }[] = [];
  for (const it of items) {
    const price =
      parseRupiah(it.extracted_price) ?? parseRupiah(it.product_price) ?? parseRupiah(it.price);
    if (price && price > 0 && price < 100_000_000) {
      samples.push({
        price,
        source: String(it.source ?? ""),
        title: String(it.title ?? ""),
      });
    }
    if (samples.length >= 12) break;
  }

  if (!samples.length) {
    return { price: null, source: "", url: "", count: items.length, samples: [] };
  }

  const sorted = [...samples].sort((a, b) => a.price - b.price);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? sorted[mid].price
      : Math.round((sorted[mid - 1].price + sorted[mid].price) / 2);
  // Representasi sumber: hasil yang harganya paling dekat dengan median.
  const rep = sorted.reduce((best, s) =>
    Math.abs(s.price - median) < Math.abs(best.price - median) ? s : best
  );

  return {
    price: median,
    source: rep.source,
    url: "",
    count: items.length,
    samples: sorted.slice(0, 5),
  };
}
