import { getDb } from "./db";
import {
  getActiveSocketDeviceId,
  normalizeWaNumber,
  sendTextMessage,
  waitForDeviceConnected,
} from "./baileys-sockets";

/**
 * ── GUARDRAIL BROADCAST (22 Agu 2026) ──
 * Membatasi pengiriman massal dan menghormati consent pelanggan.
 * Guardrail ini mengurangi risiko spam, tetapi tidak menjamin akun tidak
 * dibatasi/diblokir oleh WhatsApp. Kepatuhan kebijakan dan kualitas pesan
 * tetap menjadi tanggung jawab operator.
 */
export const BROADCAST_ANTI_BAN = {
  MAX_PER_HOUR: 25, // guardrail maksimum 25 pesan / jam / device
  MAX_PER_DAY: 150, // guardrail maksimum 150 pesan / hari / device
  MIN_DELAY_MS: 20_000, // jeda acak antar pesan: 20–45 detik
  MAX_DELAY_MS: 45_000,
  COOLDOWN_HOURS: 24, // cooldown per nomor penerima (mengurangi spam)
  MAX_LENGTH: 500, // pesan WAJIB pendek
} as const;

/** Jeda antar pesan agar sistem tidak mengirim burst yang agresif. */
export function randomDelay(): Promise<void> {
  const d = Math.floor(
    BROADCAST_ANTI_BAN.MIN_DELAY_MS +
      Math.random() * (BROADCAST_ANTI_BAN.MAX_DELAY_MS - BROADCAST_ANTI_BAN.MIN_DELAY_MS)
  );
  return new Promise((r) => setTimeout(r, d));
}

/** Cek sisa kuota guardrail device. Return string error kalau kena batas. */
export function checkAntiBanQuota(db: ReturnType<typeof getDb>, deviceId: string): string | null {
  const now = new Date();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);

  const hourCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM broadcast_logs WHERE device_id = ? AND status = 'sent' AND sent_at > ?`
      )
      .get(deviceId, hourAgo) as { c: number }
  ).c;
  if (hourCount >= BROADCAST_ANTI_BAN.MAX_PER_HOUR) {
    return `Batas guardrail tercapai: ${BROADCAST_ANTI_BAN.MAX_PER_HOUR} pesan/jam untuk device ${deviceId}. Tunggu jam berikutnya.`;
  }

  const dayCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM broadcast_logs WHERE device_id = ? AND status = 'sent' AND sent_at >= ?`
      )
      .get(deviceId, dayStart.toISOString()) as { c: number }
  ).c;
  if (dayCount >= BROADCAST_ANTI_BAN.MAX_PER_DAY) {
    return `Batas guardrail harian tercapai: ${BROADCAST_ANTI_BAN.MAX_PER_DAY} pesan/hari untuk device ${deviceId}. Lanjut besok.`;
  }
  return null;
}

