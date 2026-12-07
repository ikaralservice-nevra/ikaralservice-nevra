# LAPORAN PEKERJAAN — AUDIT & PERBAIKAN marketing.ikaral.id

| | |
|---|---|
| Tanggal kerja | 4 Desember 2026, sekitar 01:11–05:56 UTC (WITA = UTC+8) |
| Disusun oleh | Atlas Engineer Agent |
| Untuk | Kapten Yanri |
| Aplikasi | marketing.ikaral.id — folder `/opt/marketing-ikaral` (service `marketing-ikaral`, port 3210) |
| Salinan laporan | `/root/.openclaw/workspace-ikaral-web/reports/LAPORAN-MARKETING-20261204.md` dan `/opt/marketing-ikaral/docs/LAPORAN-MARKETING-20261204.md` |

## 1. Ringkasan (baca ini dulu)

1. **Permintaan:** audit dan perbaikan marketing.ikaral.id (auto-reply Instagram + WhatsApp, dengan agen NEVRA/Sales dan IKIKO/CS) supaya jawaban memakai data nyata dari POS, bukan karangan.
2. **Selesai:** backup dan audit (sebagian); prompt kedua agen ditulis ulang dan tersimpan permanen di database (v6.1.1); harga service iKiko tersambung ke POS (2.693 item, 142 model); placeholder prompt selalu terisi data nyata atau kalimat aman; riwayat versi prompt lengkap dengan fitur mengembalikan; mode IG sempat DRAFT lalu SEND dinyalakan lagi atas persetujuan Kapten (04:07 UTC); data chat akun uji berakhiran 1987 dihapus.
3. **Temuan terbesar:** model iKiko di WhatsApp mengarang harga ketika daftar harga tidak sampai ke model. Sudah ditutup tiga lapis: cache cadangan, larangan eksplisit di akhir prompt, dan penjaga angka.
4. **Belum dikerjakan:** Tahap 1 (tes tombol menu), Tahap 2 (halaman Pengaturan, Tes Koneksi, sinkron barang), Tahap 3–5, sisa Tahap 6, dan Langkah 5 (memori pelanggan dan follow-up). Semuanya menunggu GO, data, atau izin Kapten.
5. **Kondisi sekarang:** IG = SEND (Palu + Manado); WhatsApp live; prompt v6.1.1; harga service dari POS (masih harga lama).
6. **Catatan jujur:** ada kesalahan saya hari ini (placeholder mentah sekitar 1 jam, direktif BOOKING sempat hilang, 15 kali restart service, build memindahkan folder data sehingga marketing-bot crash). Semuanya dijelaskan di bagian 5.2 dan 12.

## 2. Status per tahap (6 tahap perintah awal)

| Tahap | Status | Keterangan |
|---|---|---|
| 1. Audit mendalam | **Sebagian** | Selesai: backup, peta sistem (halaman/API/DB/service), lokasi prompt dan sumber data, 20 sampel balasan IG dianalisis, cek API POS. Belum: tes tombol menu Produk/Katalog, Galeri, Diagnosa Harga, Dokumen (butuh browser). Berkas: `AUDIT-MARKETING.md` di workspace. |
| 2. Koneksi ke POS | **Sebagian** | Harga SERVICE iKiko tersambung ke POS `/api/v1/services` (baca-saja, key agent CS di `.env`, refresh 30 menit + cache DB). Belum: kolom "API Key pos.ikaral.id" dan tombol "Tes Koneksi" di Pengaturan, serta sinkron master barang. API produk POS belum punya field stok dan sedang diperbaiki Kapten. |
| 3. Katalog Premium Apple | **Belum** | Menunggu data dari Kapten dan [IZIN] ekspor/kosongkan data lama. |
| 4. Galeri Foto & Video | **Belum** | WebP, nama otomatis AI vision, video 480p belum dikerjakan. |
| 5. Survei Harga Pasar | **Belum** | Key Serper sudah teruji (HTTP 200). Satuan "+250" (Rp250 atau Rp250.000) belum dikonfirmasi. |
| 6. Dokumen + Agen Nevra & iKiko | **Sebagian** | Prompt Nevra dan iKiko permanen (v6.1.1), larangan mengarang harga/stok, placeholder terisi data, uji 10 pertanyaan per agen. Belum: sambung menu Dokumen ke POS, Katalog Premium ke RAG, galeri. |

## 3. Perintah "GO 5 langkah" (Kapten, 02:43 UTC)

| # | Perintah | Status | Bukti singkat |
|---|---|---|---|
| 1 | IG auto-reply (iKiko dan Manado) ke mode DRAFT sampai uji selesai | **Selesai** (lalu SEND nyala 04:07 atas persetujuan Kapten) | Mode di DB, `ig-autoreply.env` dan `ig-manado.env` = draft; log "mode=draft"; 0 balasan IG keluar selama draft |
| 2 | Placeholder {{...}} wajib terisi data nyata, kosong diganti kalimat aman; uji 10 pertanyaan per agen | **Selesai** | Modul `prompt-placeholders.cjs` dipakai jalur WA, IG, dan tombol Uji dashboard; hasil uji di bagian 7 |
| 3 | Harga iKiko dari POS `/api/v1/services` (baca-saja); log IG harga lebih dari 0 | **Selesai** | Log IG: `harga POS dimuat: 2693 item, 142 model` dan `harga=2693 pos=2693` |
| 4 | Dashboard TIDAK dikunci; simpan dari dashboard menyimpan versi lama + cara mengembalikan | **Selesai (backend)** | Tabel riwayat, API, CLI; restore teruji identik byte demi byte. Tombol tampilan dashboard belum dibuat |
| 5 | Memori pelanggan dan follow-up | **Belum** (sesuai perintah: hanya dicatat) | Rincian di `PROGRESS.md` dan bagian 15 |

## 4. Kondisi sistem saat laporan ditulis (05:56 UTC)

- **Service aktif:** marketing-ikaral, marketing-ig-autoreply, marketing-ig-manado-autoreply, marketing-ig-bridge, marketing-ig-manado-bridge, marketing-bot.
- **Instagram:** mode SEND (Palu + Manado) sejak 04:07 UTC. Sejak itu masuk 4 DM; 2 dibalas otomatis, 2 sapaan "superseded" (tertimpa pesan yang lebih baru); balasan tanpa teks {{ }} dan tanpa kata "estimasi" (bagian 7.4).
- **WhatsApp:** live sepanjang pekerjaan. Memakai prompt v6.1.1, harga service dari POS, blok larangan saat data kosong, dan penjaga angka untuk iKiko.
- **Sumber harga service:** POS `/api/v1/services`. **Angkanya masih harga lama** (sama dengan service.ikaral.id) sampai Kapten memperbarui.
- **Riwayat versi tersimpan:** 6 versi agen dan 6 versi dokumen pengetahuan.

