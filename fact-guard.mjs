/**
 * PENJAGA FAKTA TOKO — balas-otomatis DM IG iKaral (29 Sep 2026)
 * ---------------------------------------------------------------------------
 * Insiden: AI menjawab "Tutup kak untuk cabang Tadulako, yang buka cuma di
 * Jl. H. Hayun (samping Upnormal) ya." — padahal kedua tempat itu TIDAK ada di
 * fakta toko. Tujuan modul ini: menolak draft yang menyebut cabang/lokasi di
 * luar daftar resmi, supaya tidak pernah ikut terkirim (mode kirim otomatis).
 *
 * Modular supaya bisa diuji langsung tanpa menjalankan service.
 */

// 30 Sep 2026 (perintah Kapten): outlet IG disamakan dengan fakta toko milik
// agent WhatsApp iKiko/Nevra (Palu H. Hayun, Palu Tadulako, Manado, Tondano).
// Lokasi lama (Taman Gor / Jl. Labu-Pasar Inpres / Untad 1 Tondo) DIHAPUS.
export const ALLOWED_PLACES = [
  "hayun",
  "besusu",
  "upnormal",
  "cafe",
  "tadulako",
  "sentral",
  "sam",
  "ratulangi",
  "manado",
  "tondano",
  "kembuan",
  "luaan",
  "minahasa",
  "timur",
  "barat",
  "utara",
  "selatan",
  "tengah",
  "kab",
  "sulawesi",
  "palu",
  "ikaral",
  "instagram",
  "apple",
  "iphone",
  "ipad",
  "macbook",
  "whatsapp",
  "google maps",
];

export const BRANCH_TRIGGER = /\b(cabang|outlet|toko|buka|tutup|pindah|alamat|lokasi|dimana|di mana)\b/i;

const PLACE_CAP =
  /\b(?:di|ke|dari|cabang|outlet|toko)\s+((?:Jl\.?\s*)?(?:[A-Z][\w'.’\-/]+|H\.)(?:\s+(?:[A-Z][\w'.’\-/]+|H\.))*)/g;

/** @returns {string|null} alasan penolakan, atau null kalau aman */
export function factGuard(text) {
  const t = String(text || "");
  if (!BRANCH_TRIGGER.test(t)) return null;
  const found = [];
  let m;
  PLACE_CAP.lastIndex = 0;
  while ((m = PLACE_CAP.exec(t))) {
    const p = String(m[1] || "").trim().toLowerCase();
    if (p.length >= 3) found.push(p);
  }
  // 29 Sep 2026: diperketat PER-KATA. Sebelumnya `p.includes(a)` meloloskan
  // nama gabungan seperti "untad/tadulako" (karena substring "untad").
  // Sekarang: setiap kata nama tempat harus terdaftar di daftar resmi.
  const UMUM = new Set(["jl", "j", "jalan", "h", "no", "blok", "kav", "rt", "rw", "samping", "depan", "belakang", "dekat", "seberang", "gang", "gg", "kota", "kec", "kel"]);
  for (const p of found) {
    const words = p.split(/[^a-z]+/).filter((w) => w.length >= 3 && !UMUM.has(w));
    for (const w of words) {
      if (ALLOWED_PLACES.some((a) => a.includes(w) || w.includes(a))) continue;
      return `fakta toko tidak terverifikasi (menyebut "${w}")`;
    }
  }
  return null;
}
