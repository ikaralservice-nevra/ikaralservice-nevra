// BOOKING SERVICE iKIKO — logika inti (perintah Kapten 28 Okt 2026).
// TERPISAH dari flow order produk Nevra. Aturan emas:
//   TANPA PESAN LOKASI (sharelok, kode pesan "location") → TIDAK ADA KUPON.
//   Sharelok = pesan masuk jenis location/live-location (BUKAN teks) — jadi
//   pemicu kepercayaan bahwa calon customer NYATA (filter kompetitor/heaters).
// Follow-up 2x: ±8 menit setelah minta sharelok, lalu besoknya jam 13:00 WITA.
import { getDb } from "./db";
const {
  computeFollowUpTimes: computeFollowUpTimesPolicy,
  rescheduleStage2IfAlreadyDue,
} = require("./service-booking-policy.cjs") as typeof import("./service-booking-policy.cjs");

export const BOOKING_DIRECTIVE = "BOOKING: MULAI";
export const IKIKO_AGENT_ID = "aia_ikiko_cs";

export type BookingStatus =
  | "menunggu_data"
  | "menunggu_lokasi"
  | "terverifikasi"
  | "diterima"
  | "dikerjakan"
  | "selesai"
  | "batal";

export interface BookingRow {
  id: string;
  code: string;
  conversation_id: string;
  customer_id: string;
  device_id: string;
  agent_id: string;
  source: string;
  customer_name: string;
  phone: string;
  address: string;
  brand: string;
  model: string;
  complaint: string;
  actual_damage: string;
  condition_note: string;
  est_cost: string;
  est_duration: string;
  technician_id: string;
  technician_name: string;
  status: string;
  lat: number | null;
  lng: number | null;
  location_label: string;
  distance_m: number;
  queue_no: string;
  kupon_path: string;
  kupon_sent_at: string | null;
  followup1_at: string | null;
  followup1_sent_at: string | null;
  followup2_at: string | null;
  followup2_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Nomor booking: BKG-YYYYMM-0001 (berbeda dari INV order produk). */
export function nextBookingCode(db: ReturnType<typeof getDb>): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const prefix = `BKG-${year}${month}`;
  const row = db
    .prepare(`SELECT code FROM service_bookings WHERE code LIKE ? ORDER BY code DESC LIMIT 1`)
    .get(`${prefix}-%`) as { code?: string } | undefined;
  const last = row?.code ? Number(String(row.code).split("-").pop()) || 0 : 0;
  return `${prefix}-${String(last + 1).padStart(4, "0")}`;
}

/** Nomor antrian store (per hari, WITA): A-01, A-02, ... — dicetak di kupon/konfirmasi. */
export function nextQueueNo(db: ReturnType<typeof getDb>): string {
  try {
    const wita = new Date(Date.now() + 8 * 3600 * 1000);
    const day = wita.toISOString().slice(0, 10);
    // awal hari WITA dalam UTC = 00:00 WITA - 8 jam
    const startUtc = new Date(`${day}T00:00:00.000Z`).getTime() - 8 * 3600 * 1000;
    const row = db
      .prepare(`SELECT COUNT(*) AS c FROM service_bookings WHERE created_at >= ?`)
      .get(new Date(startUtc).toISOString()) as { c?: number } | undefined;
    const n = Number(row?.c ?? 0) + 1;
    return `A-${String(n).padStart(2, "0")}`;
  } catch {
    return "";
  }
}

/** Waktu follow-up: #1 = +8 menit, #2 = besoknya 13:00 WITA (perintah Kapten). */
export function computeFollowUpTimes(fromIso: string): { fu1: string; fu2: string } {
  return computeFollowUpTimesPolicy(fromIso);
}

export function normalizePhone(raw: string): string {
  let s = String(raw ?? "").replace(/[^\d]/g, "");
  if (s.startsWith("0")) s = "62" + s.slice(1);
  if (!s.startsWith("62")) s = "62" + s;
  return s;
}