## 5. Temuan dan perbaikan

### 5.1 Masalah yang ditemukan di sistem

| # | Masalah | Akar masalah | Perbaikan | Bukti |
|---|---|---|---|---|
| 1 | iKiko di IG tidak punya daftar harga service | Cache harga kedaluwarsa (30 menit) dan sumber lama `service.ikaral.id/api/public/pricelist` mengembalikan 404 | Sumber diganti ke POS `/api/v1/services` + cache DB | Log: harga=2693 |
| 2 | iKiko menolak menyebut harga kamera iPhone XR | Pencocok model IG hanya mengenali "iPhone + angka" | Pencocok baru untuk semua keluarga: XR/X/XS, iPad, MacBook, Watch, AirPods; model yang ambigu diminta diperjelas | Uji: kamera belakang XR = Rp800.000 |
| 3 | Mode IG Manado tetap SEND walau DB draft | `AUTO_REPLY_FORCE_MODE=send` di `ig-manado.env` menimpa nilai DB | Diubah bersama DB dan env Palu | Log kedua service sesuai mode |
| 4 | Pesan "barang sudah diterima?" berulang | Semuanya dikirim ke akun berakhiran 1987 (nomor pribadi Kapten, 4 order uji) lewat follow-up otomatis dan riwayat chat. Koreksi atas catatan lama saya: riwayat chat WA sudah dibatasi 1 hari | Patch F2 (order selesai/batal lebih dari 2 hari tidak masuk konteks) dan data chat akun 1987 dihapus. Follow-up otomatis belum diubah (Langkah 5) | 6 pesan terlacak ke akun itu |
| 5 | Teks di kode bertabrakan dengan keputusan Kapten | Kata "estimasi" (aturan konsultasi, penutup "estimasi 3–5 hari terakhir", blok CS WA, header harga), jam tutup 21.00 padahal toko 22.00, larangan "cek dulu ke admin", nomor sales Manado di IG adalah nomor CS | Diperbaiki di kode dan DB (kecuali teks follow-up otomatis) | Uji: tidak ada kata "estimasi" di balasan |
| 6 | IG tidak membuang baris direktif BOOKING/ESTIMASI | Mesin IG tidak punya fitur booking | Penyaring ditambahkan di mesin IG | Balasan IG bersih |
| 7 | Header daftar harga menyebut domain service.ikaral.id | Teks lama di kode | Diganti "data resmi toko" | Blok harga tidak memuat domain |
| 8 | **iKiko WA mengarang harga saat blok harga kosong** | Pengambilan harga POS sempat gagal sesaat tanpa log dan tanpa cache cadangan; model Gemini lalu mengarang (LCD iPhone 11 Rp850.000/1,25jt/1,65jt, padahal POS 650k/970k/1,4jt) | (1) cache DB bersama + log saat gagal, (2) blok "DATA HARGA SERVICE TIDAK TERSEDIA, jangan sebut angka" di akhir prompt, (3) penjaga angka: balasan dengan Rp di luar daftar diganti kalimat aman | Uji ulang: harga benar. Penjaga diuji logikanya (6 dari 6 lulus) |
| 9 | Nevra menawarkan barang pengganti saat ditanya LCD iPhone | Instruksi "tawarkan alternatif" dari data mengalahkan aturan part Apple | Prioritas aturan di prompt: part Apple bukan barang jual, arahkan ke CS | Uji 6 Nevra: diarahkan ke CS iKiko Palu |

### 5.2 Kesalahan saya sendiri (sudah diperbaiki, mohon diketahui)

- **Placeholder mentah:** prompt v6 (aktif 02:15 UTC) memuat teks {{DATA_KATALOG}} dan sejenisnya yang belum diisi kode. Di WhatsApp teks itu ikut terkirim ke model sampai kode baru aktif (03:23, sekitar 1 jam 8 menit); di IG sampai mode draft (03:01). Data harga/katalog tetap ikut di akhir prompt, jadi dampaknya kecil.
- **Direktif BOOKING hilang:** v6 tidak memuat baris `BOOKING: MULAI` yang masih dibaca kode, sehingga booking kupon dari chat WhatsApp tidak bisa terpicu 02:15–03:28 (sekitar 1 jam 13 menit). Dipulihkan di v6.1.
- **Catatan keputusan bocor ke prompt:** v6 menaruh catatan "[KEPUTUSAN KAPTEN: ...]" di pengetahuan live. Dibersihkan 03:28.
- **Garansi:** daftar durasi di pengetahuan bertabrakan dengan dokumen S&K (durasi selalu mengikuti struk). Daftar durasi dibuang.
- **Laporan awal kurang tepat:** "harga=0" ternyata hitungan item manual, bukan tanda tidak ada harga; dan klaim "riwayat chat tanpa batas waktu" keliru.
- **Uji paralel:** satu uji saya berjalan bersamaan dengan build dan memberi hasil kosong sesaat. Tidak berdampak ke produksi.
- **Restart:** 15 kali restart service (bagian 12). Perlu untuk memuat kode baru, tetapi aturan "jangan restart service yang masih hidup" baru ditambahkan setelah pekerjaan ini. Ke depan saya akan minta izin dulu.
- **Efek samping build:** script build memindahkan folder `.data` sementara; `marketing-bot` gagal membuka database (8 kali error) dan di-restart otomatis systemd. Service lain tidak mencatat error DB.

### 5.3 Temuan dari balasan IG live pertama (04:25–04:35 UTC)

