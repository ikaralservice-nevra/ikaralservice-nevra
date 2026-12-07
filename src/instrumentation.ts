// Auto-restore sesi WhatsApp saat server start (21 Agu 2026).
// Tanpa ini, setelah restart service, WA yang sudah terhubung tidak
// otomatis tersambung lagi (harus buka QR lagi).
// + 21 Agu 2026: initDb (migrasi schema) saat boot & loop follow-up proaktif.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { initDb } = await import("@/lib/init");
    initDb();
    const { getDb } = await import("@/lib/db");
    const { startQrSession, runFollowUpLoop, runNudgeLoop, runSalesTieredFollowUp, runPriceFollowUpLoop } = await import("@/lib/baileys-sockets");
    const db = getDb();
    const devices = db
      .prepare(`SELECT id FROM devices WHERE (paired = 1 OR status = 'connecting') AND (connection_type IS NULL OR connection_type != 'instagram')`)
      .all() as { id: string }[];
    for (const d of devices) {
      try {
        await startQrSession(d.id);
      } catch {
        /* ignore per-device */
      }
    }
    if (devices.length > 0) {
      console.log(`[boot] auto-restore sesi WA: ${devices.map((d) => d.id).join(", ")}`);
    }

    // Follow-up proaktif: cek tiap 20 menit, kirim follow-up ke percakapan
    // yang diam >24 jam. unref() agar tidak menahan proses shutdown.
    const t = setInterval(() => {
      void runFollowUpLoop().catch(() => {});
      // 16 Okt 2026 (perintah Kapten): follow-up berjenjang sales (1 jam + besok).
      void runSalesTieredFollowUp().catch(() => {});
    }, 20 * 60 * 1000);
    if (typeof t.unref === "function") t.unref();
    console.log("[boot] follow-up loop aktif (interval 20 menit)");

    // Follow-up cepat (nudge): cek tiap 30 detik, kirim satu follow-up natural
    // jika AI sudah balas tapi customer diam 45 detik (reset saat customer balas).
    const n = setInterval(() => {
      void runNudgeLoop().catch(() => {});
    }, 30 * 1000);
    if (typeof n.unref === "function") n.unref();
    console.log("[boot] nudge loop aktif (interval 30 detik)");

    // 20 Nov 2026 (perintah Kapten): handoff auto-resume — AI ambil alih
    // kembali percakapan setelah N menit diam tanpa balasan manusia
    // (kecuali line iKPOS — komplain ditangani iKPOS sampai selesai).
    const hr = setInterval(() => {
      void (async () => {
        try {
          const { runHandoffResumeLoop } = await import("@/lib/baileys-sockets");
          runHandoffResumeLoop();
        } catch {
          /* resume aman */
        }
      })();
    }, 60 * 1000);
    if (typeof hr.unref === "function") hr.unref();
    console.log("[boot] handoff auto-resume aktif (interval 60 detik)");

    // 10 Nov 2026 (perintah Kapten): sequence pasca-pickup OJOL (COD manual)
    // — #2 perjalanan (±2 mnt), #3 rating (setelah ETA), #4 terima kasih.
    const pk = setInterval(() => {
      void (async () => {
        try {
          const { runPickupFollowUps } = await import("@/lib/baileys-sockets");
          await runPickupFollowUps();
        } catch {
          /* sequence pickup aman */
        }
      })();
    }, 30 * 1000);
    if (typeof pk.unref === "function") pk.unref();
    console.log("[boot] pickup follow-up aktif (interval 30 detik)");

    // 20 Okt 2026 (perintah Kapten): follow-up harga service iKiko — tahap 1
    // harus presisi 4–7 detik, jadi dicek tiap 3 detik (query ringan ber-index).
    const pf = setInterval(() => {
      void runPriceFollowUpLoop().catch(() => {});
    }, 3 * 1000);
    if (typeof pf.unref === "function") pf.unref();
    console.log("[boot] price follow-up loop aktif (interval 3 detik)");

    // 28 Okt 2026 (perintah Kapten): follow-up BOOKING SERVICE iKiko — 2x
    // (+8 menit, besok 13:00 WITA), lembut & ramah. Dicek tiap 60 detik.
    const sb = setInterval(() => {
      void (async () => {
        try {
          const { runServiceBookingFollowUps } = await import("@/lib/baileys-sockets");
          await runServiceBookingFollowUps();
        } catch {
          /* follow-up booking aman */
        }
      })();
    }, 60 * 1000);
    if (typeof sb.unref === "function") sb.unref();
    console.log("[boot] follow-up booking service iKiko aktif (interval 60 detik)");

    // Watchdog koneksi (22 Agu 2026): tiap 60 detik pastikan semua device paired
    // punya socket hidup. Kalau socket hilang (disconnect yang tidak auto-reconnect),
    // startQrSession() akan memuat ulang creds dari disk & tersambung tanpa QR.
    // Ini mencegah koneksi mati diam-diam dalam penggunaan jangka panjang.
    const w = setInterval(() => {
      void (async () => {
        try {
          const { getDb } = await import("@/lib/db");
          const { startQrSession } = await import("@/lib/baileys-sockets");
          const db = getDb();
          const paired = db
            .prepare(`SELECT id FROM devices WHERE paired = 1 AND (connection_type IS NULL OR connection_type != 'instagram')`)
            .all() as { id: string }[];
          for (const d of paired) {
            try {
              await startQrSession(d.id);
            } catch {
              /* per-device */
            }
          }
        } catch {
          /* watchdog aman */
        }
      })();
    }, 60 * 1000);
    if (typeof w.unref === "function") w.unref();
    console.log("[boot] watchdog koneksi aktif (interval 60 detik)");

    // F4 (23 Agu 2026): reminder loop — follow-up pembayaran & thank-you.
    const rm = setInterval(() => {
      void (async () => {
        try {
          const { runReminderLoop } = await import("@/lib/reminder-engine");
          await runReminderLoop();
        } catch {
          /* reminder aman */
        }
      })();
    }, 5 * 60 * 1000);
    if (typeof rm.unref === "function") rm.unref();
    console.log("[boot] reminder loop aktif (interval 5 menit)");

    // 02 Sep 2026 (audit): scheduler broadcast terjadwal — kirim otomatis
    // saat scheduled_at terlewati. Interval 60 detik.
    const bs = setInterval(() => {
      void (async () => {
        try {
          const { runScheduledBroadcasts } = await import("@/lib/broadcast-engine");
          await runScheduledBroadcasts();
        } catch {
          /* scheduler broadcast aman */
        }
      })();
    }, 60 * 1000);
    if (typeof bs.unref === "function") bs.unref();
    console.log("[boot] scheduler broadcast terjadwal aktif (interval 60 detik)");

    // Rotasi log DB (29 Agu 2026, audit): wa_connection_logs >30 hari &
    // monitor_events >60 hari dihapus. Jalan 1× saat boot (delay 2 menit,
    // biar tidak berebut dengan init) lalu tiap 24 jam.
    const rotateLogs = () => {
      void (async () => {
        try {
          const { getDb } = await import("@/lib/db");
          const db = getDb();
          const cutoff30 = new Date(Date.now() - 30 * 86400e3).toISOString();
          const cutoff60 = new Date(Date.now() - 60 * 86400e3).toISOString();
          const a = db.prepare(`DELETE FROM wa_connection_logs WHERE created_at < ?`).run(cutoff30);
          const b = db.prepare(`DELETE FROM monitor_events WHERE created_at < ?`).run(cutoff60);
          if (a.changes > 0 || b.changes > 0) {
            console.log(`[boot] rotasi log: wa_connection_logs -${a.changes}, monitor_events -${b.changes}`);
          }
        } catch {
          /* rotasi aman */
        }
      })();
    };
    const rotFirst = setTimeout(rotateLogs, 2 * 60 * 1000);
    if (typeof rotFirst.unref === "function") rotFirst.unref();
    const rot = setInterval(rotateLogs, 24 * 3600 * 1000);
    if (typeof rot.unref === "function") rot.unref();
    console.log("[boot] rotasi log aktif (tiap 24 jam, pertama setelah 2 menit)");
  } catch {
    /* ignore */
  }
}
