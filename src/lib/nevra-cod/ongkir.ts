// NEVRA COD — ongkir.ts
// Estimasi ongkir dari jarak (sebelum API BiteShip aktif).
// Tarif = estimasi konservatif OJOL lokal; silakan sesuaikan kemudian.

export interface OngkirTier {
  maxMeters: number; // batas atas tier (meter)
  flat: number; // ongkir flat (Rp) sampai jarak ini
  perKmOver?: number; // biaya tambahan per km di atas tier (opsional)
}

export const ONGKIR_TIERS: OngkirTier[] = [
  { maxMeters: 3000, flat: 10000 },
  { maxMeters: 10000, flat: 15000 },
  { maxMeters: 25000, flat: 25000 },
  { maxMeters: Infinity, flat: 40000, perKmOver: 2000 },
];

export interface OngkirEstimate {
  distanceM: number;
  amount: number;
  tier: number;
  note: string;
}

/** Estimasi ongkir berdasarkan jarak (meter). */
export function estimateOngkir(distanceM: number): OngkirEstimate {
  const tierIdx = Math.max(
    0,
    ONGKIR_TIERS.findIndex((t) => distanceM <= t.maxMeters)
  );
  const tier = ONGKIR_TIERS[tierIdx] ?? ONGKIR_TIERS[ONGKIR_TIERS.length - 1];

  let amount = tier.flat;
  // perKmOver hanya berlaku untuk tier TERAKHIR (tanpa batas) — dihitung dari
  // batas tier berbatas terakhir (mis. > 25 km: +Rp2.000/km di atas 25 km).
  if (!Number.isFinite(tier.maxMeters) && tier.perKmOver && tierIdx > 0) {
    const prev = ONGKIR_TIERS[tierIdx - 1];
    const overM = Math.max(0, distanceM - prev.maxMeters);
    amount += Math.ceil(overM / 1000) * tier.perKmOver;
  }

  return {
    distanceM,
    amount,
    tier: tierIdx,
    note: "ESTIMASI — dibayar customer langsung ke kurir OJOL.",
  };
}