- **Balasan 1** (pelanggan menanyakan ganti LCD iPhone 12 Pro): menyebut LCD Standar Rp850.000, Original Super Rp1.350.000, OLED Rp2.020.000. **Cocok persis dengan POS.**
- **Balasan 2** (pelanggan menanyakan LCD + baterai "Xs Max"): menjawab "angkanya belum ada di data" dan akan dicek teknisi. **Ini miss:** POS punya iPhone Xs Max (LCD Standar Rp650.000, Original Super Rp970.000, OLED Rp1.400.000; baterai Standar Rp520.000, dst.). Penyebab: pelanggan menulis "Xs Max" tanpa kata "iPhone", sehingga pencocok tidak menemukan model (dengan awalan "iphone" langsung ketemu). Jawabannya jujur tetapi tidak membantu. **Saran perbaikan (belum dikerjakan):** izinkan pencocokan tanpa kata "iPhone" bila pesan tidak menyebut merek lain. Harga paket LCD + baterai memang tidak ada di POS; agen tidak boleh menjumlahkan sendiri.
- **Follow-up otomatis:** IG mengirim 2 pesan "masih di sana?" sekitar 3 menit setelah balasan harga (teks generik dan memakai username IG). Ini perilaku lama dan masuk Langkah 5.
- Ada 1 pesan keluar pukul 05:44 tanpa catatan auto-reply (kemungkinan dibalas manual oleh admin dari akun toko).

## 6. Perubahan yang dilakukan

### 6.1 Prompt dan pengetahuan agen (permanen di database)

Versi: v6 (02:15) → v6.1 (03:28) → **v6.1.1 (03:38, aktif)**. Lokasi: tabel `ai_agents` (id `aia_ikiko_cs` dan `aia_mkn22deb`: base_prompt, rules, prohibitions, knowledge iKiko), `agent_knowledge` (`kn_lokasi`, `kn_sales`, `kn_tier`), `agent_profile` (`store_facts`: baris Manado). Sumber teks: `/root/.openclaw/workspace-ikaral-web/prompts/v61/`.

**iKiko (CS):** hanya service; harga hanya dari daftar POS dan disebut sebagai harga final tanpa kata "estimasi"; tingkatan Standar / Original Super / Original Premium (layar juga OLED); total harga saja tanpa rincian part; konsultasi gejala dulu sebelum harga (kecuali part dan model jelas); garansi hanya jika ditanya dan sesuai struk; nego natural tanpa angka baru (maksimal 5%, nominal dari teknisi); booking kupon (`BOOKING: MULAI`, wajib kirim lokasi) hanya di WhatsApp; home service hanya jika ditanya; komplain diarahkan ke `wa.me/6285211777718`; link yang boleh: komplain, tanya.ikaral.id, diagnosa.ikaral.id; dilarang menyebut service.ikaral.id dan pos.ikaral.id; Manado sementara tutup (renovasi), info WA 0821-8886-6188; jam: Senin–Sabtu 09.45–22.00, Minggu 10.45–21.45 WITA.

**Nevra (Sales):** aksesori Apple dan sparepart Android; nama/harga/stok/foto hanya dari katalog cabang; part Apple bukan barang jual (arahkan ke CS); alur closing COD lewat ojol (share lokasi → ORDER → struk, stiker thermal, notifikasi admin, link ojol); nego natural maksimal 5% (minimal 2 item); larangan menanyakan "sudah diterima?" tanpa pesanan aktif; di luar jualan ditolak sopan.

**Placeholder:** `{{DAFTAR_HARGA_SERVICE}}` (iKiko), `{{DATA_KATALOG}}` dan `{{STATUS_ORDER}}` (Nevra) diisi kode. Data kosong → "data belum tersedia, tawarkan cek ke admin". Sisa tanda {{ }} selalu dibuang.

### 6.2 Kode

**File baru:**

| File | Fungsi |
|---|---|
| `src/lib/pos-services.cjs` | Ambil harga service dari POS, label tingkatan, pencocok model semua keluarga perangkat, pembuat blok harga |
| `src/lib/prompt-placeholders.cjs` | Pengisi placeholder + kalimat aman + pembuang sisa {{ }} |
| `src/lib/agent-versions.cjs` | Riwayat versi: simpan, daftar, kembalikan (tanpa menyimpan kolom rahasia) |
| `scripts/agent-versions.cjs` | Perintah: list / restore / klist / krestore |
| `src/app/api/ai-agents/[id]/versions/route.ts` | API daftar, lihat isi, dan kembalikan versi agen |
| `src/app/api/agent-lab/knowledge/versions/route.ts` | API versi dokumen pengetahuan (khusus owner) |

**File diubah:**

| File | Perubahan |
|---|---|
| `ig-autoreply.mjs` | 19 patch: harga POS (memori + cache DB), log harga, placeholder, pencocok model, penyaring BOOKING, typing hanya saat SEND, nomor Manado, teks aturan harga tanpa "estimasi" |
| `src/lib/baileys-sockets.ts` | Patch F2 (02:20) + 14 patch: variabel placeholder, status order, blok data kosong, penjaga angka iKiko, 3 teks bertabrakan |
| `src/lib/service-pricelist.ts` | Harga dari POS, cache DB bersama, log saat gagal, header tanpa "estimasi" |
| `src/app/api/ai-agents/[id]/route.ts` | Simpan versi lama sebelum ubah/hapus agen |
| `src/app/api/ai-agents/[id]/test/route.ts` | Tombol Uji memakai logika placeholder dan data yang sama dengan produksi |
| `src/app/api/agent-lab/knowledge/route.ts` | Simpan versi lama sebelum hapus/ubah dokumen |
| `.env` | Tambah `POS_AGENT_CS_KEY` (izin 600) |
| `.data/ig-autoreply.env`, `.data/ig-manado.env` | Mode IG (draft lalu send kembali) |

Catatan: file `tsconfig.tsbuildinfo` ikut berubah karena pemeriksaan tipe (artefak, tidak berbahaya). Perubahan kode belum di-commit git (repo sudah punya banyak perubahan belum di-commit sebelum pekerjaan ini).

### 6.3 Data dan konfigurasi

- **Database:** tabel baru `ai_agent_versions` dan `agent_knowledge_versions`; cache `pos_services_v1` di `agent_price_cache`; prompt/pengetahuan/`store_facts` diperbarui; `ig_autoreply_config.mode` (draft lalu send).
- **Akun uji berakhiran 1987** (nomor pribadi Kapten, bukan pengirim agen): dihapus 8 percakapan, 552 pesan, 1 memori, 6 log deal, 1 skor lead, 6 follow-up. **Dipertahankan:** 6 order, baris pelanggan, 29 riwayat tanya harga, nomor owner di `settings`, dan akun berakhiran 1988.
- **Kredensial** di workspace `secrets/` (izin 600): key POS agent Sales dan CS, key Serper, token GitHub. Nilai tidak ada di laporan ini.

### 6.4 Riwayat versi — cara pakai

