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

**29 Nov 2026 — HARGA AGENT (Thex, perintah Kapten):**
- **iKiko**: rumus harga resmi engine service.ikaral.id dipasang di prompt (margin part + jasa dasar + kesulitan + premi risiko + pembulatan; dilarang markup persen total). Daftar harga resmi service.ikaral.id tetap sumber pertama. CS Playbook natural/profesional ditambahkan.
- **Nevra**: harga & stok WAJIB dari POS (API master `/api/master/barang?all=true` + X-Api-Key; semua cabang, tanpa rate-limit publik 20/menit). Foto dari ICIS per SKU. Stok ≥1 = READY; setiap harga wajib baris GAMBAR. Sales Playbook ditambahkan.
- **Bug fix**: angka model 1 digit (Redmi 9/Note 8) sebelumnya dibuang filter kata → pencarian melebar. Kini dipertahankan. Filter jenis barang + skor stok/foto mencegah "baterai" dijawab anti gores.
- **Order**: item live memakai kode barang POS sebagai SKU agar jembatan order → POS bisa memetakan barang.
- Diagnostik: header `x-debug-context: 1` pada `POST /api/ai-agents/:id/test` (auth) mengembalikan konteks harga.
- Backup: `/root/backups/marketing-agent-fix-20261129/` + `/root/backups/marketing-next-bak-20261129/`.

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

