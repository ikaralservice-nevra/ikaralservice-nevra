import { getDb } from "./db";

/**
 * ── BOT TELEGRAM MONITORING (23 Agu 2026, perintah Kapten) ──
 * Semua event penting ditulis ke tabel `monitor_events`; bot Telegram
 * (script terpisah: marketing/bot/bot.js) mem-polling tabel ini lalu
 * mengirim ke chat Kapten. Anti-duplikat via kolom sent_at.
 *
 * Tipe event:
 *  - login          : login sukses dashboard (user + IP)
 *  - login_fail     : percobaan login gagal (alarm keamanan)
 *  - order_paid     : transaksi lunas / closing (uang masuk)
 *  - handoff        : butuh campur tangan manusia (eskalasi / keyword admin)
 *  - lead_hot       : lead skor ≥ 70 (calon pembeli panas)
 *  - order_big      : order besar (≥ threshold) — layak perhatian CS
 *  - product_missing: barang ditanyakan tapi tidak ada di katalog
 *
 * 29 Agu 2026 (perintah Kapten) — trigger penting tambahan:
 *  - rude_words     : pelanggan berkata kasar
 *  - spam_attempt   : pola pesan spam
 *  - command_attempt: upaya injeksi perintah/code ke AI
 *  - angry_customer : pelanggan marah-marah
 *  - want_human     : minta admin/manusia (bukan bot)
 *  - disappointed   : kecewa / komplain pelayanan
 *  - ai_no_response : AI gagal membalas pesan pelanggan
 */
export type MonitorEventType =
  | "login"
  | "login_fail"
  | "order_paid"
  | "order_created"
  | "handoff"
  | "lead_hot"
  | "order_big"
  | "product_missing"
  | "rude_words"
  | "spam_attempt"
  | "command_attempt"
  | "angry_customer"
  | "want_human"
  | "disappointed"
  | "ai_no_response"
  | "cod_location"
  | "order_pending_location"
  | "restock_needed"
  | "daily_recap"
  | "form_komplain"
  | "form_komplain_diterima"
  | "booking_created"
  | "booking_kupon"
  | "cs_handoff"
  | "new_incoming"
  | "device_offline"
  | "order_cancelled";

export function monitorEvent(
  type: MonitorEventType,
  title: string,
  detail = "",
  payload: Record<string, unknown> = {}
): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO monitor_events (id, type, title, detail, payload, created_at, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`
    ).run(
      `mev_${Math.random().toString(36).slice(2, 10)}`,
      type,
      title,
      detail,
      JSON.stringify(payload),
      new Date().toISOString()
    );
  } catch {
    /* monitoring tidak boleh menggagalkan alur utama */
  }
}

/** IP asli dari header (nginx X-Forwarded-For) — anti-spoof tidak kritis di sini. */
export function clientIp(headers: Headers): string {
  try {
    const xff = headers.get("x-forwarded-for");
    if (xff) return String(xff).split(",")[0].trim();
    return headers.get("x-real-ip") ?? "127.0.0.1";
  } catch {
    return "unknown";
  }
}