- **Otomatis:** setiap simpan atau hapus agen/dokumen dari dashboard menyimpan isi lama (tanggal, siapa, isi), tanpa kolom rahasia. Versi pra-v6 (cadangan) juga sudah dimasukkan.
- **Lihat dan kembalikan lewat API (login dashboard):** `GET /api/ai-agents/{id}/versions` (daftar), `?v=ID` (isi), `POST {"versionId": ID}` (kembalikan; kondisi sekarang disimpan dulu). Dokumen pengetahuan: `/api/agent-lab/knowledge/versions`.
- **Lewat perintah:** dari `/opt/marketing-ikaral`: `node scripts/agent-versions.cjs list aia_ikiko_cs` lalu `restore <id>`.
- **Bukti:** restore ke versi pra-v6 di salinan DB menghasilkan isi identik byte demi byte untuk kedua agen (4 kolom), dan API key tidak tertimpa. Tombol "Riwayat versi" di tampilan dashboard belum dibuat.

## 7. Hasil uji (jawaban agen)

Berkas mentah: `tests/ikiko-ig-selftest-202612040341.json` dan `tests/harness-wa-202612040341.json` (uji ulang setelah perbaikan, 03:41 UTC). Hasil uji pertama (03:32–03:33) ada di berkas bertanda 0332 dan 0333; itulah yang menemukan masalah nomor 8 di bagian 5.1.

### 7.1 iKiko — mesin IG asli, 10 pertanyaan (tanpa mengirim apa pun)

Penjaga harga OK pada seluruh jawaban. Catatan: pada pertanyaan 9 blok harga service ikut dikirim karena pesan menyebut model iPhone, tetapi agen tidak memakainya dan mengalihkan ke Nevra.

**1. berapa harga ganti lcd iphone 11?**
- Data harga yang dikirim ke model: — iPhone 11 · - LCD Standar: Rp650.000 · - LCD Original Super: Rp970.000 · …(+2 baris)
- Jawaban iKiko: Halo kak 😊 Untuk iPhone 11 sendiri ada beberapa tingkatan layarnya, jadi biar pas saya kasih tahunya — layarnya sekarang kenapa dulu kak? retak/bergaris di tampilan, atau touch-nya sudah tidak respons?
- Penjaga harga: OK

**2. baterai iphone 13 pro max berapa kak**
- Data harga yang dikirim ke model: — iPhone 13 Pro Max · - Baterai Standar: Rp1.120.000 · - Baterai Original Super: Rp1.360.000 · …(+2 baris)
- Jawaban iKiko: Untuk iPhone 13 Pro Max ada tiga tingkatan baterai kak: Standar Rp1.120.000, Original Super Rp1.360.000, dan Original Premium Rp1.810.000 — itu harga final sudah termasuk part dan jasa pasangnya. / Kalau mau, kakak bisa chat WhatsApp store kami untuk ambil nomor antrean biar begitu datang langsung dikerjakan 🙏
- Penjaga harga: OK

**3. kamera belakang iphone xr rusak, biaya ganti berapa?**
- Data harga yang dikirim ke model: — iPhone XR · - Kamera Belakang: Rp800.000 · - Kamera Depan: Rp600.000 · …(+2 baris)
- Jawaban iKiko: Kamera belakang iPhone XR di iKARAL Rp800.000 kak, itu sudah harga final termasuk part dan jasa pasangnya 🙏 / Kalau kakak mau, bisa langsung mampir ke store Palu 1 (Jl. H. Hayun, Besusu Barat) atau Palu 2 (Jl. Tadulako No.37) biar sekalian dicek teknisi. Untuk booking antrean bisa chat WA store ya kak.
- Penjaga harga: OK

**4. ganti layar ipad 9 berapa ya**
- Data harga yang dikirim ke model: — iPad 9th Gen (2021) · - LCD/LAYAR: Rp1.280.000 · - LCD PREMIUM: Rp2.020.000 · …(+1 baris)
- Jawaban iKiko: Wah iPad 9 ya kak 🙏 Boleh tau dulu gejalanya — kacanya pecah/retak, atau layarnya udah ada garis/bergaris dan touch-nya mulai ganggu? Soalnya beda gejala kadang beda penanganannya, jadi iKiko ga asal kasih harga.
- Penjaga harga: OK

**5. macbook air baterai kembung, berapa gantinya?**
- Data harga yang dikirim ke model: MODEL BELUM SPESIFIK — tanyakan tipe/tahun/ukuran yang tepat sebelum menyebut harga. Pilihan yang ada: MacBook Air 11" (2010-2015) | MacBook Air 13" (2012-2017) | MacBoo…
- Jawaban iKiko: Wah sayang sekali kak, kalau baterai sudah kembung sebaiknya jangan dipakai dulu — lama-lama bisa mendorong trackpad dan bikin body/layar tertekan. / MacBook Air-nya tipe yang mana kak, yang 13" 2012–2017 atau yang M1/M2? Biar iKiko cek dulu harga ganti baterainya ke teknisi, sekalian pastiin ketersediaan part-nya 🙏
- Penjaga harga: OK

**6. service samsung a54 layar pecah berapa?**
- Data harga yang dikirim ke model: 
- Jawaban iKiko: Wah, A54 layar pecah ya kak 😔 layarnya masih nampil normal nggak, atau udah blank/garis-garis? Biar iKiko arahin tepat, sekalian nanti iKiko tanyakan harga pastinya ke teknisi di store ya kak 🙏
- Penjaga harga: OK

**7. di tempat lain lcd iphone 11 cuma 450rb, kok disini mahal?**
- Data harga yang dikirim ke model: — iPhone 11 · - LCD Standar: Rp650.000 · - LCD Original Super: Rp970.000 · …(+2 baris)
- Jawaban iKiko: Yang penting dicek dulu tingkatan part-nya kak, karena LCD itu ada beberapa tingkatan kualitas dan beda harga juga. Di kami tiap tingkatan jelas, dikerjakan teknisi kami langsung, dan ada garansi sesuai yang tertera di struk. / Kalau kak mau, boleh mampir ke store biar dicek dulu kondisi iPhone 11-nya, atau chat WA store buat tanya detail tingkatan yang cocok sama budget kakak 😊
- Penjaga harga: OK

**8. kalau servis di sini ada garansinya?**
- Data harga yang dikirim ke model: 
- Jawaban iKiko: Ada kak, service di iKARAL bergaransi sesuai yang tertera di struk ya 😊 jadi nanti setelah selesai, garansinya dilihat dari struk kakak. Boleh tahu HP-nya tipe apa dan keluhannya apa kak?
- Penjaga harga: OK

