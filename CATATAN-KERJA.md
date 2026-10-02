# CATATAN-KERJA — marketing.ikaral.id

> **File tunggal — sumber kebenaran aplikasi. Baca ini DULU sebelum menyentuh aplikasi.**
> **Terakhir diperbarui:** 2 Okt 2026 oleh Agent King 👑 (menggantikan versi Thex 1 Okt 2026 — versi lama dibackup di `/root/backup-marketing-stabil-20261002/CATATAN-KERJA.md.thex-20261001`).
> **Status aplikasi:** PRODUKSI & PRIORITAS UTAMA VPS 76 (srv1845349) — perintah Captain 2 Okt 2026.

---

## 1. Identitas aplikasi

Pusat penjualan & layanan **iKARAL** via **WhatsApp + DM Instagram** dengan AI agent:
- **Nevra** (sales, `openai/gpt-6-luna`): order, harga, katalog, nota PDF, panduan ojol, garansi video unboxing. Nomor: 6281221200789.
- **iKiko** (CS, `deepseek/deepseek-flash`): servis & sparepart. Nomor: 6281285000239, 6282159951988, 6282188866188, 6281355979791.
- Engine: Next.js 15.5.26 standalone + Baileys 7.0.0-rc14 (WA multi-device) + DM IG (Graph API: polling + webhook Meta).

## 2. Lokasi & service (VPS 76 / srv1845349)

| Service systemd | Peran | Port |
|---|---|---|
| `marketing-ikaral` | Web app + engine WA Baileys (5 nomor) | 3210 (loopback; nginx → marketing.ikaral.id) |
| `marketing-bot` | Bot Telegram monitoring (alert device WA down / AI gagal) | — |
| `marketing-ig-bridge` | Polling DM IG Palu → DB (30 dtk; cadangan & sync history) | — |
| `marketing-ig-autoreply` | Balas DM IG otomatis (mesin AI v3) | — |
| `marketing-db-cleanup.timer` | Pembersihan tabel log harian (03:00 WITA) | — |

- Folder: `/opt/marketing-ikaral` · DB: `.data/ikaral.db` (SQLite, WAL) · sesi WA: `.data/wa-sessions/` · media: `.data/message-media/`
- nginx: `/etc/nginx/sites-enabled/marketing.ikaral.id` → 127.0.0.1:3210

## 3. SUMBER KEBENARAN KONFIGURASI (jangan bingung!)

- **DATABASE = sumber utama.** Tabel `settings` (aplikasi & kredensial Meta) · `ig_autoreply_config` (mesin DM IG) · `agent_profile` (karakter iKiko IG) · `ai_agents` (Nevra & iKiko WA) · `agent_knowledge` · `agent_price_items`.
- Atur dari UI (login owner): **Pengaturan → Auto-Reply IG** + **Dapur Agent AI /agent-lab**.
- File `.env` & `.data/*.env` = **hanya fallback awal** bila DB kosong.
- Jam buka toko: 09:45–22:00 WITA (`allow_outside_hours=false` → di luar jam = draft saja). Mode DM IG: `send`.
- `ENCRYPTION_SECRET` di `.env` JANGAN diganti — semua token terenkripsi memakainya.

## 4. Alur DM Instagram PALU — state 2 Okt 2026

**Dua jalur masuk** (aman duplikat — dedupe by `messages.id`):
1. **WEBHOOK META (real-time, utama):** Meta → `POST /api/meta/webhook` (signature `X-Hub-Signature-256` diverifikasi App Secret) → tulis ke DB (customer `igc_*`, conversation `igconv_*`, message `igm_*`, format sama dengan bridge) → mesin ig-autoreply memproses ≤20 dtk.
2. **Polling bridge 30 dtk (cadangan):** `ig-bridge.mjs` → Graph API → DB.

**Balasan:** `ig-autoreply.mjs` (poll DB 20 dtk) → prompt iKiko (Dapur Agent AI + fact-guard) → model `deepseek/deepseek-flash` via **HTTP gateway OpenClaw lokal** (`POST 127.0.0.1:18789/v1/chat/completions` + header `x-openclaw-model`; token `OC_GATEWAY_TOKEN` di `ig-autoreply.env`) → kirim via `graph.instagram.com` (IG token).

