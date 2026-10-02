#!/bin/bash
# iKARAL marketing — pembersihan otomatis tabel log DB (dipasang Thex 1 Okt 2026)
# Tabel yang dibersihkan (retensi): wa_connection_logs 7 hari · monitor_events 30 hari · ai_agent_logs 30 hari · ig_autoreply 30 hari · audit_logs 90 hari
DB=/opt/marketing-ikaral/.data/ikaral.db
LOG=/opt/marketing-ikaral/.data/db-cleanup.log
python3 - "$DB" << "PYEOF"
import sqlite3, sys, datetime
db=sqlite3.connect(sys.argv[1])
db.execute("PRAGMA busy_timeout=30000")
jobs={
 "wa_connection_logs":"7 days",
 "monitor_events":"30 days",
 "ai_agent_logs":"30 days",
 "ig_autoreply":"30 days",
 "audit_logs":"90 days",
}
out=[]
for t,ret in jobs.items():
    try:
        cur=db.execute(f"DELETE FROM {t} WHERE created_at < datetime(\"now\",\"-{ret}\")")
        out.append(f"{t}: -{cur.rowcount}")
        db.commit()
    except Exception as e:
        out.append(f"{t}: SKIP ({str(e)[:60]})")
# 2 Okt 2026 (Agent King): checkpoint WAL setelah pembersihan agar ikaral.db-wal
tidak membesar terus; TRUNCATE mengecilkan WAL ke nol bila tidak ada pembaca aktif.
try:
    db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    out.append("wal_checkpoint: ok")
except Exception as e:
    out.append(f"wal_checkpoint: SKIP ({str(e)[:60]})")
db.close()
print(" · ".join(out))
PYEOF
echo "[$(date -Is)] $0 done" >> "$LOG"