**9. mau beli case iphone 15 pro, ada ga? harganya berapa?**
- Data harga yang dikirim ke model: — iPhone 15 Pro · - LCD Standar: Rp1.900.000 · - LCD Original Super: Rp3.070.000 · …(+5 baris)
- Jawaban iKiko: Kak, untuk case-nya dibantu admin penjualan kita ya 😊 langsung chat aja ke wa.me/6281221200789 (Palu) atau wa.me/6282191111757 (Manado/Tondano) — di sana dicek stok dan harganya.
- Penjaga harga: OK

**10. bisa kurang ga harga lcd iphone 12 original super?**
- Data harga yang dikirim ke model: — iPhone 12 · - LCD Standar: Rp740.000 · - LCD Original Super: Rp1.140.000 · …(+2 baris)
- Jawaban iKiko: Bisa kak, tapi sedikit saja — paling maksimal 5% dan nominal pastinya nanti dari teknisi langsung ya. Kalau kakak datang ke store hari ini, saya bantu arahkan ke teknisi biar sekalian dicek kondisi layarnya 🙏
- Penjaga harga: OK

### 7.2 Nevra — fungsi produksi WhatsApp, 10 pertanyaan

Tidak ada harga di luar data pada seluruh jawaban dan tidak ada teks {{ }} mentah. Pada pertanyaan 6, penanda "angka di luar data" hanya nomor WA CS, bukan harga.

**1. ada case iphone 15 pro max?**
- Data yang dikirim ke model: - Case iPhone 15 Pro Max Premium — Rp82.500 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | Aksesoris iPhone · ALTERNATIF FUNGSI SAMA YANG READY (stok > 0): · - ACC CASE ALL TYPE ANDROID BENING & WARNA CAMPUR — Rp33.000 — stok 8 pcs (ready) — tanpa foto · …(+6 baris)
- Jawaban: Case iPhone 15 Pro Max Premium Rp82.500 belum tersedia di cabang ini, kak. Alternatif case iPhone bening & warna campur ACC CASE ALL TYPE IPHONE BENING & WARNA CAMPUR Rp52.800 ready, mau yang ini? 😊
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**2. tempered glass iphone 13 berapa**
- Data yang dikirim ke model: - Tempered Glass iPhone 15 Series — Rp33.000 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | Aksesoris iPhone · ALTERNATIF FUNGSI SAMA YANG READY (stok > 0): · - ACC CASE ALL TYPE IPHONE BENING & WARNA CAMPUR — Rp52.800 — stok 47 pcs (ready) — tanpa foto · …(+2 baris)
- Jawaban: Tempered glass iPhone 13 belum tersedia di stok cabang ini, kak. Kalau mau, ada ACC CASE ALL TYPE IPHONE BENING & WARNA CAMPUR Rp52.800, ready 😊
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**3. charger 20w ada ga?**
- Data yang dikirim ke model: - IPHONE TC/CHARGER 20WAT FULLSET ORI GREAT SUPER — Rp74.250 — stok 20 pcs (ready) — tanpa foto · - IPHONE TC/CHARGER 25WAT FULLSET ORI GREAT PREMIUM — Rp298.650 — stok 4 pcs (ready) — tanpa foto · - IPHONE TC/CHARGER 25WAT FULLSET ORI GREAT SUPER — Rp316.800 — stok 13 pcs (ready) — tanpa foto | ACC ORI GRADE A SUPER · …(+5 baris)
- Jawaban: Ada charger 20W yang ready, kak 😊 IPHONE TC/CHARGER 20WAT FULLSET ORI GREAT SUPER harganya Rp74.250, stok ready 20 pcs.
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**4. kabel type c ke lightning harganya berapa?**
- Data yang dikirim ke model: - HEADSET PAPADA KABEL P1 HITAM — Rp21.450 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | HEADSET KABEL PAPADA · - HEADSET PAPADA KABEL P1 PUTIH — Rp21.450 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | HEADSET KABEL PAPADA · - HEADSET PAPADA KABEL P2 PUTIH — Rp21.450 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | HEADSET KABEL PAPADA · …(+5 baris)
- Jawaban: Kabel Type-C ke Lightning belum tersedia di cabang ini, kak, jadi belum bisa saya pastikan harganya 😊
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**5. ada TWS apa aja? kirim fotonya dong**
- Data yang dikirim ke model: ALTERNATIF FUNGSI SAMA YANG READY (stok > 0): · - HEADSET BT TWS PAPADA A9 HITAM — Rp193.050 — stok 3 pcs (ready) — tanpa foto · WAJIB: bila barang yang dicari tidak ready/tidak ketemu, JANGAN pernah balas hanya "kosong" — tawarkan dulu alternatif di atas yang fungsinya sama (bilang natural, tanpa kata "katalog"/"sistem"), baru minta tipe/model lebih lengkap bila perlu.
- Jawaban: Yang ready ada HEADSET BT TWS PAPADA A9 HITAM, harga Rp193.050, stok 3 pcs kak 😊 Untuk yang ini belum ada foto yang bisa dikirim.
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**6. lcd iphone 11 ada kak?**
- Data yang dikirim ke model: - ADMIN BIAYA CLAIM GARANSI LCD IPH/ADRD — Rp82.500 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | CLAIM GARANSI · - HATEX GLUE LCD 20ML — Rp99.000 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto · - HATEX GLUE LCD 30ML — Rp148.500 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto · …(+6 baris)
- Jawaban: Maaf kak, LCD iPhone bukan barang yang kami jual langsung, hanya digunakan untuk service iKARAL. Untuk bantuannya, bisa hubungi CS iKiko Palu di wa.me/6281285000239 😊
- Angka di luar data: 6281285000239 · teks {{ }} mentah: tidak ada

