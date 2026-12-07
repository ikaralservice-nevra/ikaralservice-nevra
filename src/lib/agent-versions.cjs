"use strict";
/**
 * Riwayat versi prompt/pengetahuan agen (permintaan Kapten 4 Des 2026):
 * setiap simpan dari dashboard -> isi LAMA otomatis tersimpan (tanggal + isi) dan bisa dikembalikan.
 * Kolom rahasia (*_enc / token / secret / password / api_key) TIDAK disimpan dan TIDAK ikut direstore.
 */
const SECRET_COL = /(_enc|token|secret|password|api_key)$/i;

function nowIso() { return new Date().toISOString(); }

function ensureTables(db) {
  db.exec([
    "CREATE TABLE IF NOT EXISTS ai_agent_versions (",
    "  id INTEGER PRIMARY KEY AUTOINCREMENT, agent_id TEXT NOT NULL, saved_at TEXT NOT NULL,",
    "  saved_by TEXT, source TEXT, note TEXT, snapshot TEXT NOT NULL);",
    "CREATE INDEX IF NOT EXISTS idx_ai_agent_versions_agent ON ai_agent_versions(agent_id, id DESC);",
    "CREATE TABLE IF NOT EXISTS agent_knowledge_versions (",
    "  id INTEGER PRIMARY KEY AUTOINCREMENT, knowledge_id TEXT NOT NULL, saved_at TEXT NOT NULL,",
    "  saved_by TEXT, source TEXT, note TEXT, action TEXT, snapshot TEXT NOT NULL);",
    "CREATE INDEX IF NOT EXISTS idx_agent_knowledge_versions_k ON agent_knowledge_versions(knowledge_id, id DESC);",
  ].join("\n"));
}

function cleanRow(row) {
  const o = {};
  Object.keys(row || {}).forEach(function (k) { if (!SECRET_COL.test(k)) o[k] = row[k]; });
  return o;
}

function snapshotAgent(db, agentId, meta) {
  const m = meta || {};
  ensureTables(db);
  const row = db.prepare("SELECT * FROM ai_agents WHERE id = ?").get(agentId);
  if (!row) return null;
  const r = db.prepare("INSERT INTO ai_agent_versions(agent_id, saved_at, saved_by, source, note, snapshot) VALUES (?,?,?,?,?,?)")
    .run(agentId, m.at || nowIso(), m.by || null, m.source || "dashboard", m.note || null, JSON.stringify(cleanRow(row)));
  return Number(r.lastInsertRowid);
}

function snapshotKnowledge(db, kid, meta) {
  const m = meta || {};
  ensureTables(db);
  const row = db.prepare("SELECT * FROM agent_knowledge WHERE id = ?").get(kid);
  if (!row) return null;
  const r = db.prepare("INSERT INTO agent_knowledge_versions(knowledge_id, saved_at, saved_by, source, note, action, snapshot) VALUES (?,?,?,?,?,?,?)")
    .run(kid, m.at || nowIso(), m.by || null, m.source || "dashboard", m.note || null, m.action || "update", JSON.stringify(cleanRow(row)));
  return Number(r.lastInsertRowid);
}

function listAgentVersions(db, agentId, limit) {
  ensureTables(db);
  const rows = db.prepare("SELECT id, agent_id, saved_at, saved_by, source, note, snapshot FROM ai_agent_versions WHERE agent_id = ? ORDER BY id DESC LIMIT ?")
    .all(agentId, Number(limit) || 30);
  return rows.map(function (r) {
    let s = {};
    try { s = JSON.parse(r.snapshot); } catch (e) { s = {}; }
    return { id: Number(r.id), agent_id: r.agent_id, saved_at: r.saved_at, saved_by: r.saved_by, source: r.source, note: r.note,
      base_prompt_chars: String(s.base_prompt || "").length, rules_chars: String(s.rules || "").length, knowledge_chars: String(s.knowledge || "").length };
  });
}