**Meta terpasang (2 Okt 2026):**
- App: **"CS IKARAL"** ID `1125023232929575` (Mode Live). App Secret TERENKRIPSI di `settings.meta_app_secret_enc`.
- Page: **"Iphone service ipytech"** ID `562547890286105` ↔ IG `@ikaral_appleservicepalu` (IGSID `17841455368125832`).
- Page subscribed_apps: fields `messages` ✓ (via API). Callback URL `https://marketing.ikaral.id/api/meta/webhook` + verify token TERVERIFIKASI Meta (17:38 UTC 2 Okt — bukti log nginx facebookplatform → 200).
- Page Access Token: terenkripsi di `settings.meta_page_access_token_enc` (token user Graph Explorer ditukar ke page token; kedaluwarsa ±60 hari — cek berkala).
- ⚠️ **App Review/Advanced Access BELUM** (`pages_messaging`, `instagram_manage_messages`, `pages_manage_metadata`) — webhook DM customer umum baru aktif setelah disetujui Meta. Admin/tester app = langsung jalan.
- Messenger & komentar IG = masih **keyword auto-reply** (bukan AI). Saklar `social_auto_reply_enabled` (default 0).

## 5. Alur WhatsApp

- Baileys socket di dalam Next app (`src/lib/baileys-sockets.ts`). 5 device `connected` (cek 2 Okt 2026). Reconnect otomatis (backoff maks 30 dtk, maks 20 percobaan); `conflict 440` = sengaja TIDAK auto-reconnect (anti-ban) → intervensi manual.
- Routing intent: sales (harga/order → Nevra) vs CS (service/komplain → iKiko). Fallback berantai: provider utama → retry 1x → DeepSeek → Gemini.
- Media: foto → vision (provider agent); audio/PDF → **Gemini** `gemini-3.1-flash-lite` (inline audio/pdf); kegagalan media kini TERCATAT (`logAutoReply "media-error"/"vision-fail"` — dulu bisu).
- Kunci per-konversasi anti double-reply (`autoReplyBusy` 60 dtk) + coalesce antrian pesan beruntun.

## 6. Riwayat perubahan (terbaru → lama)

**2 Okt 2026 — STABILISASI + META (Agent King, izin Captain):**
- **B1** Voice note WA: fallback download ganda + cek buffer + log error (akar bug transkripsi sedang dipantau via log).
- **B2** Dedupe echo balasan IG di ig-bridge (±2 menit, body sama) + 16 baris duplikat lama dibersihkan.
- **B3** **Webhook Meta AKTIF**: kredensial terpasang (terenkripsi), page subscribed, callback terverifikasi Meta, route `/api/meta/webhook` ditulis ulang (DM IG → DB → AI autoreply; Messenger/komentar tetap keyword). Tes end-to-end signed payload SUKSES.
- **B4** `ai.ts`: budget gpt-5/6 diturunkan 4000→1200 (`GPT5_MIN_COMPLETION_TOKENS`); retry 1,5× budget DIHAPUS (satu panggilan per balasan).
- **B5** Model IG: CLI `openclaw infer model run` (±8,7 dtk) → HTTP gateway lokal (±2,3 dtk).
- **B6** `settings.whatsapp_number` = 6281285000239.
- Git: `8ee0876` (B3), `daec8f4` (B1–B6). Backup: `/root/backup-marketing-stabil-20261002`.

**1 Okt 2026 (Thex):** profil iKiko IG dilengkapi; env dirapikan; `wa_connection_logs` 734k baris dibersihkan + timer harian (retensi: wa_connection_logs 7h, monitor_events/ai_agent_logs/ig_autoreply 30h, audit_logs 90h); `omni_base_url` dikosongkan; file `.bak` dibersihkan. Backup: `/root/backup-marketing-fix-20261001`.

**28 Sep 2026:** deploy omnichannel + auto-reply sosial (webhook meta route v1 = keyword murni). Backup: `/root/backup-marketing-omni-20260928-165327`.