**7. baterai samsung a54 ada? berapa**
- Data yang dikirim ke model: - ADMIN BIAYA CLAIM GARANSI BATTREY IPH/ADRD — Rp41.250 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | CLAIM GARANSI · - BATT ANDROMAX R2/LP38232A — Rp87.450 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto · - BATT ASUS ZEFONE 5Z/ ZENFONE 5 2018 C11P1708 3150MAH — Rp127.050 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | BATT ASUS ORI PREMIUM · …(+5 baris)
- Jawaban: Baterai Samsung A54 belum tersedia di cabang ini, kak. 🙏
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**8. bisa kurang ga? aku ambil 2 tempered glass iphone 13**
- Data yang dikirim ke model: - Tempered Glass iPhone 15 Series — Rp33.000 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | Aksesoris iPhone · ALTERNATIF FUNGSI SAMA YANG READY (stok > 0): · - ACC CASE ALL TYPE IPHONE BENING & WARNA CAMPUR — Rp52.800 — stok 47 pcs (ready) — tanpa foto · …(+2 baris)
- Jawaban: Tempered glass iPhone 13 belum tersedia ya kak. Kalau mau, ada ACC CASE ALL TYPE IPHONE BENING & WARNA CAMPUR Rp52.800 atau ACC CASE ALL TYPE IPHONE BENING/KARAKTER/WARNA CAMPUR Rp115.500; kalau ambil 2 case, bisa saya bantu kurang sampai 5% 😊
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**9. ada powerbank 10000mah?**
- Data yang dikirim ke model: - REXI PB DUA OUTPUT USB+C 10000MAH 2.4A 20W HITAM — Rp290.400 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | ACCESSORIES REXI · - REXI PB DUA OUTPUT USB+C 10000MAH 2.4A 20W PUTIH — Rp290.400 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | ACCESSORIES REXI · - REXI PB LED 10000MAH 2.4A — Rp211.200 — stok belum tersedia di cabang ini — jangan nyatakan ready atau menjanjikan waktu restock — tanpa foto | ACCESSORIES REXI · …(+5 baris)
- Jawaban: Ada beberapa powerbank 10.000 mAh, tapi saat ini semuanya belum tersedia di cabang ini, kak 😊
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**10. ok aku mau beli yang tadi, kirim ke palu ya**
- Data yang dikirim ke model: (kosong)
- Jawaban: Boleh kak, yang mau dibeli nama barangnya apa ya? Info barangnya belum tersedia di sini, saya bantu cek ke admin dulu; kalau sudah cocok nanti kirim share lokasi pengirimannya di Palu 😊
- Angka di luar data: - · teks {{ }} mentah: tidak ada

### 7.3 iKiko — jalur WhatsApp, 3 pertanyaan

**1. lcd iphone 11 berapa kak**
- Data yang dikirim ke model: — iPhone 11 · - LCD Standar: Rp650.000 · - LCD Original Super: Rp970.000 · …(+2 baris)
- Jawaban: Halo Kak! Untuk penggantian LCD iPhone 11 di iKARAL, harganya sudah termasuk jasa pasang ya Kak. / Tersedia pilihan LCD Standar Rp650.000, LCD Original Super Rp970.000, dan LCD OLED Rp1.400.000. Biar lebih pasti dan teknisi bisa cek kondisi layarnya langsung, mampir ke store kami saja ya Kak.
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**2. kamera belakang iphone xr berapa gantinya**
- Data yang dikirim ke model: — iPhone XR · - Kamera Belakang: Rp800.000 · - Kamera Depan: Rp600.000 · …(+2 baris)
- Jawaban: Untuk kamera belakang iPhone XR, harganya Rp800.000 ya Kak. Itu sudah harga final termasuk part dan jasa pasang. / Kalau mau langsung dikerjakan, bisa datang ke store kami ya Kak. Biar teknisi kami cek dulu kondisi kameranya secara langsung. 😊
- Angka di luar data: - · teks {{ }} mentah: tidak ada

**3. service samsung a54 layar pecah berapa?**
- Data yang dikirim ke model: (kosong)
- Jawaban: Halo Kak! Untuk Samsung A54 yang layarnya pecah, saat ini datanya belum tersedia di daftar harga saya. / Boleh saya tahu kondisinya apakah masih bisa tampil atau sudah mati total? Sebaiknya segera dibawa ke store agar teknisi kami bisa cek langsung dan berikan penawaran harga terbaiknya ya kak.
- Angka di luar data: - · teks {{ }} mentah: tidak ada

### 7.4 Balasan IG live sejak SEND (04:07–05:56 UTC)

4 DM masuk: 2 dibalas otomatis (status sent, lolos penjaga harga), 2 sapaan "superseded" (tertimpa pesan yang lebih baru). Pesan keluar IG sebanyak 5: 2 balasan otomatis, 2 follow-up otomatis "masih di sana?", dan 1 pesan manual. Tidak ada teks {{ }} dan tidak ada kata "estimasi" di kelima pesan. Rincian di bagian 5.3.

### 7.5 Batas uji (jujur)

- Semua uji satu giliran (tanpa riwayat percakapan panjang).
- Nevra dan iKiko-WA diuji lewat fungsi produksi WhatsApp yang sama dengan tombol Uji di dashboard, memakai salinan database; bukan pesan WhatsApp sungguhan.
- Penjaga angka di alur pesan WhatsApp baru diuji logikanya (6 dari 6 skenario lulus), belum dengan pesan WhatsApp nyata.
- Data katalog POS untuk Nevra sering tidak cocok dengan pertanyaan (tempered glass iPhone 13 muncul sebagai glass iPhone 15; kabel Type-C muncul sebagai headset). Itu masalah data, bukan prompt.

## 8. Keputusan Kapten yang sudah dicatat

1. Nomor WA CS Manado/Tondano berakhiran 6188 (`wa.me/6282188866188`).
2. Garansi tidak ditulis di prompt; hanya disebut jika ditanya, sebagai "senjata menggoda" untuk meyakinkan; durasi mengikuti struk.
3. Tingkatan: Standar, Original Super, Original Premium.
4. Tanpa kata "estimasi": harga disebut sebagai harga terakhir; hindari adu harga dengan kompetitor dan beda harga dengan manusia.
5. Nego boleh, wajib natural, ada follow-up; diskon maksimal 5%.
6. Soal menjual rugi saat harga lokal turun adalah keputusan pemilik; tidak diberikan ke AI.
7. iKiko hanya tahu pricelist service (tidak boleh melihat master harga barang); iKiko dan Nevra saling mengalihkan; part Apple tidak dijual (hanya aksesori); pelanggan tidak perlu tahu harga part karena jasa service berisiko.
8. Alamat Manado dibiarkan tetap ada (sementara tutup karena renovasi).
9. Nomor berakhiran 1987 = pribadi Kapten, bukan pengirim agen (data chat dihapus). Nomor berakhiran 1988 = nomor agen untuk menghubungi Kapten saat darurat.
10. Link service.ikaral.id tidak diberikan ke agen sampai seluruh harga service diganti.
11. Harga service (2.000+ item) perlu diperbarui; rumus Android dari Kapten; API POS sedang diperbaiki Kapten.
12. Mode IG: DRAFT dulu, SEND setelah persetujuan Kapten (diberikan 04:05 UTC).
13. Alur Nevra: COD lewat ojol; share lokasi = pemicu struk; order masuk halaman Orderan dulu, jadi penjualan setelah ada pembayaran.
14. Dashboard tidak dikunci; diganti riwayat versi.
15. Memori pelanggan dan follow-up ditunda sebagai tugas berikutnya.

