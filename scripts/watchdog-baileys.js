#!/usr/bin/env node
// watchdog-baileys.js — Antisipasi update Meta (WA) sebelum memutus semua agent.
// Cek: (1) versi Baileys terpasang vs npm latest, (2) "Connection Failure" berulang.
// Kalau ada masalah → tulis monitor_events → bot Telegram kirim ke Kapten.
const { DatabaseSync } = require('node:sqlite');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const DB = '/opt/marketing-ikaral/.data/ikaral.db';
const STATE = '/opt/marketing-ikaral/.data/watchdog-baileys.state.json';
const THRESHOLD_CONN_FAIL = 10; // dalam 15 menit terakhir

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; }
}
function saveState(s) { try { fs.writeFileSync(STATE, JSON.stringify(s)); } catch {} }

function alert(type, title, detail) {
  try {
    const db = new DatabaseSync(DB);
    db.prepare(`INSERT INTO monitor_events (id, type, title, detail, payload, created_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, NULL)`)
      .run('mev_' + Math.random().toString(36).slice(2, 10), type, title, detail, '{}', new Date().toISOString());
    db.close();
    console.log('[watchdog] alert dikirim:', title);
  } catch (e) {
    console.error('[watchdog] gagal tulis monitor_events:', e.message);
  }
}

// 1) Cek versi Baileys
function installedVersion() {
  try {
    const p = require('/opt/marketing-ikaral/node_modules/@whiskeysockets/baileys/package.json');
    return p.version;
  } catch { return null; }
}
function latestVersion() {
  const r = spawnSync('npm', ['view', '@whiskeysockets/baileys', 'version'], { encoding: 'utf8', timeout: 20000 });
  return r.status === 0 ? r.stdout.trim() : null;
}

// 2) Hitung Connection Failure 15 menit terakhir
function connFailures() {
  const r = spawnSync('journalctl', ['-u', 'marketing-ikaral', '--no-pager', '--since', '15 min ago'], { encoding: 'utf8', timeout: 15000 });
  if (r.status !== 0) return 0;
  const lines = r.stdout.split('\n');
  let c = 0;
  for (const l of lines) { if (l.includes('Connection Failure')) c++; }
  return c;
}

const st = loadState();
const inst = installedVersion();
const latest = latestVersion();

// Versi baru tersedia?
if (latest && inst && latest !== inst) {
  if (st.alertedVersion !== latest) {
    alert('device_offline',
      '⚠️ Update Baileys tersedia — antisipasi Meta update',
      'Versi terpasang ' + inst + ' → tersedia ' + latest + '. Segera update sebelum Meta memutus semua WA agent.');
    st.alertedVersion = latest;
    saveState(st);
  }
} else if (latest && inst && latest === inst) {
  if (st.alertedVersion) { delete st.alertedVersion; saveState(st); }
}

// Connection Failure berulang?
const cf = connFailures();
if (cf >= THRESHOLD_CONN_FAIL) {
  const key = 'cf_' + new Date().toISOString().slice(0, 16); // per menit
  if (st.lastCfAlert !== key) {
    alert('device_offline',
      '🔴 WA agent: Connection Failure berulang (' + cf + 'x/15mnt)',
      'Kemungkinan Meta update versi. Cek device WA di Pengaturan → Devices. Baileys terpasang: ' + inst + ', latest: ' + latest + '.');
    st.lastCfAlert = key;
    saveState(st);
  }
}

console.log('[watchdog] inst=' + inst + ' latest=' + latest + ' connFail=' + cf);