**25 Sep 2026:** model Nevra→gpt-6-luna, iKiko→deepseek-flash; fix media gambar inbox; fix build OOM (`experimental.cpus:1`).

## 7. Cara operasi penting

- **Restart WA engine:** `systemctl restart marketing-ikaral` (sesi tersimpan, reconnect ±3–7 dtk, TANPA QR ulang).
- **Health:** `curl http://127.0.0.1:3210/api/health` → 200.
- **Deploy/rebuild:** WAJIB `systemctl stop marketing-ikaral` (dan ig services) dulu → `node scripts/build-production.cjs` (script memindahkan `.data` ke /tmp saat build) → start semua. JANGAN build saat service jalan.
- **JANGAN `npm ci`** — package-lock tidak sinkron historis; pakai `npm install`.
- **Backup rutin:** `sqlite3 .data/ikaral.db ".backup /root/backup-ikaral-<tgl>.db"` + `wa-sessions/` + `message-media/` + `.env` + `ig-bridge.env` + `ig-autoreply.env`.
- **Git:** repo lokal aktif di `/opt/marketing-ikaral` (commit setiap perubahan; `git log` = jejak).
- Verifikasi webhook: cek `/var/log/nginx/access.log` baris `facebookplatform` → `/api/meta/webhook` harus 200.

## 8. Status fitur (belum aktif — butuh keputusan Kapten)

- **IG MANADO** (`@appleservicemanado_ikaral`, IGSID `17841402305660805`): BELUM. Bisnis terpisah — token Palu tidak punya akses (terbukti 400 saat dicek 2 Okt). Butuh: IG access token Manado + (opsional) FB Page/App Manado untuk webhook. Rencana arsitektur: instance bridge+autoreply KEDUA (service systemd baru) dengan env sendiri — tanpa menyentuh Palu.
- **App Review Meta (Advanced Access):** belum diajukan — wajib untuk DM customer umum.
- **Meta Messenger & komentar IG:** keyword auto-reply (tanpa AI) — upgrade ke AI butuh izin.
- **TikTok:** WIP, OFF (butuh approval region + token).
- **Omnichannel posting:** `omni_base_url` kosong (engine eksternal trypost belum ditentukan URL).
- **`knowledge_search_url`** → `http://72.60.74.188:8888` (VPS 72) — ketergantungan lintas server; kalau VPS 72 pindah wajib update.
- **orders / payments / broadcasts** = 0 (fitur transaksi & broadcast belum dipakai; engine ada di `src/lib/`).

## 9. Struktur kode kunci

- `src/lib/`: `baileys-sockets.ts` (engine WA, terbesar) · `ai.ts` (routing intent + panggil model + vision) · `db.ts` (schema SQLite) · `agent-brain.ts` (Dapur Agent AI) · `meta-api.ts` (kirim Messenger/IG) · `webhook-sign.ts` (verifikasi HMAC) · `auto-reply.ts` (keyword sosial) · `nota.ts` (PDF) · `ocr.ts` · `message-media.ts` · `runtime-paths.ts` · `monitor.ts` · `detect-risk.ts` · `rate-limit.ts`.
- Route webhook: `src/app/api/meta/webhook/route.ts`.
- Mesin DM IG (root, dijalankan langsung oleh node): `ig-bridge.mjs` · `ig-autoreply.mjs` · `fact-guard.mjs`.
- Scripts: `build-production.cjs` · `copy-standalone-assets.cjs` · `db-cleanup.sh` · `db-vacuum.sh`.

## 10. Backup acuan (rollback)

- `/root/backup-marketing-stabil-20261002` — pra stabilisasi B1–B6 (DB .backup + env + file .orig + CATATAN-KERJA.md Thex).
- `/root/backup-marketing-fix-20261002` — pasca auditfix 2 Okt (menggantikan -20261001).
- `/root/backup-marketing-fix-20261001` — pra perbaikan Thex 1 Okt (DB, env, kode mesin IG).
- `/root/backup-marketing-omni-20260928-165327` — deploy omnichannel.
- Git history di `/opt/marketing-ikaral/.git` — jejak lengkap sejak 2 Okt 2026.