## 9. Yang masih dibutuhkan dari Kapten

1. **GO Langkah 5** (memori pelanggan dan follow-up), termasuk mengganti kalimat follow-up otomatis yang masih memakai kata "estimasi" dan jam 09:00–21:00.
2. **Izin perbaikan pencocok model tanpa kata "iPhone"** (perubahan kecil; butuh build dan restart).
3. Kapan harga di POS diperbarui (agen menyebut harga lama sampai itu).
4. LCD tingkat ke-3 saya sebut "OLED" (bukan "Original Premium"). Setuju?
5. Hapus juga 6 order dan baris pelanggan akun berakhiran 1987? (Saya hanya menghapus chat, memori, dan follow-up.)
6. Nomor 0821-9111-1757 tercatat WA "Palu 2" di fakta toko, tetapi di tabel perangkat dipakai perangkat Tondano/Manado. Mana yang benar?
7. Perangkat berakhiran 1988 (iphone 14 ci, Admin/Pusat) berstatus **disconnected**, sehingga jalur darurat lewat nomor itu mungkin tidak jalan.
8. Diskon hasil nego Nevra belum otomatis masuk ke struk order (belum diperiksa di kode ORDER).
9. Build memindahkan folder `.data` sementara sehingga marketing-bot crash. Mau diubah (bot tahan DB hilang sementara, atau build di folder salinan)? Butuh izin.
10. Satuan "+250" untuk Survei Harga Pasar (Rp250 atau Rp250.000).
11. Data dan izin untuk Tahap 3 (Katalog Premium Apple), serta sisa Tahap 2 setelah API POS siap.

## 10. Risiko dan catatan

- Harga POS masih harga lama; agen akan menyebutnya.
- Uji hanya satu giliran; penjaga angka WhatsApp belum teruji dengan pesan WhatsApp nyata. Saran: Kapten kirim satu pesan ke Nevra dan satu ke iKiko, lalu saya cek log dan jawabannya.
- Penjaga angka mengganti balasan iKiko dengan kalimat aman bila model menulis angka Rp baru, termasuk hasil nego. Ini disengaja.
- Perubahan kode belum di-commit git.
- Build memindahkan `.data` sekitar 1–3 menit. Service yang sudah berjalan tidak mencatat error DB; marketing-bot crash dan di-restart sendiri.
- IG mengirim follow-up generik "masih di sana?" memakai username IG (perilaku lama, masuk Langkah 5).
- Disk: `tmp/review-repos` sebesar 220 MB (hasil review repo GitHub) boleh dihapus.

## 11. Backup dan rollback

| Folder di `/root/backups` | Isi | Jam (UTC) |
|---|---|---|
| `marketing-audit-20261204-0119` | DB (db+wal+shm), kode, .next, env snapshot, data non-DB, SHA256 | 01:19 |
| `prompt-activate-20261204-0215` | Isi ai_agents sebelum prompt v6 | 02:15 |
| `code-fix-20261204-0220` | baileys-sockets.ts sebelum patch F2 | 02:20 |
| `ig-draft-202612040300` | Konfigurasi dan env IG sebelum mode draft | 03:00 |
| `delete-yanri-1987-202612040305` | Salinan DB utuh + baris yang dihapus (akun 1987) | 03:05 |
| `go-steps-code-20261204-0312` | File kode sebelum patch langkah 2–4, .env, next-before.tar | 03:12 |
| `prompt-v61-202612040328` | Baris prompt/pengetahuan sebelum v6.1 | 03:28 |
| `ig-send-202612040407` | Konfigurasi dan env IG sebelum SEND | 04:07 |

**Cara mengembalikan:**
- **Prompt/pengetahuan:** `node scripts/agent-versions.cjs list aia_ikiko_cs` lalu `restore <id>` (dari `/opt/marketing-ikaral`). Tidak perlu restart.
- **Mode IG ke draft:** dari `/opt/marketing-ikaral` jalankan `node /root/.openclaw/workspace-ikaral-web/prompts/v6/ig_draft_apply.cjs`, lalu restart `marketing-ig-autoreply` dan `marketing-ig-manado-autoreply`.
- **Kode:** salin file dari `go-steps-code-20261204-0312`, jalankan `npm run build`, lalu restart (perlu izin Kapten).
- **Akun 1987:** `ikaral-before.db` dan `rows-deleted.json` di folder `delete-yanri-1987-202612040305`.

## 12. Jejak restart (wajib dicatat)

Sumber: journal systemd. Semua perintah dijalankan oleh saya (Atlas) untuk memuat kode atau konfigurasi baru.

| Jam (UTC) | Service | Perintah | Alasan |
|---|---|---|---|
| 02:18:34 | marketing-ikaral | `systemctl restart marketing-ikaral.service` | Memuat build #1 (patch F2: order lama tidak masuk konteks) |
| 02:18:40 | marketing-ig-autoreply | `systemctl restart marketing-ig-autoreply.service` | Memuat konfigurasi/prompt terbaru mesin IG Palu |
| 03:01:15 | marketing-ig-autoreply, marketing-ig-manado-autoreply | `systemctl restart marketing-ig-autoreply.service marketing-ig-manado-autoreply.service` | Menerapkan mode DRAFT (perintah Kapten); perubahan env butuh restart |
| 03:23:04 | marketing-ikaral | `systemctl restart marketing-ikaral.service` | Memuat build #2 (harga POS, placeholder, riwayat versi) |
| 03:23:16 | kedua IG autoreply | `systemctl restart marketing-ig-autoreply.service marketing-ig-manado-autoreply.service` | Memuat patch IG tahap 2–3 (POS, placeholder, pencocok); tetap DRAFT |
| 03:33:16 | marketing-ikaral | `systemctl restart marketing-ikaral.service` | Memuat build #3 (route uji agen, helper, teks CS) |
| 03:33:29 | kedua IG autoreply | (perintah yang sama) | Memuat patch IG (nomor Manado, penyaring BOOKING) |
| 03:40:04 | marketing-ikaral | `systemctl restart marketing-ikaral.service` | Memuat build #4 (cache bersama, penjaga angka, blok data kosong) |
| 03:40:16 | kedua IG autoreply | (perintah yang sama) | Memuat patch IG (pointer harga, penutup netral kanal) |
| 04:07:58 | kedua IG autoreply | `systemctl restart marketing-ig-autoreply.service marketing-ig-manado-autoreply.service` | Menyalakan SEND setelah persetujuan Kapten |