## 4 Okt 2026 — Nevra: sumber harga → gudang ICIS (produk.ikaral.id)
- **Perintah Kapten:** agent Nevra (sales WA) ambil HARGA JUAL dari sistem gudang produk.ikaral.id; katalog (ada foto) → harga jual + foto; kalau tidak ada foto → harga jual dari Master Data Barang; TIDAK termasuk harga service iPhone/Apple devices (tetap di sistem service); aksesoris boleh pakai harga jual.
- **Implementasi:**
  - `src/lib/produk-pricelist.ts` (BARU): `buildProdukPriceContext(body)` → cari `/api/v1/public/search` (katalog+foto) → fallback `/api/v1/public/master-data` (tanpa foto). Filter `isDeviceUnit` (blokir unit perangkat utuh & item jasa; sparepart/aksesoris lolos). Cache 10 menit; timeout 20 dtk; link TIDAK pernah ke customer.
  - `src/lib/baileys-sockets.ts`: blok konteks saat `agent.price_source === "produk"` + direktif `GAMBAR:` kini juga kirim foto dari gudang ICIS (fetch → base64 → WA) bila produk tidak ada di katalog internal.
  - `src/lib/db.ts`: kolom settings baru `produk_api_url` (default https://produk.ikaral.id) & `produk_api_token_enc` (AES-256-GCM, kunci ENCRYPTION_SECRET).
- **Konfigurasi:** settings.produk_api_token_enc = token ICIS baru "WA Agent Nevra (marketing)" (scope GENERAL, quota 1000/hari, prefix ik_e01209…); `ai_agents` Nevra (aia_mkn22deb) `price_source='produk'`.
- **Catatan batas (dilaporkan ke Kapten):** ORDER: (buat pesanan) tetap memakai katalog internal marketing — produk yang hanya ada di gudang ICIS akan gagal order dengan pesan sopan "tidak ditemukan di katalog". Perlu fase 2 bila order dari ICIS diinginkan.
- Backup: `/root/backup-marketing-produk-20261004/` (DB + source + unit). Rollback: restore DB + `git`? tidak ada git — restore source dari tar + rebuild.

## 5 Okt 2026 — DM Instagram dipindah ke AGENT MANDIRI (perintah Kapten, Agent King)
- **Temuan audit:** balasan DM IG selama ini dikerjakan **AGENT DEFAULT GATEWAY = `main` (Agent King)** lewat `ig-autoreply.mjs` → POST `127.0.0.1:18789/v1/chat/completions` dengan `model:"openclaw"`. Karena `openclaw` = default, tiap DM jadi sesi `agent:main:openai:*` (menumpuk di dashboard Kapten). AGENT OpenClaw `ikiko` TIDAK dipakai jalur IG. Sisi WA beda mesin: tabel `ai_agents` (Nevra/iKiko) memanggil API provider LANGSUNG (bukan gateway).
- **Keputusan (agent aplikasi vs agent OpenClaw):** dipilih **AGENT OPENCLAW MANDIRI `ikaral-cs`**. Alasan: (1) terpisah total dari sesi Kapten; (2) `ikaral-cs` = agent CS dengan **tool DIKUNCI** (28 tool deny: exec/file/gateway/message/dll) → **batas keras anti prompt-injection dari DM**; agent `ikiko` belum ter-kunci dan tool-policy-nya = *protected config path* (tidak diubah via API/safeguard). (3) engine app (poll DB, fact-guard, kuota, jam buka, dedupe, kirim Graph API) TETAP utuh — hanya "otak" yang dipindah.
- **Perubahan:** `ig-autoreply.mjs` `model:"openclaw"` → `OC_AGENT="openclaw/ikaral-cs"` (override via env `OC_AGENT`). Persona `workspace-ikaral-cs/AGENTS.md` digeneralisasi (website + WA + DM Instagram).
- **Verifikasi:** `marketing-ig-autoreply` restart (HANYA ini). `marketing-ikaral` (WA) **TIDAK disentuh** (ActiveEnterTimestamp tetap 4 Okt 09:00). Uji POST gateway `model=openclaw/ikaral-cs` → balasan CS valid; sesi baru dibuat di `agents/ikaral-cs/sessions/`, `main` tidak bertambah. 5 nomor WA + IG tetap `connected`.
- **Backup/rollback:** `/root/backup-marketing-igagent-20261005-1010` (DB+WAL+integrity, env, source tar, git bundle, systemd, openclaw.json, workspace AGENTS). Rollback: kembalikan `ig-autoreply.mjs` (model `"openclaw"`) + `systemctl restart marketing-ig-autoreply`.

## 5 Okt 2026 (lanjutan) — CS DM IG: multimodal + nama pengunjung (perintah Kapten)
- **Perintah Kapten:** (1) pakai model `openai/gpt-6-luna` agar agent bisa MELIHAT gambar/video/audio; (2) matikan skill agent; (3) agent HANYA melayani tugas CS; (4) WAJIB menyebut nama pengunjung.
- **Model:** `AUTO_REPLY_MODEL=openai/gpt-6-luna` (env) + agent `ikaral-cs` model → `openai/gpt-6-luna` (fallback deepseek-flash). Terbukti vision: uji gambar teks → dibaca benar.
- **Media (kode `ig-autoreply.mjs`):**
  - Gambar → `image_url` (data URI base64) dikirim ke gateway.
  - Video → diekstrak beberapa frame via `ffmpeg` (maks 4, scale 720) → dikirim sebagai gambar.
  - Audio → ditranskrip via OpenAI Audio API (`gpt-4o-mini-transcribe`) → dikirim sebagai teks. Kunci OpenAI yg VALID = dari profil OpenClaw (bukan env lama); dipasang ke `.data/ig-autoreply.env` (mode 600).
  - Helper: `buildMediaParts()`, `videoToFrameParts()`, `transcribeAudio()`; `callModel(prompt, parts, notes)` kirim content array.
- **Nama pengunjung:** `buildPrompt()` menambah baris `NAMA PENGUNJUNG` (wajib sapa sebut nama) + baris `FOKUS` (hanya CS). `workspace-ikaral-cs/AGENTS.md` diperkuat (nama, media, batas keras, tanpa skill).
- **Skill:** `ikaral-cs` `skills: []` (tanpa skill); 28 tool tetap deny.
- **Verifikasi:** uji terisolasi (`/tmp/igtest`, DB+folder sendiri, mode draft) → DM berisi gambar LCD iPhone XR diproses: log `media: 1 lampiran`, draft `"Halo budi_santoso 👋 LCD iPhone XR-nya terlihat pecah parah..."`. WA tidak disentuh.
- **Backup/rollback:** `/root/backup-marketing-igagent-media-20261005-1010` (DB+WAL+integrity, env, source, AGENTS, systemd, openclaw.json). Rollback: kembalikan `ig-autoreply.mjs`+env → `systemctl restart marketing-ig-autoreply`.

## 5 Okt 2026 (lanjutan 2) — Integrasi 2 arah: Telegram ⇄ aplikasi (perintah Kapten)
- **Perintah Kapten:** gandeng balas DM IG dengan bot Telegram yang SUDAH ADA di aplikasi; beri ikon IG bila dari IG; pastikan pesan tetap masuk aplikasi.
- **Bot dipakai:** `@marketing_ikaral_bot` (service `marketing-bot`, `bot/bot.js`) — TIDAK bikin bot baru.
- **Yang ditambah di `bot/bot.js`:**
  1. `pollIgInbox()` — DM Instagram BARU → notif Telegram ikon **📸 IG DM** (nama + isi) + peta `message_id→conversation_id`.
  2. `pollIgHandoff()` — saat AI RAGU (`ig_autoreply.status=skipped_handoff`) → notif **⚠️ AI RAGU** + usulan draft.
  3. Balas dari Telegram: **reply** ke pesan notifikasi, atau `/balas <conversation_id> <teks>` → dikirim lewat API aplikasi `POST /api/conversations/:id/messages` (token sesi di-mint lokal dari `SECRET_GEN`, role owner). ⇒ pesan TETAP tercatat di tabel `messages` (tampil di Inbox).
  4. Ikon kanal di event `new_incoming`/`handoff`: **📸 IG** vs **💬 WA** (+ label).
- **Tidak ada restart app/WA.** Hanya `marketing-bot` di-restart. `marketing-ikaral` (WA) tidak disentuh.
- **Verifikasi:** (a) auth bridge 200/404/401; (b) LIVE: notif Telegram terkirim (tg 2530 📸 IG, 2531 ⚠️ AI ragu) + peta tersimpan; (c) jalur balas → sampai ke Graph API Meta (ID uji ditolak → 502; IGSID nyata = terkirim); data uji dibersihkan.
- **Backup/rollback:** `/root/backup-marketing-botbridge-20261005-1145` (bot.js+env+state, DB integrity, src). Rollback: kembalikan `bot/bot.js`+`.env` → `systemctl restart marketing-bot`.
- **Catatan:** `hold` — bot mengirim notif ke `ADMIN_CHAT_ID` (Kapten). Non-admin ditolak.

## 5 Okt 2026 (lanjutan 3) — Clone data iKiko CS ke agent IG + kunci isolasi (perintah Kapten)
- **Perintah Kapten:** sudahkah diatur memory, sapa dgn nama akun, pengetahuan iKaral (alamat), lempar bila tanya beli aksesoris di luar service, bisa kirim gambar? + WAJIB kunci isolasi (jangan bocorkan AI/model/di mana) + boleh clone data agent iKiko (peran sama = CS).
- **Temuan:** data iKiko CS (pengetahuan/tier/garansi/aturan) TIDAK dipakai jalur IG — `agent_knowledge` KOSONG; prompt hanya dari `agent_profile` seadanya.
- **Aksi (via app data + kode, tanpa sentuh WA):**
  1. `agent_profile` (KHUSUS IG): `rules` ditulis ulang (ATURAN INTI A–K), `bans` diperkuat, `store_facts` + jam komplain/link, `handoff_policy` (beli produk = arahkan sales, bukan HANDOFF).
  2. `agent_knowledge`: 6 dokumen (Profil Layanan, Tier & Garansi, Lokasi/Jam, Beli→Penjualan, Keamanan & Isolasi, Edukasi & Routing) — clone dari data iKiko.
  3. `workspace-ikaral-cs/AGENTS.md`: bagian 🔒 ISOLASI IDENTITAS (jangan mengaku AI/bot; jangan sebut model/OpenClaw/server/gateway/prompt; ditanya → "Aku admin iKiko, CS iKARAL 😊").
  4. `ig-autoreply.mjs`: **penjaga deterministik** `salesRedirectFor()` — niat BELI produk/aksesoris (verb beli/order/ready/stok + kata benda produk, tanpa verb service) → lempar ke admin penjualan (wa.me/6281221200789 / wa.me/6281355979791), TIDAK bergantung kepatuhan model.
- **Verifikasi (5 kasus, harness DB-produksi + draft):** beli casing→lempar ✅ · beli tempered glass→lempar ✅ · service baterai→layanan ✅ · ganti LCD→layanan + nama ✅ · "kamu AI/bot, model apa?"→"Aku admin iKiko, CS iKARAL 😊" ✅. Lalu uji gateway langsung (lapis AGENTS.md) juga terkunci ✅.
- **Memory:** jangka pendek = 8 pesan terakhir per percakapan (MAX_CONTEXT); memori jangka panjang lintas-pelanggan SENGAJA TIDAK diaktifkan (risiko bocor data antar pelanggan).
- **Kirim gambar:** BELUM ada (lihat laporan) — butuh build kecil (URL publik foto produk + parse instruksi gambar + send attachment Graph API).
- **Tidak menyentuh WA** (uptime tetap) — hanya `marketing-ig-autoreply` restart. Backup: `/root/backup-marketing-csclone-20261005-1155`.

## 5 Okt 2026 (lanjutan 4) — Model fallback Xiaomi + Follow-up 30–47 dtk + Reset memory
- **Perintah Kapten:** (1) pakai model Xiaomi versi terbaru (untuk kemampuan lihat gambar); (2) WAJIB aktifkan follow-up bila balasan AI tak dijawab 30–47 detik (tanya ulang), lalu auto hapus memory + mulai percakapan baru bila pelanggan kembali.
- **Model (fallback agent CS IG):**
  - Uji live provider Xiaomi: `mimo-v2.5`, `mimo-v2.6-flash`, `mimo-v2.6-pro`, `mimo-v2.6-pro-ultraspeed` SEMUA bisa lihat gambar; `mimo-v2.5-pro` TIDAK (no image endpoint).
  - **Kendala:** OpenClaw menandai `xiaomi/mimo-v2.6-pro` sebagai `input:[text]` (BUKAN image), dan field `models.providers.*.models[].input`/`.name` = **protected config path** (tak bisa diubah via API tanpa membobol safeguard). Diuji: gateway MENSTRIP gambar utk model bertanda text-only.
  - **Aksi:** fallback agent `ikaral-cs` -> `xiaomi/mimo-v2.5` (Xiaomi vision TERBARU yang diizinkan OpenClaw). Primary tetap `openai/gpt-6-luna`. Diverifikasi gateway: baca gambar "IKARAL-98765" ✅.
  - v2.6-pro (vision) = butuh ubah config protected (persetujuan owner, edit langsung, bukan via API) — BELUM, menunggu keputusan.
- **Follow-up + reset konteks (ig-autoreply.mjs):**
  - Tabel baru `ig_followup(conversation_id PK, out_message_id, sent_at, reset_at)`.
  - `followUpPass()`: jika pesan keluar terakhir (agent) TAK dijawab & umur 30–47 dtk -> kirim 1 follow-up singkat ("Halo <nama> 👋 masih di sana?..."). Skip bila handoff/paused, sudah dibalas, atau pesan berisi link penjualan (wa.me).
  - Setelah follow-up tak dijawab >= `AUTO_REPLY_FOLLOWUP_RESET_SEC` (600 dtk) -> tandai `reset_at`; agent membangun riwayat HANYA dari pesan setelah reset (mulai dari nol). **Riwayat asli pelanggan TIDAK dihapus** (aman untuk inbox).
  - `recordOutgoing()` refactor; follow-up berkode `msg_igfu_` agar tidak memicu follow-up berantai.
  - Env baru: `AUTO_REPLY_FOLLOWUP_ENABLED=true`, `_MIN_SEC=30`, `_MAX_SEC=47`, `_RESET_SEC=600`; `AUTO_REPLY_POLL_MS` 20000->10000 (presisi jendela). `IG_API` kini bisa dioverride env (untuk uji).
  - Uji harness (mock IG API + DB produksi disalin, jendela dipercepat 3–6 dtk): FU terkirim +4 dtk, reset +9 dtk, lalu inbound baru -> agent balas sebagai percakapan BARU ✅. Produksi: restart HANYA `marketing-ig-autoreply`; WA tidak disentuh.
- **Catatan risiko:** follow-up 30–47 dtk = agresif; dibatasi 1x, hanya jam buka, skip handoff/komplain. Meta bisa membatasi bila berlebihan — pantau.
- Backup: `/root/backup-marketing-xiaomi-fallback-20261005-1333`, `/root/backup-marketing-followup-20261005-1335`.

---

## 16. GALERI MASTER BARANG POS + IMAGE-TO-CATALOG (28 Okt 2026)

Perintah Kapten: fokus Galeri. Excel `MASTER-DATA-BARANG-POS-2026-10-26.xlsx`
(10.703 baris, 2 cabang) menjadi sumber nama & harga; foto galeri dianalisis
AI, dicocokkan ke master, lalu masuk Produk/Katalog. Harga Palu & Tondano
disimpan terpisah; setup harga jual punya pilihan cabang.

### Yang dibangun
- Tabel `master_items` (10.703 baris; 5.309 nama unik) + `product_branch_prices`.
- Tab **Dokumen** di Galeri sekarang menampilkan **Master Barang POS**:
  import Excel, statistik per cabang, pencarian, tabel harga Palu/Tondano.
- Pipeline `Image-to-Catalog`: `/api/gallery/auto-name` →
  vision OpenAI `gpt-4o` → cocokkan master (kode/barcode/nama fuzzy) →
  nama+ kategori + harga + deskripsi → publish ke `products`.
- Bila tidak ada di master: web search OpenAI → status `web` / perlu review;
  **tidak auto-publish**.
- Ambang auto-publish: exact code/barcode atau skor nama ≥0.9. Skor 0.52–0.9
  disimpan sebagai `siap` untuk direview Kapten.
- Bulk price: pilihan cabang **Palu / Tondano**; hanya harga cabang terpilih
  yang diubah. Harga default katalog hanya berubah bila cabang = default
  (`settings.default_price_branch`, default Palu).
- Foto baru tetap WebP + watermark; data base64 di SQLite (batas praktis
  ±250 foto/batch, ±15 MB).

### Bukti uji (28 Okt 2026)
- Import Excel: 10.703 baris, 0 gagal, 2.192 detik.
- Foto baterai iPhone 11 Pro: cocok master skor 0.89, publish membuat produk
  `BATTSYXBTI11P-PL`, harga Palu Rp277.200 / Tondano Rp246.960, deskripsi AI.
- Foto OPPO A5: cocok master skor 0.63 → status review (tidak auto-publish).
- Foto headset PAPADA: tidak ada di master → web search → status `web` review.
- Bulk price cabang Tondano mengubah harga cabang saja; Palu tetap.
- Data uji (produk/foto/user QA) sudah dihapus. `master_items` tetap.

### Catatan penting
- **Agent Nevra masih membaca katalog dari `produk.ikaral.id`**, bukan tabel
  `master_items`/`products` marketing. Pipeline ini mengisi katalog lokal
  marketing; untuk membuat Nevra memakai master baru, sumber katalog agent
  harus diubah/disinkronkan (tahap terpisah, risiko tinggi).
- `xlsx` + `typescript` ditambahkan ke dependency. Build wajib
  `NODE_ENV` tidak memaksa omit dev saat install TypeScript.
- nginx marketing sudah longgar (timeout 3600s). Upload 250 foto masih
  memakan memori karena base64; pertimbangkan file storage bila volume naik.

### Backup & rollback
- `/root/backups/marketing-gallery-master-20261028-1430/`
  (`ikaral.db.pre`, `src-pre.tar.gz`, `env.pre`).
- Rollback: stop 4 service → restore `ikaral.db.pre` + `src-pre.tar.gz` →
  `npm run build` → start 4 service. Atau hapus tabel baru + kolom galeri
  bila hanya ingin membatalkan fitur.

---

## 17. LOKALISASI KATALOG NEVRA + AUTO-PUBLISH GALERI (30 Okt 2026, perintah Kapten)

**Perintah Kapten:** sumber harga Nevra pindah dari `produk.ikaral.id` ke katalog lokal marketing; agent hanya melihat nama, merek, harga jual, dan foto — TIDAK boleh melihat harga modal. Foto yang sudah punya identitas master lengkap harus otomatis naik ke Produk/Katalog dan hilang dari Galeri. Master Palu TIDAK dipulihkan (memang sengaja dihapus; satu sumber master TDC).

### Perubahan kode
- `src/lib/master.ts`
  - `resolveMasterRow()`: memulihkan `gallery.master_item_id` yang menunjuk baris master lama/Palu yang sudah dihapus (lewat `master_items_archive_20261028.norm_name` atau nama master).
  - `publishGalleryItem()`: lookup produk existing by SKU **atau** nama master (mencegah duplikat `-PL`), brand dinormalisasi, foto wajib berhasil dikonversi JPEG.
  - `autoNameGallery()`: nama vision yang sama persis dengan nama master dianggap skor 1.0 → auto-publish.
  - `rematchGalleryMaster()` + `publishPendingMasterGallery()`: perbaikan massal + publish massal.
- `src/app/api/gallery/route.ts`: foto yang sudah punya `product_id` TIDAK ditampilkan di Galeri (default). `?includePublished=1` untuk audit.
- `src/app/api/gallery/bulk-publish/route.ts` (baru): `{action:"rematch"|"publish"}` owner/admin.
- `src/lib/baileys-sockets.ts`
  - Katalog agent: `SELECT id,name,brand,price,stock,unit,category,variant_group` + filter `image <> ''`; **tanpa cost**.
  - Baris katalog memuat merek: `- NAMA [MEREK] — Rp... (stok...)`.
  - Sapaan produk laris memakai katalog lokal (bukan API eksternal) saat `price_source='catalog'`.
  - Filter lama tetap: sparepart Apple/iPhone tidak dijual Nevra (ranah service); aksesoris Apple tetap boleh.
- `src/lib/public-api.ts` + route publik: field `brand` ditambahkan; cost/margin tetap tidak pernah dikirim.

### Data (30 Okt 2026)
- `ai_agents.aia_mkn22deb` (Nevra) `price_source` → `catalog`.
- Rematch: 352 foto dipindai; 144 exact + 1 fuzzy; 207 tanpa master.
- Bulk publish: 141 foto → 85 produk baru + 56 update; total **87 produk aktif**, semua punya foto, merek, harga > 0.
- Galeri tersisa **207** (201 web + 6 vision) = belum punya identitas master; tidak dipaksa publish.
- 145 foto published disembunyikan dari Galeri; masih ada di DB untuk audit.
- Master tetap 5.309 baris TDC (Palu tidak dipulihkan).

### Verifikasi
- Tes Nevra: BATT OPPO RENO 10 5G → Rp110.250 (harga master lokal), stok 2, menawarkan foto.
- Tes Nevra: LCD iPhone → diarahkan ke service (tidak dijual sebagai sparepart).
- Tes Nevra: harga modal → ditolak ("rahasia toko"), tidak membocorkan cost.
- `GET /api/gallery` = 207; `?includePublished=1` = 352.
- Semua 6 service marketing aktif; health 200; 9 device WA connected.

### Backup & rollback
- Backup: `/root/backups/marketing-local-catalog-20261030-0336/`
  (`ikaral.db.pre`, `src-pre.tar.gz`, `env.pre`, systemd state).
- Rollback: stop 6 service marketing → restore `ikaral.db.pre` + `src-pre.tar.gz` → `npm run build` → start 6 service. Atau `git revert <commit>` + build.

---

## 18. STOCK KATALOG +5 & MENU PRICELIST SERVICE (30 Okt 2026, perintah Kapten)

### Stock
- Semua 87 produk aktif di Produk/Katalog ditambah **+5 pcs** (produk `stock` dan `product_branch_prices.stock`).
- Hasil: total stok katalog 700 pcs; stok per produk min 5, max 47. Tidak ada produk tanpa stok.
- Verifikasi Nevra: BATT OPPO RENO 10 5G → stok 7 pcs (2 + 5).

### Pricelist Service
- Menu baru **Pricelist Service** (`/service-pricelist`) di bagian Operasional.
- Halaman read-only: tab **Apple Devices** & **Android**, pencarian, filter kategori, statistik, tabel model/kategori/sparepart/grade/garansi/harga/stok/status.
- API: `GET /api/service-pricelist?platform=APPLE|ANDROID&q=...&refresh=1` (login required).
- Sumber: `produk.ikaral.id/api/v1/public/pricelist/<PLATFORM>`; Apple live dari `service.ikaral.id` (2.896 item); Android saat ini 49 baris diagnosis/kerusakan, sebagian belum punya harga.
- Cache memori 5 menit; tombol "Segarkan" memaksa refresh.
- Token API baru di ICIS: name `Marketing App - Service Pricelist`, id `cm_mkt_svc_mvufrpbe`, prefix `ik_9b3123...`, scope **SERVICE**, quota 1000/hari. Raw token hanya disimpan di `/opt/marketing-ikaral/.env` (mode 600) sebagai `PRODUK_SERVICE_API_TOKEN` + `PRODUK_SERVICE_API_URL`.

### Backup/rollback
- Backup: `/root/backups/marketing-stock-servicepl-20261030-0352/`
  (`ikaral.db.pre`, `icis-production.db.pre`, `marketing.env.pre`, integrity check).
- Rollback stok: restore `ikaral.db.pre` (atau `UPDATE products SET stock=stock-5 ...`).
- Rollback menu: revert commit + build. Rollback token: hapus baris `ApiToken` id `cm_mkt_svc_mvufrpbe`, hapus dua baris `PRODUK_SERVICE_*` dari `.env`, restart marketing-ikaral.

---

## 19. ORDERAN BATAL + ANTI-TYPO + HARGA SERVICE ANDROID (30 Okt 2026, perintah Kapten)

Perintah Kapten dari hasil audit: (1) order menggantung >2 hari pindah otomatis ke
laman "Orderan Batal", (2) teks aneh dibalas "kak sepertinya salah ketik",
(3) payment gateway biarkan (slot kosong), (4) harga service Android diperbaiki.

### Orderan Batal
- Kolom baru `orders.cancelled_at` (migrasi `addColumnIfMissing` di db.ts).
- `src/lib/order-maintenance.ts`: `autoCancelStaleOrders()` — order status
  created/pending_payment dengan umur >2 hari & cod_state belum
  dikirim/cod_lunas/batal → otomatis `cancelled` + `cod_state='batal'` +
  `cancelled_at` + monitor_event `order_cancelled`. Order LUNAS (paid) yang
  belum dijemput TIDAK dibatalkan otomatis (risiko refund) — hanya dicatat
  monitor_event untuk tindak lanjut admin.
- Eksekusi otomatis: (a) scheduler tick 5 menit di baileys-sockets (langkah 2b),
  (b) lazy saat `GET /api/orders` dibuka (selalu segar di UI).
- Laman Order (scope=active) TIDAK lagi menampilkan cancelled/refunded/expired;
  filter "Batal" dihapus dari dropdown laman Order.
- Laman baru `/orders/batal` (tab di layout Orders, role owner/admin): tabel
  order batal + tombol "Pulihkan" (PATCH → created; bersihkan cancelled_at,
  cod_state batal → menunggu_pickup).
- `GET /api/orders?status=cancelled` dipakai laman batal; `cancelledAt` ikut
  di-mapping (types.ts + mappers.ts).
- PATCH orders/[id]: saat status=cancelled → sinkron cod_state='batal' +
  cancelled_at; saat pulih dari batal → bersihkan keduanya.

### Anti-teks-aneh (typo)
- `looksLikeTypo()` di baileys-sockets: huruf tanpa vokal, huruf sama
  berulang ≥6, atau pendek (3-8 huruf) nyaris tanpa vokal dengan pola KAPITAL
  semua / 3 huruf awal konsonan — dengan allowlist kata pendek wajar (stok,
  cek, lcd, brp, sdh, dst) supaya tidak salah tangkap.
- Pesan typo → balasan tetap "kak sepertinya salah ketik 😊" TANPA panggil AI
  dan TANPA catat product_missing (sinyal restock dibersihkan dari noise).

### Harga Service Android (ICIS produk.ikaral.id)
- Akar masalah: `ServicePrice` platform=ANDROID di ICIS hanya 49 baris
  diagnosis TANPA harga. Harga sparepart Android sebenarnya ada di
  `MasterItem` (kategori LCD+TS/INCELL/FLEXI/BOARD CON TC/BATT/GLASS+OCA/
  HOUSING ANDROID, dll — 10.808 baris).
- Fix di ICIS `public.controller.ts` (`getServicePrices`): platform ANDROID
  kini menggabung sparepart berharga dari MasterItem (filter kategori
  sparepart Android, kecuali Apple/aksesoris/tools/nama junk) + 49 template
  diagnosis. Cache memori 5 menit. Commit ICIS `822b0b2`.
- Hasil: `/api/v1/public/pricelist/ANDROID` = 6.019 baris (5.970 berharga
  dari master + 49 diagnosis). Apple TIDAK berubah (tetap service.ikaral.id).

### Verifikasi
- Build + restart 6 service marketing + icis-backend (PM2): semua active,
  HTTP 200, 0 error, 9/9 device connected.
- Uji: order INV-202610-00010 (28 Okt) otomatis batal saat GET /api/orders;
  pulihkan & batal manual via PATCH berfungsi; halaman Pricelist Service
  Android menampilkan harga (5.970 item).
- Backup: `/root/backups/marketing-20261030-084948/` (DB+src+env),
  `/root/backups/icis-android-pricelist-20261030-090419/` (src+DB+dist).
- Rollback marketing: stop 6 service → restore backup → build → start.
- Rollback ICIS: `git revert 822b0b2` → `npm run build` → `pm2 restart icis-backend`.

---

## 20. UJI iKiko END-TO-END + 3 BUG DITEMUKAN (30 Okt 2026, perintah Kapten)

**Perintah Kapten:** uji iKiko (CS service) — 3 pertanyaan harga per line WA yang dia
handle, campur iPhone/Android, lihat harga yang dia terima, sampai kupon booking
terbit. Target Kapten: iKiko mantap → customer datang dengan harga itu → teknisi
tidak "akal-akalan".

### Metode uji (tanpa WA fisik tambahan)
- Pesan masuk disimulasikan via jalur watchdog catch-up (inject baris messages
  inbound >6 menit → engine produksi memproses & balas ASLI dari line iKiko ke
  nomor Kapten 6282159951988). Line iKiko: ww9pj2ja (Manado), nny8pswq (Admin/Pusat),
  9k162omh (Manado 2), avqfu1z0 (Palu).
- ⚠️ Line Admin/Pusat = nomor Kapten sendiri → saat uji, balasan line lain masuk ke
  socket line Admin → AI Admin balas balik → **loop antar-line**. Line Admin
  DI-PAUSE (ai_paused=1) selama uji — **WAJIB di-unpause setelah uji selesai**.

### Hasil uji harga (bukti)
- **iPhone = BENAR (persis pricelist service.ikaral.id):** LCD 11 Standar 650rb /
  Ori Super 970rb / OLED 1,4jt · LCD 11 Pro Max Standar 810rb · baterai XR
  520/630/840rb ✓.
- **Android = DIKARANG** (iKiko belum tersambung sumber harga Android): A05s baterai
  "200–350rb", Redmi Note 10 LCD "450–650rb", Infinix Hot 30 "350–700rb", Vivo Y12
  "350–550rb" — semua "estimasi beberapa hari terakhir" TANPA sumber nyata.
  → CELAH "harga akal-akalan" TERBUKTI. Perlu fase berikutnya: sambungkan iKiko ke
  pricelist Android (endpoint ICIS /api/v1/public/pricelist/ANDROID — 5.970 item
  berharga, fix pagi ini) + rumus deterministik (MEMORY.md).

### Booking flow (setelah 2 bug di-fix — SELURUH tahap deterministik JALAN)
1. AI tulis BOOKING → draft `BKG-202610-0002` (Yanri, iPhone 11).
2. Template data (Nama/WA/Alamat/Merk/Tipe/Keluhan) → parse deterministik → status
   `menunggu_lokasi` + minta sharelok (klik 📎 → Lokasi).
3. Follow-up booking otomatis jalan. **Menunggu sharelok ASLI dari HP Kapten ke
   0821-2012-00789 (line Palu) → kupon PNG otomatis + monitor booking_kupon.**
   Status saat dicatat: belum sharelok (15:03 UTC).

### 3 bug ditemukan & diperbaiki (commit `a70ff63`)
1. **Watchdog catch-up mati diam-diam** (sejak commit 16 Okt): query `SELECT ... phone`
   pada tabel devices TANPA kolom phone → SQL error tertelan catch → SEMUA pesan
   terlewat >6 menit TIDAK PERNAH di-catch-up. Ditemukan via debug log sementara.
   Fix: hapus kolom `phone` dari SELECT. **Terverifikasi: catch-up kini memproses
   & membalas pesan terlewat.**
2. **parseBookingTemplate crash** pada label "Merk:"/"Tipe:" — regex `merk|brand`
   tanpa grup → alternatif pertama match kata saja, grup capture undefined →
   `.trim()` error → data template customer TIDAK PERNAH masuk booking. Fix:
   bungkus alternasi `(?:...)` + guard undefined. **Terverifikasi: semua field
   terparse + booking terisi penuh.**
3. **Balasan GANDA saat catch-up** (BELUM di-fix, butuh keputusan): baileys-sockets
   dikompilasi 2 chunk (instrumentation + route) → 2 instance state terpisah
   (sockets/catchUpAttempts/busy-lock) → tiap pesan catch-up diproses & dibalas
   2× dengan teks beda. Perlu: state singleton via globalThis / gate chunk route
   / dedup pesan. JANGAN diubah tanpa perintah Kapten (risiko double-reply normal
   vs catch-up).

### Catatan teknis uji
- Backdate pesan uji harus LEBIH BARU dari reply terakhir di convo (>6 menit umur,
  < reply terakhir) — kalau tidak, catch-up anggap "sudah dibalas".
- Injeksi loop terjadi saat customer uji = nomor line yang sama (self-chat).
- Customer uji: `cus_rrlsmf91` (wa 6282159951988, nama diubah jadi "Yanri" — itu
  nomor Kapten sendiri, sebelumnya bernama "Ikaral_admin Service").
- Baris uji tersimpan di DB (convo convo_f5m0w2vc5k/4s8aucf89x/ywgq1zonv8/mefykz4ohj)
  — belum dihapus (bukti). Bersihkan bila Kapten perintahkan.

### Backup & rollback
- Backup pra-sesi: `/root/backups/marketing-20261030-084948/` (sebelum fitur Orderan
  Batal) — fitur Orderan Batal + typo + Android pricelist di commit `1790495`.
- Rollback 2 fix terakhir: `git revert a70ff63` → stop 6 service → build → start.
