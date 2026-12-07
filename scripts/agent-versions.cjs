#!/usr/bin/env node
/**
 * CLI riwayat versi agen. Contoh:
 *   node scripts/agent-versions.cjs list aia_ikiko_cs
 *   node scripts/agent-versions.cjs restore 12            (kembalikan prompt agen ke versi #12; kondisi sekarang disimpan dulu)
 *   node scripts/agent-versions.cjs klist kn_lokasi
 *   node scripts/agent-versions.cjs krestore 5
 */
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const V = require("../src/lib/agent-versions.cjs");
const DB = process.env.IKARAL_DB || path.join(__dirname, "..", ".data", "ikaral.db");
const db = new DatabaseSync(DB);
db.exec("PRAGMA busy_timeout = 10000;");
const cmd = process.argv[2];
const arg = process.argv[3];
function out(x) { console.log(JSON.stringify(x, null, 1)); }
if (cmd === "list" && arg) out(V.listAgentVersions(db, arg, 50));
else if (cmd === "klist" && arg) out(V.listKnowledgeVersions(db, arg, 50));
else if (cmd === "restore" && arg) out(V.restoreAgentVersion(db, arg, { by: "cli" }));
else if (cmd === "krestore" && arg) out(V.restoreKnowledgeVersion(db, arg, { by: "cli" }));
else { console.log("Pakai: list <agent_id> | restore <version_id> | klist <knowledge_id> | krestore <version_id>"); process.exit(1); }
db.close();