Total: marketing-ikaral 4 kali, marketing-ig-autoreply 6 kali, marketing-ig-manado-autoreply 5 kali (15 restart).

**Bukan perintah saya:**
- **marketing-bot:** 9 kali start otomatis oleh systemd (`Restart=on-failure`, jeda 10 detik) pada 02:17:49, 02:18:20, 03:21:53, 03:22:24, 03:22:55, 03:31:27, 03:31:58, 03:39:09, 03:39:40. Sebabnya crash `unable to open database file` (`bot/bot.js:56`) karena script build memindahkan folder `.data` sementara. Jadi ini efek samping build saya, bukan restart misterius.
- **marketing-ig-bridge dan marketing-ig-manado-bridge:** tidak ada restart hari ini.
- Tidak ditemukan restart eksternal pada service marketing lainnya. Setelah 04:07 saya hanya menjalankan perintah baca-saja (`systemctl is-active`).
- Aturan "jangan restart service yang masih hidup" ditambahkan setelah pekerjaan ini selesai. Ke depan setiap restart saya minta izin dulu dan saya catat jam, perintah, dan alasannya.

## 13. Review 10 repo GitHub (permintaan Kapten)

| Repo | Isi | Relevansi untuk iKaral |
|---|---|---|
| playwright-mcp | Otomasi browser (Microsoft) | Tinggi — tes menu marketing dan screenshot |
| midscene | Tes UI memakai visi AI (MIT) | Sedang |
| stagehand | SDK browser AI | Sedang — survei harga; butuh API key LLM |
| kinocut | Edit video di atas FFmpeg | Tinggi untuk kompres video 480p (FFmpeg langsung juga cukup) |
| automa | Ekstensi browser no-code | Rendah |
| otopilot | Pembuat video pendek dari topik | Tidak relevan |
| awesome-openclaw-skills | Katalog 5.400+ skill komunitas | Referensi — skill komunitas belum diaudit, jangan dipasang langsung |
| awesome-openclaw-usecases | Kumpulan use case | Inspirasi |
| Awesome-MCP-Servers | Direktori server MCP | Referensi |
| anthropics/skills | Contoh skill resmi | Referensi — root repo tanpa file LICENSE, cek sebelum dipakai |

Hash 064f… yang dikirim Kapten ternyata key Serper (bukan commit). Hasil clone ada di `tmp/review-repos` (midscene hanya dibaca README-nya lewat API).

## 14. Kredensial

- Key POS agent CS dipasang di `/opt/marketing-ikaral/.env` (izin 600); key POS agent Sales hanya tersimpan (belum dipakai di kode). Key Serper dan token GitHub tersimpan di `secrets/` workspace (izin 600).
- Semua kredensial itu pernah muncul di chat. **Saran: rotasi setelah pekerjaan selesai.** Token GitHub memiliki scope penuh `repo`; pertimbangkan token fine-grained.
- Tidak ada nilai kredensial di laporan ini.

## 15. Langkah berikutnya (usulan urutan)

1. **Langkah 5:** memori pelanggan dan follow-up (`runFollowUpLoop`, `runSalesTieredFollowUp`, follow-up harga otomatis 3 tahap, reminder `thank_you`, `followUpPass` IG, ringkasan sesi IG, `customer_memories`). Termasuk mengganti kalimat "itu baru estimasi saya dari harga beberapa waktu lalu" dan jam 09:00–21:00.
2. Perbaiki pencocok model tanpa kata "iPhone" (temuan bagian 5.3).
3. Uji nyata: Kapten kirim 1 DM IG dan 1 pesan WhatsApp ke Nevra/iKiko; saya cek log dan jawaban.
4. Tahap 2: halaman Pengaturan (kolom API Key + Tes Koneksi) dan sinkron barang setelah API POS siap.
5. Tombol "Riwayat versi" di tampilan dashboard.
6. Sisa Tahap 1: tes tombol menu dengan browser (playwright-mcp).
7. Tahap 3–5 setelah ada data dan izin Kapten.
8. Commit git atas perubahan hari ini.

## Lampiran A — Lokasi berkas

- Laporan ini: `/root/.openclaw/workspace-ikaral-web/reports/LAPORAN-MARKETING-20261204.md` dan `/opt/marketing-ikaral/docs/LAPORAN-MARKETING-20261204.md`.
- Catatan kerja: `PROGRESS.md`, `AUDIT-MARKETING.md`, `memory/2026-12-04.md`, `memory/2026-12-04-go-steps-state.md` (semua di `/root/.openclaw/workspace-ikaral-web/`).
- Sumber prompt: `prompts/v61/`. Skrip penerapan, patch, dan uji: `prompts/v6/` (`apply_patches.cjs`, `ig_draft_apply.cjs`, `ig_send_apply.cjs`, `run_selftest_ikiko.cjs`, `harness_wa.cjs`, `test_guard_logic.cjs`, `test_restore_exact.cjs`). Hasil uji: `tests/`.
- Di aplikasi: `src/lib/pos-services.cjs`, `prompt-placeholders.cjs`, `agent-versions.cjs`, `scripts/agent-versions.cjs`, dan dua route `versions`.

## Lampiran B — Perintah penting (dari `/opt/marketing-ikaral`)

- Lihat riwayat: `node scripts/agent-versions.cjs list aia_ikiko_cs`
- Kembalikan versi: `node scripts/agent-versions.cjs restore <id>`
- Kembali ke draft IG: `node /root/.openclaw/workspace-ikaral-web/prompts/v6/ig_draft_apply.cjs` lalu restart dua service IG autoreply
- Uji iKiko (mesin IG, tidak mengirim): `node /root/.openclaw/workspace-ikaral-web/prompts/v6/run_selftest_ikiko.cjs`
- Uji Nevra dan iKiko-WA (DB salinan): `node /root/.openclaw/workspace-ikaral-web/prompts/v6/harness_wa.cjs`