function listKnowledgeVersions(db, kid, limit) {
  ensureTables(db);
  const rows = db.prepare("SELECT id, knowledge_id, saved_at, saved_by, source, note, action, snapshot FROM agent_knowledge_versions WHERE knowledge_id = ? ORDER BY id DESC LIMIT ?")
    .all(kid, Number(limit) || 30);
  return rows.map(function (r) {
    let s = {};
    try { s = JSON.parse(r.snapshot); } catch (e) { s = {}; }
    return { id: Number(r.id), knowledge_id: r.knowledge_id, saved_at: r.saved_at, saved_by: r.saved_by, source: r.source, note: r.note, action: r.action, name: s.name || "", content_chars: String(s.content || "").length };
  });
}

function tableCols(db, table) {
  return db.prepare('pragma table_info("' + table + '")').all().map(function (c) { return c.name; });
}

function restoreAgentVersion(db, versionId, meta) {
  const m = meta || {};
  ensureTables(db);
  const v = db.prepare("SELECT * FROM ai_agent_versions WHERE id = ?").get(Number(versionId));
  if (!v) throw new Error("versi agen tidak ditemukan: " + versionId);
  const snap = JSON.parse(v.snapshot);
  const cols = tableCols(db, "ai_agents");
  const set = cols.filter(function (c) { return c in snap && c !== "id" && c !== "created_at" && !SECRET_COL.test(c); });
  const backup = snapshotAgent(db, v.agent_id, { by: m.by, source: "sebelum-restore", note: "otomatis sebelum restore versi #" + versionId });
  const vals = set.map(function (c) { return c === "updated_at" ? nowIso() : snap[c]; });
  const sql = "UPDATE ai_agents SET " + set.map(function (c) { return '"' + c + '" = ?'; }).join(", ") + " WHERE id = ?";
  const r = db.prepare(sql).run.apply(db.prepare(sql), vals.concat([v.agent_id]));
  return { restored_version: Number(versionId), agent_id: v.agent_id, backup_version: backup, columns: set.length, changes: Number(r.changes) };
}

function restoreKnowledgeVersion(db, versionId, meta) {
  const m = meta || {};
  ensureTables(db);
  const v = db.prepare("SELECT * FROM agent_knowledge_versions WHERE id = ?").get(Number(versionId));
  if (!v) throw new Error("versi pengetahuan tidak ditemukan: " + versionId);
  const snap = JSON.parse(v.snapshot);
  const cols = tableCols(db, "agent_knowledge");
  const exists = db.prepare("SELECT id FROM agent_knowledge WHERE id = ?").get(v.knowledge_id);
  let backup = null;
  if (exists) backup = snapshotKnowledge(db, v.knowledge_id, { by: m.by, source: "sebelum-restore", action: "update", note: "otomatis sebelum restore versi #" + versionId });
  if (exists) {
    const set = cols.filter(function (c) { return c in snap && c !== "id" && c !== "created_at"; });
    const vals = set.map(function (c) { return c === "updated_at" ? nowIso() : snap[c]; });
    const sql = "UPDATE agent_knowledge SET " + set.map(function (c) { return '"' + c + '" = ?'; }).join(", ") + " WHERE id = ?";
    const st = db.prepare(sql);
    st.run.apply(st, vals.concat([v.knowledge_id]));
    return { restored_version: Number(versionId), knowledge_id: v.knowledge_id, mode: "update", backup_version: backup };
  }
  const ins = cols.filter(function (c) { return c in snap; });
  const sql2 = "INSERT INTO agent_knowledge (" + ins.map(function (c) { return '"' + c + '"'; }).join(",") + ") VALUES (" + ins.map(function () { return "?"; }).join(",") + ")";
  const st2 = db.prepare(sql2);
  st2.run.apply(st2, ins.map(function (c) { return snap[c]; }));
  return { restored_version: Number(versionId), knowledge_id: v.knowledge_id, mode: "insert", backup_version: null };
}

module.exports = { ensureTables, snapshotAgent, snapshotKnowledge, listAgentVersions, listKnowledgeVersions, restoreAgentVersion, restoreKnowledgeVersion };
