/**
 * ── FOLLOW-UP HARGA SERVICE iKiko (20 Okt 2026, perintah Kapten) ──
 * Setiap pelanggan bertanya harga service/perbaikan:
 *   1) balasan harga tetap dikirim AI (tanpa bertanya balik soal part/jasa),
 *   2) 4–7 detik kemudian: 1 pesan nego teknisi (teks tetap, dikirim sistem),
 *   3) beberapa menit kemudian: 1 follow-up natural,
 *   4) keesokan harinya: 1 follow-up terakhir (hanya sekali).
 * Anti-spam: semua follow-up otomatis DIBATALKAN begitu pelanggan membalas
 * atau chat diambil alih manusia. Tanpa jam kerja untuk tahap 1 (menempel
 * balasan); tahap 2–3 hanya dikirim 09:00–21:00 WITA.
 */

export const PRICE_FOLLOWUP_STAGE1_TEXT =
  "Harganya nanti kakak bisa nego langsung sama teknisi kami ya kak — itu baru estimasi saya dari harga beberapa waktu lalu 😊";

export const STAGE2_DELAY_MS = 5 * 60 * 1000; // "beberapa menit"
const STAGE3_HOUR_WITA = 10; // besok pagi 10:00–11:30 WITA
const STAGE3_SPREAD_MIN = 90;
/** 24 Okt 2026 (perintah Kapten): follow-up tahap 3 (tanya "sudah/belum")
 *  hanya dikirim s.d. jam 19:00 WITA — lewat itu, jadwal dibatalkan. */
export const STAGE3_LATEST_HOUR_WITA = 19;

const PRICE_WORD =
  /\b(harga|harganya|berapa|brp|biaya|tarif|ongkos|estimasi|estimate|price|hrg)\b/i;
const SERVICE_WORD =
  /(service|servis|perbaikan|perbaiki|ganti|gantinya|tukar|bongkar|pasang|jasa|teknisi|lcd|layar|screen|baterai|batre|battery|kamera|camera|charging|cas|konektor|port|speaker|mic|flex|kaca|back\s?glass|housing|casing|face\s?id|true\s?tone|mati\s?total|bootloop|tidak\s?nyala|ga\s?nyala|gak\s?nyala|kena\s?air|masuk\s?air|water|boros|panas|overheat|sinyal|wifi|bluetooth|audio|getar|vibrator|tombol|touch|sentuh|retak|pecah|garis|bergaris)/i;
const HANDOFF_TEXT = /wa\.me\/|admin penjualan|dibantu admin|sales kami/i;

/** Pertanyaan harga service/perbaikan? (dipakai untuk menjadwalkan follow-up) */
export function isServicePriceQuestion(body: string): boolean {
  const text = String(body ?? "").trim();
  if (text.length < 3) return false;
  return PRICE_WORD.test(text) && SERVICE_WORD.test(text);
}

/** Balasan AI benar-benar memuat angka harga? */
export function replyCarriesPrice(text: string): boolean {
  const t = String(text ?? "");
  if (t.length < 15) return false;
  if (HANDOFF_TEXT.test(t) && !/rp\s?\d/i.test(t)) return false;
  return /rp\s?\d[\d.,]*|\b\d[\d.,]*\s?(?:rb|ribu|jt|juta|k)\b/i.test(t);
}

