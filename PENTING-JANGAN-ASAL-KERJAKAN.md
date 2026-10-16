# APLIKASI INI MILIK KAPTEN — JANGAN ASAL-ASAL DIKERJAKAN

> ⚠️ **BACA DULU SEBELUM MENYENTUH APAPUN.** Aplikasi `marketing.ikaral.id` adalah sistem
> PRODUKSI milik Kapten (Yanri) — WA agent penjualan (Nevra), CS (iKiko), IG autoreply,
> kupon, stiker thermal, dan COD. Setiap perubahan harus presisi, ada backup, dan ada rollback.

## 0. STATUS APLIKASI: PRIORITAS — MAINTENANCE PUN JANGAN ASAL SENTUH

Aplikasi ini DITETAPKAN Kapten sebagai **prioritas tertinggi** dan **tidak boleh dikerjakan
asal-asal** — termasuk pekerjaan perawatan/maintenance sekalipun.

| Tindakan | Izin |
|---|---|
| Cek status/log/DB (read-only), pantau error | ✅ boleh tanpa izin |
| Restart service, build, deploy, ubah kode/config/DB | ❌ WAJIB izin Kapten + backup + rollback |
| "Maintenance ringan" (bersihkan cache, optimasi, dll) | ❌ WAJIB izin Kapten — jangan anggap remeh |
| Update dependensi/package | ❌ WAJIB izin Kapten (risiko breaking change) |
| Hapus data/pesan/device/order | ❌ WAJIB izin Kapten |
| Mengubah prompt/aturan agent (Nevra/iKiko) | ❌ WAJIB izin Kapten |

Prinsip: **jika menyentuh = mengubah = wajib izin Kapten terlebih dahulu.**
Deteksi masalah → analisa → lapor → tunggu perintah. Tidak ada inisiatif mengubah tanpa izin.

---

## 1. STATUS TERKUNCI (16 Okt 2026, oleh King — Agent)

- **Versi terkunci:** git tag `stable-20261016-1650` (commit `c44fc62`)
- **Status verifikasi saat dikunci:** SEMUA 200 OK
  - HTTP 200: marketing.ikaral.id, /login, /inbox, produk.ikaral.id
  - 4 service `active`: marketing-ikaral, marketing-ig-autoreply, marketing-ig-bridge, marketing-bot
  - 5 device WA/IG `connected` + `paired=1`
  - 0 error log (30 menit terakhir)
- **Kembalikan ke titik ini kapan pun:** `git checkout stable-20261016-1650` → build → start.

---

## 2. APA YANG DIKERJAKAN TERAKHIR (16 Okt 2026 — perintah Kapten)

**Masalah:** Agent sales Nevra diam 7 jam (15 Okt 03:16–10:33 UTC) — pesan customer
("Ada battrey oppo") tidak dibalas, order tidak jadi.

**Akar masalah (terbukti dari log + DB):**
1. Socket WA line Palu (`dev_y5nu73cw`) setengah-mati (*half-open*): masih menerima pesan
   dan berstatus `connected`, tapi setiap kirim menunggu ACK selamanya.
2. Build lama tidak punya timeout kirim → balasan menggantung abadi tanpa log error.
3. Reconnect otomatis tidak terpicu (mati diam-diam tanpa event `close`).
4. Tidak ada watchdog/catch-up → pesan menumpuk tanpa balasan.

**Perbaikan yang dipasang:**
| # | Perbaikan | Commit |
|---|-----------|--------|
| 1 | Timeout kirim WA 15 detik + paksa tutup socket half-open + auto-reconnect + alert Telegram | `556c5b8` (Thex, 15 Okt) |
| 2 | Watchdog `runUnrepliedCatchUp`: pesan masuk tanpa balasan >6 menit diproses ulang otomatis (maks 3x/pesan, jeda 6 mnt, maks 3 convo/tick, hanya device QR WA, hormati handoff/pause/jadwal) | `c44fc62` (King, 16 Okt) |
| 3 | Catch-up saat socket pulih: 8 detik setelah `connection open` → cek pesan terlewat di device tsb | `c44fc62` |
| 4 | Alamat tersimpan customer di-inject ke prompt + WAJIB konfirmasi ulang alamat saat repeat order (alamat baru dari customer menang) | `c44fc62` |

---

## 3. ATURAN WAJIB SEBELUM MENGUBAH APAPUN

1. **JANGAN** menyentuh file/folder aplikasi lain di VPS ini (marketing hanya `/opt/marketing-ikaral`).
2. **WAJIB backup** sebelum eksekusi:
   ```bash
   TS=$(date +%Y%m%d-%H%M%S); mkdir -p /root/backups/marketing-$TS
   cd /opt/marketing-ikaral
   tar czf /root/backups/marketing-$TS/code-pre.tar.gz --exclude=node_modules --exclude=.next --exclude=.data --exclude=.git .
   sqlite3 .data/ikaral.db ".backup '/root/backups/marketing-$TS/ikaral.db.pre'"
   ```
3. **Protokol build** (WAJIB urut — build memindahkan `.data` ke /tmp; kalau service jalan, data bercabang):
   ```bash
   systemctl stop marketing-ikaral marketing-ig-autoreply marketing-ig-bridge marketing-bot
   cd /opt/marketing-ikaral && npm run build
   systemctl start marketing-ikaral marketing-ig-autoreply marketing-ig-bridge marketing-bot
   ```
4. **Jangan hapus baris device** untuk mematikan AI — pakai Pause AI (`ai_paused`).
5. **Jangan simpan `*.bak` di `sites-enabled` nginx** — taruh di `/etc/nginx/backup-YYYYMMDD/`.
6. Setiap selesai: verifikasi (curl 200, service active, device connected, log 0 error) lalu lapor singkat ke Kapten.

---

## 4. ROLLBACK CEPAT

```bash
# Rollback kode fix King 16 Okt:
cd /opt/marketing-ikaral && git revert c44fc62
# (stop 4 service dulu) npm run build && start 4 service
# Atau kembali penuh ke titik stabil:
git checkout stable-20261016-1650 -- src/lib/baileys-sockets.ts
# Atau restore total dari backup:
#   /root/backups/marketing-nevra-fix-20261016-1640/ (code-pre.tar.gz + ikaral.db.pre)
```

---

## 5. CATATAN PENTING

- Kupon order, stiker thermal, form komplain, dan alur COD sudah terpasang dan diuji.
- Stok/omzet dipotong SEKALI saat order → `paid`. Jangan tambah deduct di jalur pembuatan order.
- Nota PDF butuh `node_modules/pdfkit/js/standard-fonts` di standalone — jangan hapus langkah copy di `scripts/copy-standalone-assets.cjs`.
- Nomor tes WA Nevra (Palu): 6281221200789 · iKiko: 6281285000239 · Admin: 6282159951988.
- Kalau ragu: **berhenti, lapor Kapten, tunggu perintah.** Sistem ini yang menopang penjualan toko.
