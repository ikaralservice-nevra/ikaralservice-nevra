// NEVRA COD — geo.ts (data toko REAL per 9 Okt 2026 — perintah Kapten)
// Haversine + geofence area layanan (Sulawesi Tengah & Sulawesi Utara) + titik toko asli.
// Modul murni (tanpa dependensi eksternal) — bisa di-test standalone.

export interface GeoPoint {
  lat: number; // derajat desimal
  lng: number;
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Jarak dua titik (meter) — rumus Haversine. */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(s));
}

/** Format jarak jadi label manusiawi ("850 m" / "4.2 km"). */
export function distanceLabel(meters: number): string {
  if (!Number.isFinite(meters)) return "-";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function inBoundingBox(p: GeoPoint, box: BoundingBox): boolean {
  return p.lat >= box.minLat && p.lat <= box.maxLat && p.lng >= box.minLng && p.lng <= box.maxLng;
}

// ── AREA LAYANAN (perkiraan kasar — Sulteng & Sulut) ─────────────────────────
// Sulawesi Tengah: membentang Morowali (selatan) s.d. Buol (utara).
// Sulawesi Utara: Bolaang Mongondow s.d. Kep. Sangihe/Talaud.
export const AREA_SULTENG: BoundingBox = {
  minLat: -3.2,
  maxLat: 1.6,
  minLng: 119.0,
  maxLng: 124.0,
};

export const AREA_SULUT: BoundingBox = {
  minLat: 0.3,
  maxLat: 5.0,
  minLng: 123.0,
  maxLng: 127.5,
};

export interface AreaCheck {
  ok: boolean;
  area: "sulteng" | "sulut" | "outside";
}

/** Cek apakah titik masuk area layanan COD. */
export function checkServiceArea(p: GeoPoint): AreaCheck {
  if (inBoundingBox(p, AREA_SULTENG)) return { ok: true, area: "sulteng" };
  if (inBoundingBox(p, AREA_SULUT)) return { ok: true, area: "sulut" };
  return { ok: false, area: "outside" };
}

// ── TITIK TOKO ASLI (Google Maps, diverifikasi 9 Okt 2026) ──────────────────
export interface StoreInfo {
  id: string;
  name: string;
  address: string;
  point: GeoPoint;
  mapsUrl: string;
}

export const STORES: StoreInfo[] = [
  {
    id: "palu",
    name: "iKaral Apple Service Palu",
    address: "Jl. H. Hayun, Besusu Bar., Kec. Palu Tim., Kota Palu, Sulawesi Tengah 94231",
    point: { lat: -0.8920965, lng: 119.8677103 },
    mapsUrl: "https://maps.app.goo.gl/FXbFDnYbWLgbCZEk7",
  },
  {
    id: "tondano",
    name: "Apple Service Tondano",
    address: "JL. Sam Ratulangi Lingkar I, Wawalintouan, Ranowangko, Tondano Timur, Minahasa, Sulawesi Utara",
    point: { lat: 1.3026838, lng: 124.9113918 },
    mapsUrl: "https://maps.app.goo.gl/uBUTDo1KwjmWy17q8",
  },
];

export function getStore(id: string): StoreInfo | undefined {
  return STORES.find((s) => s.id === id);
}

/** Toko terdekat dari titik customer. */
export function nearestStore(p: GeoPoint): { store: StoreInfo; distanceM: number } {
  let best = STORES[0];
  let bestD = Infinity;
  for (const s of STORES) {
    const d = haversineMeters(p, s.point);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return { store: best, distanceM: bestD };
}

/** Toko berdasarkan label line WA (device.store) — 26 Okt 2026, perintah Kapten.
 *  Satu nomor Tondano, satu nomor Palu: pickup ojol WAJIB ikut toko line,
 *  bukan toko terdekat dari titik customer. */
export function storeForDevice(storeLabel: string | undefined | null): StoreInfo | undefined {
  const t = String(storeLabel ?? "").toLowerCase();
  if (/(tondano|manado|sulut)/.test(t)) return STORES.find((s) => s.id === "tondano");
  if (/(palu|sulteng|pusat|admin)/.test(t)) return STORES.find((s) => s.id === "palu");
  return undefined;
}

/** Toko efektif: ikut line WA bila jelas; kalau label kosong, pakai terdekat. */
export function resolveStoreForCustomer(
  p: GeoPoint,
  storeLabel?: string | null
): { store: StoreInfo; distanceM: number } {
  const byDevice = storeForDevice(storeLabel);
  if (byDevice) {
    return { store: byDevice, distanceM: haversineMeters(p, byDevice.point) };
  }
  return nearestStore(p);
}
