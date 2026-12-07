# CATATAN PEKERJAAN — 07 Desember 2026 (Thex / Hate'X)
Semua perubahan atas perintah Kapten (sesi 07 Des 2026, 17:36–18:15 UTC).
Backup rollback: /root/.openclaw/workspace/backup/marketing-ikaral-20261207-175413/
(DB ikaral.db+WAL, code-src.tar.gz, git-head.txt, prompts/*.bak, master_items-EXPORT-20261207.csv)

## 1. PERUBAHAN KODE
1. **src/lib/service-pricelist.ts** — Sumber harga service DIPATENKAN ke master data
   produk.ikaral.id: fetch /api/v1/public/pricelist/APPLE + /pricelist/ANDROID
   (token PRODUK_SERVICE_API_TOKEN), mapping model/kategori/grade/**garansi**/harga/stok.
   Item tanpa harga dibuang (anti angka karangan). Fallback: POS /api/v1/services →
   API lama service.ikaral.id (sudah 404, tetap sebagai fallback terakhir).
   Sumber tercatat di audit log setiap konteks dibangun.
2. **src/app/api/service-pricelist/route.ts** — Guard sumber diperbaiki: sebelumnya
   justru memblokir produk.ikaral.id; sekarang HANYA produk.ikaral.id yang diizinkan
   (domain lain tetap diblokir). Halaman /service-pricelist & agent kini 1 sumber.
3. **src/lib/price-source-log.ts (BARU)** — Audit trail sumber harga per balasan AI
   (tabel price_source_logs, dibuat idempoten). Bila ada komplain "harga asal-asal",
   tinggal cek tabel ini: sumber, query, jumlah item.
4. **src/lib/baileys-sockets.ts** — Setiap DATA_KATALOG (katalog sales Nevra dari POS)
   dibangun, dicatat ke price_source_logs.
5. **src/app/gallery/page.tsx** — Panel "Master Barang POS" (daftar master data barang)
   DIHAPUS dari halaman Gallery, sesuai perintah Kapten.
6. **tests/service-price-source.test.cjs (BARU)** — Regression test: (a) kolom
   cost/margin/harga_modal tidak boleh ada di modul konteks agent; (b) halaman & agent
   memakai sumber yang sama (produk.ikaral.id); (c) uji live API pricelist + garansi.

## 2. PERUBAHAN DATABASE (semua punya backup/rollback)
7. **settings.ai_engine = 'agent'** — Agent gateway OpenClaw (mkt-sales / mkt-cs /
   mkt-complain) = PENANGAN UTAMA percakapan WA (Nevra/iKiko/ikpos), sesuai fitur
   yang Kapten bangun di sesi sebelumnya. Sistem AI API key (OpenAI/Gemini/DeepSeek)
   TIDAK dihapus: tetap aktif untuk media/vision/OCR, IG autoreply, dan fallback.
   Catatan: nilai sempat 'api' lalu dikembalikan ke 'agent' sesuai koreksi Kapten.
8. **ai_agents.base_prompt (Nevra / aia_mkn22deb)** — Ditambah blok
   "ALUR BELANJA COD IKARAL (PATEN)" 9 langkah (katalog → WA → chat AI → sharelok →
   nota/order + kupon → pilih ojol → ojol bayar di toko → antar → bayar ke ojol)
   + aturan area Sulut/Sulteng. Versi lama disimpan di tabel ai_agent_versions
   (source: paten-cod-20261207) dan file backup.
9. **master_items DIKOSONGKAN (10.703 baris)** — Perintah Kapten: hapus master data
   barang yang tampil di tombol Gallery. Sebelum dihapus: seluruh baris diarsipkan ke
   tabel master_items_archive_20261207 + diekspor CSV ke folder backup.
   Rollback: INSERT INTO master_items SELECT * FROM master_items_archive_20261207.

## 3. DATA AUDIT (read-only, di workspace)
- audit-harga-20261207/selisih-harga.csv — perbandingan harga products lokal vs POS
  live per cabang: dari 1.016 produk, hanya **3 selisih** (1 data tes + 1 baterai
  iPhone 15 Promax + duplikat data tes). Harga Nevra tetap dari POS (ATURAN-KATALOG-APPLE).

## 4. VERIFIKASI
- tests/service-price-source.test.cjs: LULUS (5.678 item pricelist, 1.575 model iPhone).
- Gateway agent mkt-sales: uji live LULUS (membalas "SIAP" via HTTP gateway).
- ai_agents: Nevra, ikiko, ikpos — semuanya aktif, TIDAK ada yang dihapus.

## 5. TAMBAHAN (18:20–18:40 UTC)
7b. **src/app/api/ai-agents/[id]/test/route.ts** — Tombol tes agent kini memakai
   resolveBrain (jalur SAMA dengan produksi: engine "agent" = gateway OpenClaw utama,
   provider API key = cadangan). Sebelumnya tombol tes selalu memanggil API provider
   langsung sehingga tidak mencerminkan balasan WA asli.
8b. **E2E TRANSAKSI LULUS** (audit-harga-20261207/E2E-TRANSAKSI-20261207.txt):
   - Otak sales (Nevra/gateway): kutip harga nyata Rp41.250 + info stok jujur.
   - Otak CS (iKiko/gateway): kutip LCD iPhone 13 Standar Rp970.000 / Ori Super
     Rp1.460.000 / OLED Rp2.160.000 (sumber master data service produk.ikaral.id).
   - Order INV-202612-00002 -> kupon order PNG -> push POS: SENT (ORD-20261208-0001).
   - Booking BKG-202612-0001 (antrian A-01) -> kupon booking PNG -> push POS: SENT (BKS-20261208-0001).
   - Transaksi uji sudah dibatalkan (baris tetap ada sebagai bukti).

## 6. TEMUAN YANG BUTUH TINDAKAN KAPTEN
- **3 API key provider AI MATI/tidak valid (semua 401):** DeepSeek ****fe34,
  OpenAI ****yS0A ("token invalidated"), Gemini ****rrWA ("API key not valid").
  Perlu diperbarui dari akun masing-masing lewat Settings → provider / tabel ai_providers.
  Dampak selama ini: WA tetap jalan (otak utama agent gateway), tapi fitur yang bergantung
  API key (vision foto/audio/PDF, fallback, tombol tes mode API) terganggu.
- Catatan: push order ke POS hanya menerima item dengan SKU POS (produk katalog POS
  selalu punya; order manual dashboard tanpa SKU di-skip dengan aman).
