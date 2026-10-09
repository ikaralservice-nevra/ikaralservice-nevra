// NEVRA COD — cod-state.ts
// State machine alur COD manual. Murni, tanpa dependensi.

export type CodState =
  | "draft"
  | "struk_terkirim"
  | "menunggu_pickup"
  | "dikirim"
  | "cod_lunas"
  | "batal";

export const COD_STATES: CodState[] = [
  "draft",
  "struk_terkirim",
  "menunggu_pickup",
  "dikirim",
  "cod_lunas",
  "batal",
];

// Transisi yang diizinkan.
const TRANSITIONS: Record<CodState, CodState[]> = {
  draft: ["struk_terkirim", "batal"],
  struk_terkirim: ["menunggu_pickup", "batal"],
  menunggu_pickup: ["dikirim", "batal"],
  dikirim: ["cod_lunas", "batal"],
  cod_lunas: [], // terminal
  batal: [], // terminal
};

export function canTransition(from: CodState, to: CodState): boolean {
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function nextState(from: CodState): CodState | null {
  const allowed = TRANSITIONS[from] ?? [];
  return allowed.find((s) => s !== "batal") ?? null;
}

export interface CodSnapshot {
  state: CodState;
  orderCode: string;
  courier?: string; // gojek | maxim | lain
  buktiPath?: string; // path screenshot bukti pesanan OJOL
  updatedAt: string;
}

/** Label manusiawi tiap state (untuk tampilan CRM/Inbox). */
export const COD_STATE_LABEL: Record<CodState, string> = {
  draft: "Draft (belum kirim struk)",
  struk_terkirim: "Struk terkirim",
  menunggu_pickup: "Menunggu penjemputan OJOL",
  dikirim: "Barang diambil kurir",
  cod_lunas: "COD lunas",
  batal: "Dibatalkan",
};