export function ensurePriceFollowUpTable(db: {
  exec: (sql: string) => unknown;
}): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS price_followups (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      jid TEXT NOT NULL,
      customer_id TEXT,
      agent_id TEXT,
      stage INTEGER NOT NULL,
      due_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      sent_text TEXT,
      created_at TEXT NOT NULL,
      sent_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_price_followups_due
      ON price_followups (status, due_at);
    CREATE INDEX IF NOT EXISTS idx_price_followups_convo
      ON price_followups (conversation_id, status);
  `);
}

function rid(): string {
  return `pf_${Math.random().toString(36).slice(2, 10)}`;
}

/** Jam kerja (WITA) untuk tahap 2–3 — samakan dengan loop follow-up lain. */
function isRestHourNow(): boolean {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Makassar",
      hour12: false,
      hour: "2-digit",
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    return h >= 21 || h < 9;
  } catch {
    return false;
  }
}

/** Geser ke jam buka berikutnya bila di luar jam kerja. */
function nextOpenTime(from: Date): Date {
  const wita = new Date(from.getTime() + 8 * 3600 * 1000);
  const open = new Date(wita);
  open.setHours(9, 0, 0, 0);
  const close = new Date(wita);
  close.setHours(21, 0, 0, 0);
  let res: Date;
  if (wita < open) res = open;
  else if (wita > close) {
    res = new Date(open);
    res.setDate(res.getDate() + 1);
  } else res = wita;
  return new Date(res.getTime() - 8 * 3600 * 1000);
}

/** Besok pagi 10:00–11:30 WITA (dihitung dari waktu dibuat). */
function nextMorningWita(from: Date): Date {
  const wita = new Date(from.getTime() + 8 * 3600 * 1000);
  const target = new Date(wita);
  target.setDate(target.getDate() + 1);
  target.setHours(
    STAGE3_HOUR_WITA,
    Math.floor(Math.random() * STAGE3_SPREAD_MIN),
    0,
    0
  );
  return new Date(target.getTime() - 8 * 3600 * 1000);
}

export interface SchedulePriceFollowUpArgs {
  conversationId: string;
  deviceId: string;
  jid: string;
  customerId: string;
  agentId: string;
  replyText: string;
}

/**
 * Jadwalkan tahap 1–3. Tahap 1 tidak dijadwalkan bila balasan sudah memuat
 * kata "nego" (agar pelanggan tidak menerima kalimat sama dua kali).
 */
export function schedulePriceFollowUps(
  db: { prepare: (sql: string) => any; exec: (sql: string) => unknown },
  args: SchedulePriceFollowUpArgs
): { scheduled: number } {
  ensurePriceFollowUpTable(db);
  const now = new Date();
  const createdAt = now.toISOString();

  // Jangan dobel: satu rangkaian follow-up aktif per percakapan.
  const active = db
    .prepare(
      `SELECT COUNT(*) AS c FROM price_followups WHERE conversation_id = ? AND status = 'pending'`
    )
    .get(args.conversationId) as { c: number };
  if (Number(active?.c ?? 0) > 0) return { scheduled: 0 };

  const rows: { stage: number; due: Date }[] = [];
  if (!/nego/i.test(args.replyText)) {
    rows.push({
      stage: 1,
      due: new Date(now.getTime() + 4000 + Math.floor(Math.random() * 3000)), // 4–7 dtk
    });
  }
  let s2 = new Date(now.getTime() + STAGE2_DELAY_MS);
  if (isRestHourNow()) s2 = nextOpenTime(s2);
  rows.push({ stage: 2, due: s2 });
  const s3 = nextMorningWita(now);
  rows.push({ stage: 3, due: s3 });

  const stmt = db.prepare(
    `INSERT INTO price_followups
       (id, conversation_id, device_id, jid, customer_id, agent_id, stage, due_at, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  );
  for (const r of rows) {
    stmt.run(
      rid(),
      args.conversationId,
      args.deviceId,
      args.jid,
      args.customerId,
      args.agentId,
      r.stage,
      r.due.toISOString(),
      createdAt
    );
  }
  return { scheduled: rows.length };
}

/** Batalkan semua follow-up pending (pelanggan membalas / diambil alih manusia). */
export function cancelPriceFollowUps(
  db: { prepare: (sql: string) => any; exec: (sql: string) => unknown },
  conversationId: string
): void {
  try {
    ensurePriceFollowUpTable(db);
    db.prepare(
      `UPDATE price_followups SET status = 'cancelled'
       WHERE conversation_id = ? AND status = 'pending'`
    ).run(conversationId);
  } catch {
    /* opsional */
  }
}