/** Sudah dapat broadcast dari nomor ini dalam COOLDOWN_HOURS jam? */
export function isInCooldown(db: ReturnType<typeof getDb>, wa: string): boolean {
  const cutoff = new Date(Date.now() - BROADCAST_ANTI_BAN.COOLDOWN_HOURS * 3600 * 1000).toISOString();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM broadcast_logs WHERE wa_number = ? AND status = 'sent' AND sent_at > ?`
    )
    .get(wa, cutoff) as { c: number };
  return row.c > 0;
}

/**
 * Eksekusi pengiriman broadcast di background (fire-and-forget, jangan blok
 * request HTTP). Recipient diambil dari snapshot yang dibuat saat draft disimpan.
 * Setiap pesan: cek consent terbaru → cek kuota → cek cooldown → kirim → catat log.
  // Status broadcast: sending → sent / paused / failed.
 */
export async function runBroadcastJob(broadcastId: string) {
  try {
    const db = getDb();
    const bc = db.prepare(`SELECT * FROM broadcasts WHERE id = ?`).get(broadcastId) as
      | Record<string, unknown>
      | undefined;
    if (!bc) return;

    const deviceId = String(bc.device_id ?? "");
    const body = String(bc.body ?? "");
    // Saat broadcast dilanjutkan setelah pause, pertahankan jumlah yang sudah
    // terkirim agar progress tidak kembali ke nol.
    let sent = (
      db.prepare(`SELECT COUNT(*) AS c FROM broadcast_recipients WHERE broadcast_id = ? AND status = 'sent'`)
        .get(broadcastId) as { c: number }
    ).c;
    let skipped = 0;
    let paused = false;

    // Pastikan socket device benar-benar open.
    const ready = await waitForDeviceConnected(deviceId);
    if (!ready) {
      db.prepare(`UPDATE broadcasts SET status = 'failed', sent_count = 0 WHERE id = ?`).run(broadcastId);
      return;
    }

    const recipients = db
      .prepare(`SELECT id, customer_id, wa_number FROM broadcast_recipients WHERE broadcast_id = ? AND status = 'pending' ORDER BY rowid ASC`)
      .all(broadcastId) as { id: string; customer_id: string; wa_number: string }[];

    if (!recipients.length && Number(bc.audience_count ?? 0) > 0) {
      db.prepare(`UPDATE broadcasts SET status = 'failed' WHERE id = ?`).run(broadcastId);
      return;
    }

    for (const recipient of recipients) {
      // Cek kuota tiap pesan — berhenti total kalau kena batas harian/jam.
      const quotaError = checkAntiBanQuota(db, deviceId);
      if (quotaError) {
        db.prepare(`UPDATE broadcasts SET status = 'paused', sent_count = ? WHERE id = ?`).run(sent, broadcastId);
        paused = true;
        break;
      }

      const customer = db
        .prepare(`SELECT wa, broadcast_consent FROM customers WHERE id = ?`)
        .get(recipient.customer_id) as { wa: string; broadcast_consent: string } | undefined;
      const wa = normalizeWaNumber(String(customer?.wa ?? recipient.wa_number));
      if (customer?.broadcast_consent !== "opted_in") {
        db.prepare(`UPDATE broadcast_recipients SET status = 'skipped', error = ?, sent_at = ? WHERE id = ?`)
          .run("Consent tidak aktif", new Date().toISOString(), recipient.id);
        skipped++;
        continue;
      }
      if (!wa) {
        db.prepare(`UPDATE broadcast_recipients SET status = 'skipped', error = ?, sent_at = ? WHERE id = ?`)
          .run("Nomor WhatsApp tidak valid", new Date().toISOString(), recipient.id);
        skipped++;
        continue;
      }
      if (isInCooldown(db, wa)) {
        db.prepare(`UPDATE broadcast_recipients SET status = 'skipped', error = ?, sent_at = ? WHERE id = ?`)
          .run("Cooldown penerima belum selesai", new Date().toISOString(), recipient.id);
        skipped++;
        continue;
      }

      let ok = false;
      let err = "";
      try {
        ok = await sendTextMessage(deviceId, `${wa}@s.whatsapp.net`, body);
      } catch (e) {
        err = String((e as Error)?.message ?? e).slice(0, 200);
      }

      const logId = `bcl_${Math.random().toString(36).slice(2, 10)}`;
      db.prepare(
        `INSERT INTO broadcast_logs (id, broadcast_id, device_id, wa_number, status, error, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(logId, broadcastId, deviceId, wa, ok ? "sent" : "failed", err, new Date().toISOString());

      db.prepare(`UPDATE broadcast_recipients SET status = ?, error = ?, sent_at = ? WHERE id = ?`)
        .run(ok ? "sent" : "failed", err, new Date().toISOString(), recipient.id);

      if (ok) sent++;
      else skipped++;

      db.prepare(`UPDATE broadcasts SET sent_count = ? WHERE id = ?`).run(sent, broadcastId);
      await randomDelay();
    }

    if (!paused) {
      db.prepare(`UPDATE broadcasts SET status = 'sent', sent_count = ? WHERE id = ?`).run(sent, broadcastId);
    }
  } catch {
    try {
      getDb().prepare(`UPDATE broadcasts SET status = 'failed' WHERE id = ?`).run(broadcastId);
    } catch {
      /* ignore */
    }
  }
}

/**
 * ── SCHEDULER BROADCAST TERJADWAL (02 Sep 2026, audit) ──
 * Sebelumnya status "scheduled" + kolom scheduled_at tidak pernah dieksekusi
 * otomatis. Loop di instrumentation.ts memanggil fungsi ini tiap 60 detik:
 * ambil 1 broadcast due (scheduled_at <= sekarang), pastikan tidak ada yang
 * sedang "sending", pilih device, cek kuota anti-ban, lalu jalankan job.
 */
export async function runScheduledBroadcasts(): Promise<void> {
  try {
    const db = getDb();
    const now = new Date().toISOString();

    // Hanya satu broadcast berjalan pada satu waktu (konsisten dengan route PATCH).
    const active = (
      db.prepare(`SELECT COUNT(*) AS c FROM broadcasts WHERE status = 'sending'`).get() as { c: number }
    ).c;
    if (active > 0) return;

    const due = db
      .prepare(
        `SELECT * FROM broadcasts WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ? ORDER BY scheduled_at ASC LIMIT 1`
      )
      .get(now) as Record<string, unknown> | undefined;
    if (!due) return;

    let deviceId = String(due.device_id ?? "");
    if (!deviceId) deviceId = getActiveSocketDeviceId() ?? "";
    if (!deviceId) {
      const dev = db
        .prepare(`SELECT id FROM devices WHERE status = 'connected' AND paired = 1 LIMIT 1`)
        .get() as { id: string } | undefined;
      if (dev) deviceId = dev.id;
    }

    if (!deviceId) {
      db.prepare(`UPDATE broadcasts SET status = 'failed', sent_count = 0 WHERE id = ?`).run(String(due.id));
      return;
    }

    const quotaError = checkAntiBanQuota(db, deviceId);
    if (quotaError) {
      db.prepare(`UPDATE broadcasts SET status = 'paused' WHERE id = ?`).run(String(due.id));
      return;
    }

    const recipientCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM broadcast_recipients WHERE broadcast_id = ?`).get(String(due.id)) as { c: number }
    ).c;
    if (recipientCount === 0) {
      db.prepare(`UPDATE broadcasts SET status = 'failed' WHERE id = ?`).run(String(due.id));
      return;
    }

    db.prepare(`UPDATE broadcasts SET status = 'sending', sent_count = 0, device_id = ? WHERE id = ?`).run(
      deviceId,
      String(due.id)
    );
    void runBroadcastJob(String(due.id));
  } catch {
    /* scheduler aman */
  }
}
