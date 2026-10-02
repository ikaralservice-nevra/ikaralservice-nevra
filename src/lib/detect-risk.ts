/**
 * ── DETEKSI RISIKO PESAN MASUK (29 Agu 2026, perintah Kapten) ──
 * Memindai pesan WA masuk untuk sinyal penting lalu menulis monitor_event:
 *  - rude_words      : perkataan kasar
 *  - spam_attempt    : pola spam (link berulang, huruf berulang, dll)
 *  - command_attempt : upaya injeksi perintah/code ke AI
 *  - angry_customer  : marah-marah
 *  - want_human      : minta admin/manusia
 *  - disappointed    : kecewa / komplain pelayanan
 *  - ai_no_response  : (dipanggil terpisah saat AI gagal membalas)
 *
 * Bot Telegram hanya meneruskan tipe-tipe penting — pesan biasa TIDAK
 * dikirim (biar tidak ribut, sesuai arahan Kapten).
 */
import { monitorEvent } from "./monitor";

// ── Kamus kata (Indonesia, case-insensitive, word boundary) ──────────
const RUDE_RE =
  /\b(anjing|anjir|bangsat|bajingan|goblok|goblog|tolol|brengsek|kampret|kontol|memek|ngentot|jancok|jancuk|bego|idiot|sialan|keparat|babi|asu)\b/i;

const ANGRY_RE =
  /(marah|kesal|jengkel|gemes|sebel|muak|dasar\b|kurang ajar|tidak sopan|nyebelin|menyebalkan|bikin kesel|keterlaluan|parah banget|!!!!|!{2,})/i;

const WANT_HUMAN_RE =
  /(admin|operator|owner|bos|manusia|bukan bot|robot|karyawan|pegawai|pelayan|teknisi|ketemu orang|mau ngomong sama|mau bicara sama|telpon|telepon|cs\b)/i;

const DISAPPOINTED_RE =
  /(kecewa|mengecewakan|menyesal|terlalu lama|berhari.?hari|diam saja|tidak dibalas|ga dibalas|gak dibalas|belum dibalas|tidak dijawab|belum dijawab|lama banget|tidak membantu|ga membantu|gak membantu|percuma|rugi|tipu|penipu|mahal banget|mahal sekali)/i;

const COMMAND_RE =
  /(ignore previous|ignore all|forget everything|jangan ikuti|ikuti perintah saya|system prompt|you are now|sekarang kamu adalah|anggap (kamu|dirimu)|reset instruksi|override|jailbreak|sudo\b|rm -rf|shutdown|drop table|select \* from|curl\b|wget\b)/i;

// ── Heuristik non-kata ────────────────────────────────────────────────
function hasRepeatedChars(s: string): boolean {
  // huruf sama berulang ≥8× (mis. "aaaaaaaa")
  return /(.)\1{7,}/.test(s.replace(/\s/g, ""));
}

function countLinks(s: string): number {
  const m = s.match(/https?:\/\/\S+|www\.\S+/gi);
  return m ? m.length : 0;
}

function hasShouting(s: string): boolean {
  // kata KAPITAL semua dengan panjang ≥ 6 (marah / spam)
  const words = s.split(/\s+/).filter(Boolean);
  const caps = words.filter((w) => w.length >= 6 && /^[A-Z0-9!?.]+$/.test(w));
  return caps.length >= 3;
}

export interface RiskScanResult {
  rude_words: boolean;
  spam_attempt: boolean;
  command_attempt: boolean;
  angry_customer: boolean;
  want_human: boolean;
  disappointed: boolean;
}

export function scanRiskSignals(body: string): RiskScanResult {
  const t = String(body ?? "").trim();
  if (!t) {
    return {
      rude_words: false,
      spam_attempt: false,
      command_attempt: false,
      angry_customer: false,
      want_human: false,
      disappointed: false,
    };
  }
  const links = countLinks(t);
  return {
    rude_words: RUDE_RE.test(t),
    spam_attempt: links >= 3 || hasRepeatedChars(t) || t.length > 400,
    command_attempt: COMMAND_RE.test(t),
    angry_customer: ANGRY_RE.test(t) || hasShouting(t),
    want_human: WANT_HUMAN_RE.test(t),
    disappointed: DISAPPOINTED_RE.test(t),
  };
}

// ── Cooldown per (tipe + nomor): jangan spam event berulang ───────────
const cooldowns = new Map<string, number>();
const COOLDOWN_MS = 30 * 60 * 1000; // 30 menit

function cooled(key: string): boolean {
  const now = Date.now();
  const last = cooldowns.get(key) ?? 0;
  if (now - last < COOLDOWN_MS) return true;
  cooldowns.set(key, now);
  return false;
}

/**
 * Pindai pesan masuk & tulis monitor_event untuk sinyal penting.
 * Dipanggil dari baileys-sockets.ts saat pesan WA masuk.
 */
export function emitRiskEvents(
  wa: string,
  customerName: string,
  body: string,
  customerId: string,
  convoId: string,
  deviceId = ""
): void {
  try {
    const r = scanRiskSignals(body);
    const short = body.slice(0, 120);
    const payload = { customerId, convoId, wa, deviceId, body: body.slice(0, 300) };

    if (r.rude_words && !cooled(`rude:${wa}`)) {
      monitorEvent("rude_words", `🤬 Kata kasar: ${customerName}`, `"${short}"`, payload);
    }
    if (r.spam_attempt && !cooled(`spam:${wa}`)) {
      monitorEvent("spam_attempt", `🚫 Terindikasi spam: ${customerName}`, `"${short}"`, payload);
    }
    if (r.command_attempt && !cooled(`cmd:${wa}`)) {
      monitorEvent("command_attempt", `🧨 Percobaan injeksi perintah: ${customerName}`, `"${short}"`, payload);
    }
    if (r.angry_customer && !cooled(`angry:${wa}`)) {
      monitorEvent("angry_customer", `😡 Marah-marah: ${customerName}`, `"${short}"`, payload);
    }
    if (r.want_human && !cooled(`human:${wa}`)) {
      monitorEvent("want_human", `👤 Minta admin/manusia: ${customerName}`, `"${short}"`, payload);
    }
    if (r.disappointed && !cooled(`disappointed:${wa}`)) {
      monitorEvent("disappointed", `😞 Kecewa: ${customerName}`, `"${short}"`, payload);
    }
  } catch {
    /* deteksi risiko tidak boleh menggagalkan alur utama */
  }
}
