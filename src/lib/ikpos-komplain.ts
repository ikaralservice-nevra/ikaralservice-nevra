import { getDb } from "./db";
import { decryptSecret } from "./crypto";

/**
 * ── AGENT IKPOS — LAYANAN KOMPLAIN (28 Okt 2026, perintah Kapten) ──
 * Line khusus komplain (WA 6285211777718). Data transaksi service diambil dari
 * aplikasi POS Kapten (pos.ikaral.id — VPS 72, DB pos_orange_v2_db) lewat API
 * key system (scope: complaint.service.read + complaint.kontak.read):
 *   GET /api/v1/internal/komplain/service?nota=...&hp=...
 *   GET /api/v1/internal/komplain/kontak?hp=...
 * Header: x-api-key: <ikpos_...>
 * Hasil API TIDAK memuat rupiah — aman disuntik ke konteks agent.
 *
 * Key disimpan terenkripsi di agent_profile ('ikpos_api_key_enc'); fallback
 * env IKPOS_API_KEY. JANGAN hardcode key di source.
 */

export const IKPOS_AGENT_ID = "aia_ikpos";
export const IKPOS_WA_NUMBER = "6285211777718";
const IKPOS_BASE = "https://pos.ikaral.id";

/** Device/line ikpos (pengirim TIKET KOMPLAIN ke owner — perintah Kapten 28 Okt).
 *  Line lain DILARANG kirim pesan otomatis ke nomor pribadi owner. */
export function findIkposDevice(
  db: ReturnType<typeof getDb>
): { id?: string; number?: string; store?: string } | undefined {
  try {
    return db
      .prepare(`SELECT id, number, store FROM devices WHERE number = ? LIMIT 1`)
      .get(IKPOS_WA_NUMBER) as { id?: string; number?: string; store?: string } | undefined;
  } catch {
    return undefined;
  }
}

function getIkposApiKey(): string {
  try {
    const db = getDb();
    const row = db
      .prepare(`SELECT value FROM agent_profile WHERE key = ?`)
      .get("ikpos_api_key_enc") as { value?: string } | undefined;
    const dec = decryptSecret(String(row?.value ?? ""));
    if (dec) return dec;
  } catch {
    /* lanjut ke env */
  }
  return String(process.env.IKPOS_API_KEY ?? "").trim();
}

/** Nomor HP Indonesia dari teks bebas: 08xx / +628xx / 628xx. */
export function extractPhone(text: string): string {
  const t = String(text ?? "");
  const m = t.match(/(?:\+?62|0)8[1-9][0-9]{6,11}/);
  if (!m) return "";
  let p = m[0].replace(/\D/g, "");
  if (p.startsWith("62")) p = "0" + p.slice(2);
  return p;
}

/** Nomor nota service dari teks bebas (SVC-YYYYMMDD-XXXX / "no. nota ..."). */
export function extractNota(text: string): string {
  const t = String(text ?? "");
  const m = t.match(/\bSVC[- ]?[0-9]{4,}[- ]?[0-9]+\b/i);
  if (m) return m[0].replace(/\s+/g, "").toUpperCase();
  const m2 = t.match(/(?:nomor|no\.?|kode)\s*(?:nota|service|servis)?\s*[:=\s-]+\s*([A-Za-z0-9-]{5,})/i);
  if (m2) return m2[1].toUpperCase();
  return "";
}

function fmtDate(iso: unknown): string {
  const s = String(iso ?? "");
  return s ? s.slice(0, 10) : "-";
}

interface KomplainHasil {
  nomorNota?: string;
  tanggalMasuk?: string;
  customer?: { idCustomer?: string; nama?: string; nomorHp?: string };
  perangkat?: {
    tipe?: string;
    serialNumber?: string | null;
    kondisiMasuk?: string;
    keluhan?: string;
  };
  status?: string;
  statusAmbil?: string;
  tanggalEstimasiSelesai?: string;
  tanggalSelesai?: string | null;
  tanggalAmbil?: string | null;
  catatanTeknisi?: string | null;
  garansi?: string | null;
  teknisi?: string;
  cabang?: string;
  sparepartDanJasa?: { nama?: string; qty?: number }[];
  klaimGaransi?: unknown[];
  nomorHpCocok?: boolean;
}

