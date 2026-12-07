# Catatan Sesi 7 Des 2026 — Thex (Hate'X)

## Yang dikerjakan
- Mode Agent AI DIAKTIFKAN: settings.ai_engine = "agent". Toggle Settings → Mesin AI berfungsi dua arah (API / Agent).
- Clone SEMUA prompt ai_agents (aia_mkn22deb=Nevra, aia_ikiko_cs=iKiko, aia_ikpos=ikpos) → AGENTS.md 3 agent OpenClaw: mkt-sales / mkt-cs / mkt-complain.

## Status sekarang
- WA auto-reply memakai agent OpenClaw (resolveBrain → openclaw/mkt-*).
- Mode API tetap tersedia sebagai cadangan: vision_provider=gemini (gemini-3.5-flash-lite), text_provider=deepseek (deepseek-v4-flash).

## Perhatian penting
- Placeholder DATA_KATALOG / DAFTAR_HARGA_SERVICE / STATUS_ORDER diisi otomatis oleh aplikasi saat memanggil agent. Agent dilarang mengarang data.
- Follow-up terjadwal adalah jalur SISTEM aplikasi (bukan agent); agent hanya follow-up dalam percakapan.