/** Sumber booking: lead dari IG (first touch) tetap bericon Instagram. */
export function resolveBookingSource(db: ReturnType<typeof getDb>, phone: string): "whatsapp" | "instagram" {
  const norm = normalizePhone(phone);
  if (!norm || norm === "62") return "whatsapp";
  try {
    const row = db
      .prepare(
        `SELECT 1 FROM customers WHERE source = 'instagram' AND (replace(replace(replace(wa,'+',''),' ',''),'-','') = ? OR replace(replace(replace(phone,'+',''),' ',''),'-','') = ?) LIMIT 1`
      )
      .get(norm, norm);
    return row ? "instagram" : "whatsapp";
  } catch {
    return "whatsapp";
  }
}

/** Booking aktif terbaru (belum selesai/batal) untuk percakapan ini. */
export function getActiveBooking(
  db: ReturnType<typeof getDb>,
  conversationId: string
): BookingRow | undefined {
  return db
    .prepare(
      `SELECT * FROM service_bookings
       WHERE conversation_id = ? AND status IN ('menunggu_data','menunggu_lokasi')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(conversationId) as unknown as BookingRow | undefined;
}

export function createDraftBooking(
  db: ReturnType<typeof getDb>,
  opts: {
    conversationId: string;
    customerId: string;
    deviceId: string;
    agentId: string;
    customerName?: string;
  }
): BookingRow {
  const now = new Date().toISOString();
  const id = `svcb_${Math.random().toString(36).slice(2, 10)}`;
  const code = nextBookingCode(db);
  const queueNo = nextQueueNo(db);
  db.prepare(
    `INSERT INTO service_bookings (id, code, conversation_id, customer_id, device_id, agent_id, source,
       customer_name, status, queue_no, followup1_at, followup2_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'whatsapp', ?, 'menunggu_data', ?, NULL, NULL, ?, ?)`
  ).run(
    id,
    code,
    opts.conversationId,
    opts.customerId,
    opts.deviceId,
    opts.agentId,
    String(opts.customerName ?? ""),
    queueNo,
    now,
    now
  );
  return db.prepare(`SELECT * FROM service_bookings WHERE id = ?`).get(id) as unknown as BookingRow;
}

export interface BookingTemplateData {
  name?: string;
  phone?: string;
  address?: string;
  brand?: string;
  model?: string;
  complaint?: string;
}

/** Parse template balasan customer: "Nama: … / No WA: … / Alamat: … / Merk: … / Tipe: … / Keluhan: …" */
export function parseBookingTemplate(text: string): BookingTemplateData | null {
  const t = String(text ?? "");
  const grab = (label: string): string => {
    // 30 Okt 2026 (perintah Kapten): alternasi WAJIB dibungkus (?:...) — sebelumnya
    // "merk|brand" match kata "Merk" saja tanpa grup capture → m[1] undefined →
    // .trim() crash → data template customer tidak pernah masuk ke booking.
    const m = t.match(new RegExp(`(?:${label})\\s*[:=]\\s*([^\\n]+)`, "i"));
    if (!m || m[1] === undefined) return "";
    return String(m[1]).trim();
  };
  const data: BookingTemplateData = {
    name: grab("nama(?:\\s+lengkap)?"),
    phone: grab("(?:no\\.?\\s*)?(?:wa|hp|whatsapp|telepon|ponsel)"),
    address: grab("alamat"),
    brand: grab("merk|brand"),
    model: grab("tipe|type|model"),
    complaint: grab("keluhan|kerusakan|gejala"),
  };
  // Minimal: nama + WA + alamat. Merk/tipe/keluhan boleh menyusul.
  if (!data.name || !data.phone) return null;
  return data;
}

export function updateBookingFromTemplate(
  db: ReturnType<typeof getDb>,
  bookingId: string,
  data: BookingTemplateData
): BookingRow | undefined {
  const now = new Date().toISOString();
  const current = db.prepare(`SELECT status FROM service_bookings WHERE id = ?`).get(bookingId) as
    | { status?: string }
    | undefined;
  const set: string[] = ["updated_at = ?"];
  const params: (string | number | null)[] = [now];
  const put = (col: string, val?: string) => {
    if (val && val.trim()) {
      set.push(`${col} = ?`);
      params.push(val.trim());
    }
  };
  put("customer_name", data.name);
  put("phone", data.phone ? normalizePhone(data.phone) : undefined);
  put("address", data.address);
  put("brand", data.brand);
  put("model", data.model);
  put("complaint", data.complaint);
  // Begin location reminders only after data is complete; do not revive old
  // draft deadlines that expired while the customer was still filling the form.
  if (data.name && data.phone) {
    set.push(`status = 'menunggu_lokasi'`);
    if (String(current?.status ?? "") === "menunggu_data") {
      const { fu1, fu2 } = computeFollowUpTimes(now);
      set.push("followup1_at = ?", "followup2_at = ?", "followup1_sent_at = NULL", "followup2_sent_at = NULL");
      params.push(fu1, fu2);
    }
  }
  params.push(bookingId);
  db.prepare(`UPDATE service_bookings SET ${set.join(", ")} WHERE id = ?`).run(...params);
  return db.prepare(`SELECT * FROM service_bookings WHERE id = ?`).get(bookingId) as unknown as BookingRow | undefined;
}

/** Sumber data estimasi dari riwayat percakapan (estimasi yang disebut iKiko). */
export function updateBookingEstimate(
  db: ReturnType<typeof getDb>,
  bookingId: string,
  estCost?: string,
  estDuration?: string
): void {
  const now = new Date().toISOString();
  const set: string[] = ["updated_at = ?"];
  const params: (string | number | null)[] = [now];
  if (estCost && estCost.trim()) {
    set.push("est_cost = ?");
    params.push(estCost.trim());
  }
  if (estDuration && estDuration.trim()) {
    set.push("est_duration = ?");
    params.push(estDuration.trim());
  }
  params.push(bookingId);
  db.prepare(`UPDATE service_bookings SET ${set.join(", ")} WHERE id = ?`).run(...params);
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

/** Titik toko: dari settings.store_locations, fallback titik Palu/Tondano. */
const STORE_FALLBACK: { name: string; lat: number; lng: number }[] = [
  { name: "iKARAL Palu", lat: -0.8920965, lng: 119.8677103 },
  { name: "iKARAL Tondano", lat: 1.3028327, lng: 124.9114041 },
];

export function nearestStorePoint(
  db: ReturnType<typeof getDb>,
  lat: number,
  lng: number
): { name: string; distanceM: number } {
  let points = STORE_FALLBACK;
  try {
    const row = db.prepare(`SELECT store_locations FROM settings LIMIT 1`).get() as
      | { store_locations?: string }
      | undefined;
    const arr = row?.store_locations ? JSON.parse(String(row.store_locations)) : [];
    if (Array.isArray(arr) && arr.length) {
      points = arr
        .map((s: Record<string, unknown>) => ({
          name: String(s.name ?? s.store ?? "iKARAL"),
          lat: Number(s.lat),
          lng: Number(s.lng),
        }))
        .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng));
    }
  } catch {
    /* fallback */
  }
  let best = { name: "iKARAL Palu", distanceM: Number.MAX_SAFE_INTEGER };
  for (const p of points) {
    const d = haversineMeters(lat, lng, p.lat, p.lng);
    if (d < best.distanceM) best = { name: p.name, distanceM: d };
  }
  return best;
}

/** Sharelok masuk → booking TERVERIFIKASI. Ini SATU-SATUNYA jalur ke kupon. */
export function finalizeBookingWithLocation(
  db: ReturnType<typeof getDb>,
  bookingId: string,
  lat: number,
  lng: number,
  locationLabel = ""
): BookingRow | undefined {
  const now = new Date().toISOString();
  const near = nearestStorePoint(db, lat, lng);
  db.prepare(
    `UPDATE service_bookings
     SET status = 'terverifikasi', lat = ?, lng = ?, location_label = ?, distance_m = ?,
         followup1_at = NULL, followup2_at = NULL, updated_at = ?
     WHERE id = ?`
  ).run(lat, lng, locationLabel || near.name, near.distanceM, now, bookingId);
  return db.prepare(`SELECT * FROM service_bookings WHERE id = ?`).get(bookingId) as unknown as BookingRow | undefined;
}

export function setKuponSent(db: ReturnType<typeof getDb>, bookingId: string, filePath: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE service_bookings SET kupon_path = ?, kupon_sent_at = ?, updated_at = ? WHERE id = ?`
  ).run(filePath, now, now, bookingId);
}

