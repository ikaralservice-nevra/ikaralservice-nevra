# CATATAN KERJA — marketing.ikaral.id

> **File tunggal pengganti catatan lama** (FEATURES.md, README-VPS.md, DEPLOY-CHECKLIST.txt sudah dihapus).
> **Terakhir diperbarui:** 1 Okt 2026 oleh Thex ⚡ (setelah perbaikan menyeluruh, perintah Kapten).
> Baca ini DULU sebelum menyentuh aplikasi.

---

## 1. Apa aplikasi ini

Pusat penjualan & layanan iKARAL via **WhatsApp + DM Instagram** dengan AI agent:
- **Nevra** (sales, openai/gpt-6-luna): order, harga, katalog, nota PDF, panduan ojol, garansi video unboxing.
- **iKiko** (CS, deepseek/deepseek-flash): pertanyaan servis & sparepart.
- Engine: Next.js 15.5.26 standalone + Baileys 7.0.0-rc14 (WA multi-device) + bridge DM IG (Graph API).

## 2. Lokasi & service (VPS 76 / srv1845349)

| Service systemd | Peran | Port |
|---|---|---|
| `marketing-ikaral` | Web app + engine WA | 3210 (loopback, nginx → marketing.ikaral.id) |
| `marketing-bot` | Bot Telegram monitoring (alert device WA down) | — |
| `marketing-ig-bridge` | Polling DM IG → DB (30 dtk) | — |
| `marketing-ig-autoreply` | Balas DM IG otomatis (mesin v3) | — |
| `marketing-db-cleanup.timer` | Pembersihan tabel log harian (03:00 WITA) | — |

- Folder: `/opt/marketing-ikaral` · DB: `.data/ikaral.db` (SQLite, WAL) · sesi WA: `.data/wa-sessions/`
- nginx: `/etc/nginx/sites-enabled/marketing.ikaral.id` → 127.0.0.1:3210

## 3. SUMBER KEBENARAN KONFIGURASI (jangan bingung!)

- **DATABASE = sumber utama.** Tabel `settings` (aplikasi) · `ig_autoreply_config` (mesin DM IG: enabled/mode/store_facts/price_list) · `agent_profile` (karakter & aturan agent iKiko IG) · `ai_agents` (Nevra & iKiko WA).
- Atur dari UI (login owner): **Pengaturan → Auto-Reply IG** (mode kirim, jam, daftar harga) dan **Dapur Agent AI /agent-lab** (karakter, aturan, pengetahuan, sumber harga).
- File `.data/ig-autoreply.env` & `.env` = **hanya fallback awal** bila DB kosong. Env mode sengaja `draft` (aman).
- Jam buka: 09:45–22:00 WITA (allow_outside_hours=false → di luar jam = draft saja).
- DM IG aktif: mode `send` (kirim nyata) + penjaga fakta `fact-guard.mjs` + handoff + batas jam/window.

## 4. Cara operasi penting

- **Restart WA engine:** `systemctl restart marketing-ikaral` (jeda, WA reconnect sendiri).
- **Health:** `curl http://127.0.0.1:3210/api/health` → 200.
- **Deploy/rebuild:** WAJIB `systemctl stop marketing-ikaral` dulu, baru `node scripts/build-production.cjs` (script memindahkan `.data` ke /tmp saat build — jangan build saat service jalan!). Setelah sukses `systemctl start marketing-ikaral`.
- **ENCRYPTION_SECRET** di `.env` JANGAN diganti — token provider terenkripsi memakainya.
- **Backup rutin:** SQLite → `sqlite3 .data/ikaral.db ".backup /root/backup-ikaral-<tanggal>.db"` + `wa-sessions/` + `message-media/`.
- **JANGAN `npm ci`** saat rebuild (package-lock tidak sinkron historis) — pakai `npm install`.
- **Token DM IG:** `IG_ACCESS_TOKEN` di `.env` — dicek 1 Okt 2026 masih VALID (@ikaral_appleservicepalu).

## 5. Perbaikan 1 Okt 2026 (Thex)

1. **Profil agent iKiko IG dilengkapi** (tabel agent_profile): rules bernilai, bans, handoff_policy, fallback baru yang mengarahkan ke outlet — sebelumnya semua jawaban teknis jatuh ke kalimat lemah "akan kami cek dulu".
2. **Env file dirapikan** — komentar "klon uji" dihapus, ditegaskan DB = sumber utama.
3. **wa_connection_logs dibersihkan** 734.256 baris (>7 hari) + timer harian `marketing-db-cleanup` (retensi: wa_connection_logs 7h, monitor_events/ai_agent_logs/ig_autoreply 30h, audit_logs 90h).
4. **omni_base_url dikosongkan** — berisi `store@ikaral.id` (email, salah). Omnichannel posting BELUM dikonfigurasi (lihat §6).
5. File `.bak` sampah di `src/lib/` dihapus (backup di `/root/backup-marketing-fix-20261001/`).

## 6. Status fitur (yang belum aktif — butuh keputusan Kapten)

- **Meta (FB Messenger + komentar IG):** kredensial kosong → `social_auto_reply_enabled=0`. Butuh: App Secret, Page Access Token, Page ID, IG Business Account ID, Verify Token. Webhook: `/api/meta/webhook`.
- **TikTok:** WIP, tetap OFF (butuh approval region + token).
- **Omnichannel posting:** `omni_base_url` kosong (engine eksternal trypost belum ditentukan URL-nya). Isi URL + token lewat Settings.
- **knowledge_search_url** menunjuk `http://72.60.74.188:8888` (VPS 72) — disengaja, ketergantungan lintas server; kalau pindah VPS 72 wajib update ini.
- **orders / payments / broadcasts** = 0 (fitur transaksi & broadcast belum dipakai; engine ada di `src/lib/`).

## 7. Struktur kode kunci (`src/lib/`)

`baileys-sockets.ts` (engine WA, terbesar) · `ai.ts` (routing intent + panggil model) · `db.ts` (schema SQLite) · `agent-brain.ts` (Dapur Agent AI) · `auto-reply.ts` · `broadcast-engine.ts` · `reminder-engine.ts` · `nota.ts` (PDF) · `ocr.ts` · `meta-api.ts` · `tiktok-api.ts` · `payment.ts` · `detect-risk.ts` · `rate-limit.ts` · `web-search.ts`.
Mesin DM IG (di root): `ig-bridge.mjs` · `ig-autoreply.mjs` · `fact-guard.mjs`.

## 8. Backup acuan

- Backup lengkap sebelum perbaikan 1 Okt 2026: `/root/backup-marketing-fix-20261001/` (DB, env, kode mesin IG, db.ts, file .bak lama).