async function callKomplainApi(
  nota: string,
  hp: string
): Promise<{ success?: boolean; data?: {
  mode?: string;
  ditemukan?: boolean;
  terverifikasi?: boolean;
  alasan?: string;
  jumlah?: number;
  hasil?: KomplainHasil[];
  kontak?: { idCustomer?: string; nama?: string; nomorHp?: string; jumlahService?: number };
  sumber?: string;
} } | null> {
  const key = getIkposApiKey();
  if (!key || (!nota && !hp)) return null;
  const base = nota
    ? `${IKPOS_BASE}/api/v1/internal/komplain/service?${nota ? `nota=${encodeURIComponent(nota)}&` : ""}${hp ? `hp=${encodeURIComponent(hp)}` : ""}`
    : `${IKPOS_BASE}/api/v1/internal/komplain/kontak?hp=${encodeURIComponent(hp)}`;
  const res = await fetch(base, {
    headers: { "x-api-key": key },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  return (await res.json()) as {
    success?: boolean;
    data?: {
      mode?: string;
      ditemukan?: boolean;
      terverifikasi?: boolean;
      alasan?: string;
      jumlah?: number;
      hasil?: KomplainHasil[];
      kontak?: { idCustomer?: string; nama?: string; nomorHp?: string; jumlahService?: number };
      sumber?: string;
    };
  };
}

/** Label cabang untuk tiket/laporan (perintah Kapten: Manado/Palu WAJIB jelas). */
export function branchLabelFromCabang(cabang: string): string {
  const c = String(cabang ?? "").toLowerCase();
  if (!c) return "";
  if (/manado|tondano|minahasa|sulut/.test(c)) return "MANADO/TONDANO";
  if (/palu|sulteng/.test(c)) return "PALU";
  return String(cabang).toUpperCase();
}

/** Ringkasan terstruktur untuk TIKET KOMPLAIN: cabang + status garansi (dari data POS). */
export async function fetchKomplainInfo(
  body: string,
  phoneFromJid = ""
): Promise<{ found: boolean; nama: string; nomorNota: string; cabang: string; garansi: string }> {
  const empty = { found: false, nama: "", nomorNota: "", cabang: "", garansi: "" };
  try {
    const nota = extractNota(body);
    const hp = extractPhone(body + " " + phoneFromJid);
    if (!nota && !hp) return empty;
    const json = await callKomplainApi(nota, hp);
    const d = json?.data;
    if (!json?.success || !d) return empty;
    const h = d.hasil?.[0];
    const k = d.kontak;
    return {
      found: Boolean(d.ditemukan && (h || k)),
      nama: String(h?.customer?.nama ?? k?.nama ?? ""),
      nomorNota: String(h?.nomorNota ?? ""),
      cabang: branchLabelFromCabang(String(h?.cabang ?? "")),
      garansi: h
        ? `${h.garansi ? "tertera: " + h.garansi : "tidak tertera di data"} · klaim: ${Array.isArray(h.klaimGaransi) && h.klaimGaransi.length ? "pernah" : "belum ada"}`
        : "",
    };
  } catch {
    return empty;
  }
}

/**
 * Konteks data transaksi POS untuk agent ikpos ("" bila pesan tidak memuat
 * nota/nomor HP — hemat rate limit API).
 */
export async function fetchKomplainContext(body: string): Promise<string> {
  const nota = extractNota(body);
  const hp = extractPhone(body);
  if (!nota && !hp) return "";
  const key = getIkposApiKey();
  if (!key) return "";

  try {
    const json = await callKomplainApi(nota, hp);
    const d = json?.data;
    if (!json?.success || !d) return "";

    // Lookup kontak saja (tanpa nota) — info pelanggan + riwayat jumlah service.
    if (!nota && d.mode === "nomor_hp" && !d.hasil?.length) {
      const k = d.kontak;
      if (!d.ditemukan || !k) {
        return (
          `DATA TRANSAKSI POS: nomor WA ${hp} tidak ditemukan di data transaksi toko (semua cabang). ` +
          `Jangan mengarang data — minta pelanggan cek kembali nomor WA yang dipakai saat transaksi, atau foto nota-nya.`
        );
      }
      return (
        `KONTAK POS (data resmi toko — sampaikan natural, JANGAN sebut sistem/API/database):\n` +
        `- Nama: ${k.nama ?? "-"} (${k.idCustomer ?? "-"})\n` +
        `- No. HP: ${k.nomorHp ?? hp}\n` +
        `- Riwayat service: ${k.jumlahService ?? 0}x\n` +
        `Jika ingin detail transaksinya, tanyakan nomor nota service-nya (foto nota juga boleh).`
      );
    }

    if (!d.ditemukan || !d.hasil?.length) {
      return (
        `DATA TRANSAKSI POS: ${nota ? `nota "${nota}"` : `nomor WA ${hp}`} TIDAK ditemukan ` +
        `(semua cabang: Palu & Tondano). Alasan: ${d.alasan ?? "tidak ada data"}. ` +
        `Jangan mengarang data transaksi. Minta pelanggan kirim foto struk/nota service ` +
        `atau nomor WA yang dipakai saat transaksi.`
      );
    }

    const lines = d.hasil.slice(0, 3).map((h) => {
      const parts = (h.sparepartDanJasa ?? [])
        .map((s) => `${s.nama ?? "-"}${s.qty ? ` x${s.qty}` : ""}`)
        .join(" · ");
      const klaim = Array.isArray(h.klaimGaransi) && h.klaimGaransi.length ? "pernah klaim garansi" : "belum ada klaim garansi";
      return (
        `- Nota: ${h.nomorNota ?? "-"} (masuk ${fmtDate(h.tanggalMasuk)})\n` +
        `  Customer: ${h.customer?.nama ?? "-"} (${h.customer?.nomorHp ?? "-"})\n` +
        `  Perangkat: ${h.perangkat?.tipe ?? "-"}${h.perangkat?.kondisiMasuk ? ` — kondisi masuk: ${h.perangkat.kondisiMasuk}` : ""}${h.perangkat?.keluhan ? ` · keluhan awal: ${h.perangkat.keluhan}` : ""}\n` +
        `  Status: ${h.status ?? "-"} · pengambilan: ${h.statusAmbil ?? "-"} · teknisi: ${h.teknisi ?? "-"} · cabang: ${h.cabang ?? "-"}\n` +
        `  Tanggal selesai: ${fmtDate(h.tanggalSelesai)} · diambil: ${fmtDate(h.tanggalAmbil)}\n` +
        `  Garansi: ${h.garansi ?? "sesuai ketentuan nota"} · ${klaim}\n` +
        (parts ? `  Sparepart/jasa: ${parts}\n` : "") +
        (h.catatanTeknisi ? `  Catatan teknisi: ${h.catatanTeknisi}\n` : "") +
        (h.nomorHpCocok === false ? `  ⚠️ Nomor HP pelanggan TIDAK cocok dengan nota — tanyakan dulu sebelum lanjut.\n` : "")
      );
    });
    return (
      `DATA TRANSAKSI POS (data resmi toko — sampaikan natural, JANGAN sebut sistem/API/database, JANGAN sebut nominal rupiah):\n` +
      lines.join("\n") +
      `${d.terverifikasi ? "Data sudah terverifikasi dengan data transaksi toko." : "Data BELUM terverifikasi penuh — cocokkan dulu identitas pelanggan."}`
    );
  } catch {
    return "";
  }
}

/** Ringkasan komplain terdahulu — bahan BELAJAR agent (tanpa identitas pelanggan). */
export function complaintKnowledgeSummary(db: ReturnType<typeof getDb>): string {
  try {
    const rows = db
      .prepare(
        `SELECT kind, complaint, status, created_at FROM service_complaints
         ORDER BY created_at DESC LIMIT 8`
      )
      .all() as { kind?: string; complaint?: string; status?: string; created_at?: string }[];
    if (!rows.length) return "";
    return (
      `JENIS KOMPLAIN YANG PERNAH MASUK (belajar dari kasus sebelumnya — JANGAN sebut identitas pelanggan lain):\n` +
      rows
        .map(
          (r) =>
            `- ${String(r.created_at ?? "").slice(0, 10)} · ${r.kind || "umum"} · ${String(r.complaint ?? "").slice(0, 90)} · status: ${r.status || "baru"}`
        )
        .join("\n")
    );
  } catch {
    return "";
  }
}

function nextComplaintCode(db: ReturnType<typeof getDb>): string {
  const now = new Date();
  const prefix = `CMP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  const row = db
    .prepare(`SELECT code FROM service_complaints WHERE code LIKE ? ORDER BY code DESC LIMIT 1`)
    .get(`${prefix}-%`) as { code?: string } | undefined;
  let seq = 1;
  const m = String(row?.code ?? "").match(/-(\d+)$/);
  if (m) seq = Number(m[1]) + 1;
  return `${prefix}-${String(seq).padStart(4, "0")}`;
}

/** Catat komplain ke laman/DB (service_complaints) — data tetap ada walau device putus. */
export function recordComplaint(
  db: ReturnType<typeof getDb>,
  data: {
    customerId?: string;
    customerName?: string;
    phone?: string;
    agentId?: string;
    agentName?: string;
    kind?: string;
    itemName?: string;
    complaint?: string;
    warrantyStatus?: string;
  }
): void {
  try {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO service_complaints
       (id, code, customer_id, customer_name, phone, agent_id, agent_name, kind, item_name,
        complaint, warranty_status, status, resolution, booking_id, order_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'baru', '', NULL, NULL, ?, ?)`
    ).run(
      `cmp_${Math.random().toString(36).slice(2, 10)}`,
      nextComplaintCode(db),
      String(data.customerId ?? ""),
      String(data.customerName ?? ""),
      String(data.phone ?? ""),
      String(data.agentId ?? IKPOS_AGENT_ID),
      String(data.agentName ?? "ikpos"),
      String(data.kind ?? "umum"),
      String(data.itemName ?? ""),
      String(data.complaint ?? "").slice(0, 500),
      String(data.warrantyStatus ?? ""),
      now,
      now
    );
  } catch {
    /* pencatatan tidak boleh menggagalkan alur utama */
  }
}