/** Batalkan follow-up tertunda (customer sudah balas / lokasi sudah masuk). */
export function cancelPendingFollowUps(db: ReturnType<typeof getDb>, bookingId: string): void {
  db.prepare(
    `UPDATE service_bookings SET followup1_at = NULL, followup2_at = NULL, updated_at = ? WHERE id = ?`
  ).run(new Date().toISOString(), bookingId);
}

export function dueFollowUps(db: ReturnType<typeof getDb>): (BookingRow & { fu_stage: 1 | 2 })[] {
  const now = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT *, 1 AS fu_stage FROM service_bookings
       WHERE status = 'menunggu_lokasi' AND followup1_at IS NOT NULL AND followup1_at <= ? AND followup1_sent_at IS NULL
       UNION ALL
       SELECT *, 2 AS fu_stage FROM service_bookings
       WHERE status = 'menunggu_lokasi' AND followup2_at IS NOT NULL AND followup2_at <= ? AND followup2_sent_at IS NULL
         AND followup1_sent_at IS NOT NULL
       ORDER BY created_at ASC LIMIT 5`
    )
    .all(now, now) as unknown as (BookingRow & { fu_stage: 1 | 2 })[];
  return rows;
}

export function markFollowUpSent(db: ReturnType<typeof getDb>, bookingId: string, stage: 1 | 2): void {
  const now = new Date().toISOString();
  const col = stage === 1 ? "followup1_sent_at" : "followup2_sent_at";
  db.prepare(`UPDATE service_bookings SET ${col} = ?, updated_at = ? WHERE id = ?`).run(now, now, bookingId);
  if (stage === 1) {
    const row = db.prepare(`SELECT followup2_at, followup2_sent_at FROM service_bookings WHERE id = ?`).get(bookingId) as
      | { followup2_at?: string | null; followup2_sent_at?: string | null }
      | undefined;
    if (row?.followup2_at && !row.followup2_sent_at) {
      const next = rescheduleStage2IfAlreadyDue(String(row.followup2_at), now);
      if (next !== row.followup2_at) {
        db.prepare(`UPDATE service_bookings SET followup2_at = ?, updated_at = ? WHERE id = ?`).run(next, now, bookingId);
      }
    }
  }
}

/** Teks follow-up — WAJIB lembut, ramah, baik (perintah Kapten). */
export const BOOKING_FOLLOWUP_TEXT: Record<1 | 2, string> = {
  1:
    "Kak, iKiko bantu cek lagi ya 😊 Untuk kupon booking-nya masih perlu lokasi kakak. " +
    "Boleh kirim share lokasi dari WhatsApp HP ya, nanti iKiko langsung proses 🙏",
  2:
    "Selamat siang kak 🙏 Ini iKiko mau cek, apakah kakak masih ingin dibuatkan kupon booking servisnya? " +
    "Kalau ya, cukup kirim share lokasi ya kak. Tidak apa-apa kalau belum sempat, iKiko siap bantu kapan pun 😊",
};

/** Teks permintaan data (template) — dikirim saat customer setuju booking. */
export function bookingTemplateText(name?: string, phone?: string): string {
  return (
    "Baik kak, iKiko buatkan kupon booking servisnya ya 😊\n" +
    "Mohon dilengkapi datanya kak:\n\n" +
    `Nama: ${name || "…"}\n` +
    `No. WA aktif: ${phone || "…"}\n` +
    "Alamat: …\n" +
    "Merk & tipe HP: …\n" +
    "Keluhan singkat: …\n\n" +
    "Setelah itu, bantu kirim share lokasi ya kak (klik 📎 → Lokasi) — " +
    "itu jadi pegangan iKiko supaya kuponnya bisa langsung diproses 🙏"
  );
}

export const BOOKING_SHARELOK_TEXT =
  "Terima kasih datanya kak 🙏 Sekarang bantu share lokasi ya kak (klik 📎 → Lokasi dari WhatsApp HP). " +
  "Setelah lokasi masuk, kupon booking-nya langsung iKiko kirim 😊";

export const BOOKING_DONE_PREFIX = "Oke kak, kupon booking servisnya sudah jadi ya 🎉";
