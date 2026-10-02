// ── AUTO-REPLY SOSIAL (Messenger / Instagram / TikTok) ──────────────────────
// Logika balasan otomatis berbasis keyword untuk channel sosial Meta (FB/IG).
// Modul ini MURNI (tanpa DB/Next) agar mudah diuji. Tidak memanggil AI di sini;
// cukup deteksi intent → balasan kalimat tetap. Untuk balasan AI penuh
// (persona Nevra/iKiko), panggil chatComplete() dari "./ai" lalu fallback ke
// hasil di bawah. Pesan komplain / tidak dikenali TIDAK dibalas otomatis.
// ─────────────────────────────────────────────────────────────────────────────

export type AutoReplyIntent =
  | "greeting"
  | "harga"
  | "service"
  | "lokasi"
  | "jam_buka"
  | "komplain"
  | "lain";

export interface AutoReplyResult {
  intent: AutoReplyIntent;
  /** Balasan yang akan dikirim. `null` = jangan kirim (perlu manusia). */
  reply: string | null;
  /** true = perlu eskalasi ke manusia (komplain / pesan tidak dikenal). */
  handoff: boolean;
}

function lower(text: unknown): string {
  return String(text ?? "").toLowerCase().trim();
}

export function detectIntent(text: unknown): AutoReplyIntent {
  const t = lower(text);
  if (!t) return "lain";

  // Komplain / marah / eskalasi — prioritas manusia (TIDAK dibalas bot).
  if (
    /(komplain|kecewa|penipu|scam|refund|garansi\s+(tidak|tak|gak|ndak)|tipu|marah|polisi|curang|cacat)/i.test(
      t
    )
  ) {
    return "komplain";
  }

  if (
    /(assalamualaikum|halo|hallo|helo|hai|hi\b|selamat\s+(pagi|siang|sore|malam)|permisi|pagi\b|siang\b|sore\b|malam\b)/i.test(
      t
    )
  ) {
    return "greeting";
  }

  if (/(jam\s*buka|jam\s*operasional|buka\s*jam|jam\s*berapa|tutup\s*jam|hari\s*libur|operasional)/i.test(t)) {
    return "jam_buka";
  }

  if (/(harga|berapa|biaya|tarif|price|estimasi\s+biaya|ongkos)/i.test(t)) {
    return "harga";
  }

  if (
    /(service|servis|perbaiki|perbaikan|rusak|mati total|matot|layar|baterai|batre|battery|lcd|touchscreen|pecah|bergaris|ganti\s|pasang|kena air|kecemplung|tracking|nota service|kapan selesai|klaim|garansi)/i.test(
      t
    )
  ) {
    return "service";
  }

  if (/(lokasi|alamat|dimana|di\s*mana|toko|maps|google\s*map|store)/i.test(t)) {
    return "lokasi";
  }

  return "lain";
}

export function generateAutoReply(text: unknown): AutoReplyResult {
  const intent = detectIntent(text);

  switch (intent) {
    case "komplain":
      // Eskalasi wajib ke manusia; tidak ada balasan otomatis.
      return { intent, reply: null, handoff: true };

    case "greeting":
      return {
        intent,
        reply:
          "Halo! 👋 Terima kasih sudah menghubungi iKARAL. Ada yang bisa kami bantu (servis, harga, atau lokasi toko)?",
        handoff: false,
      };

    case "harga":
      return {
        intent,
        reply:
          "Untuk info harga, mohon sebutkan produk atau jenis servisnya ya kak. Tim kami akan bantu estimasinya. 😊",
        handoff: false,
      };

    case "service":
      return {
        intent,
        reply:
          "Bisa kak! Untuk servis, mohon jelaskan kerusakan dan tipe perangkatnya. Teknisi kami akan cek dulu sebelum estimasi biaya. 🔧",
        handoff: false,
      };

    case "lokasi":
      return {
        intent,
        reply:
          "Lokasi toko kami bisa dicari di Google Maps dengan kata kunci \"iKARAL\". Mau kami kirimkan link alamatnya? 📍",
        handoff: false,
      };

    case "jam_buka":
      return {
        intent,
        reply:
          "Jam operasional kami setiap hari. Untuk jam pastinya, mohon konfirmasi ke tim CS kami ya. 🙏",
        handoff: false,
      };

    default:
      // Pesan tidak dikenali → serahkan ke manusia (aman, tidak salah jawab).
      return { intent, reply: null, handoff: true };
  }
}
