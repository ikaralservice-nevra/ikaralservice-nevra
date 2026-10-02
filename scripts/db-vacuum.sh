#!/bin/bash
# VACUUM mingguan DB marketing (menyusutkan file setelah cleanup)
DB=/opt/marketing-ikaral/.data/ikaral.db
LOG=/opt/marketing-ikaral/.data/db-cleanup.log
BEFORE=$(stat -c%s "$DB" 2>/dev/null || echo 0)
python3 - "$DB" << "PYEOF"
import sqlite3, sys
db=sqlite3.connect(sys.argv[1])
db.execute("PRAGMA busy_timeout=60000")
db.execute("VACUUM")
db.close()
print("vacuum ok")
PYEOF
AFTER=$(stat -c%s "$DB" 2>/dev/null || echo 0)
echo "[$(date -Is)] vacuum: ${BEFORE} -> ${AFTER} bytes" >> "$LOG"
