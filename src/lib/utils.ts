import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 04 Sep 2026: buang kode suplier (SYX/GMX) di AKHIR nama produk — Kapten: kode itu
 *  membuat nama tidak rapih & menyulitkan pencarian. Dipakai di API produk + analisa AI. */
export function normalizeProductName(raw: string): string {
  let out = String(raw ?? "").trim();
  for (let i = 0; i < 3; i++) {
    const m = out.match(/^(.*?)\s*[-–—/]?\s*\(?\s*(SYX|GMX)\s*\)?\s*\.?\s*$/i);
    if (!m || !m[1].trim()) break;
    out = m[1].trim();
  }
  return out;
}

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

export function formatRupiah(value: number) {
  return rupiah.format(value);
}

const shortRupiah = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatRupiahCompact(value: number) {
  return "Rp " + shortRupiah.format(value);
}

const numberFmt = new Intl.NumberFormat("id-ID");

export function formatNumber(value: number) {
  return numberFmt.format(value);
}

export function formatDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return "baru saja";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} mnt`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} jam`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} hr`;
  return formatDate(iso);
}

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
}

export function phoneFromWa(wa: string) {
  return wa.replace("@c.us", "").replace(/^62/, "0");
}