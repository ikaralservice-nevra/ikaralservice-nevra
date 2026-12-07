"use strict";
/**
 * Pengisi placeholder {{NAMA}} untuk prompt agen (Nevra / iKiko) - dipakai jalur WA dan IG.
 * Aturan Kapten (4 Des 2026): teks {{...}} TIDAK BOLEH sampai ke model.
 *  - ada data            -> diganti data nyata
 *  - data kosong/tak dikenal -> kalimat aman (SAFE_EMPTY)
 */
const SAFE_EMPTY = "data belum tersedia, tawarkan cek ke admin";
const NEUTRAL = {
  RIWAYAT_SESI_AKTIF: "(riwayat percakapan ada pada pesan-pesan sebelumnya)",
  PESAN_PELANGGAN: "(pesan terakhir pelanggan ada pada giliran terakhir)",
};
const RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

function hasPlaceholder(text, name) {
  const n = String(name || "").replace(/[^A-Za-z0-9_]/g, "");
  return new RegExp("\\{\\{\\s*" + n + "\\s*\\}\\}").test(String(text || ""));
}

function fillPlaceholders(text, vars) {
  const v = vars || {};
  const filled = [];
  const emptied = [];
  let out = String(text == null ? "" : text).replace(RE, function (_m, raw) {
    const name = String(raw).toUpperCase();
    const val = v[name] != null ? String(v[name]).trim() : "";
    if (val) { filled.push(name); return val; }
    if (NEUTRAL[name]) { filled.push(name); return NEUTRAL[name]; }
    emptied.push(name);
    return SAFE_EMPTY;
  });
  if (/\{\{|\}\}/.test(out)) {
    out = out.replace(/\{\{[^{}]*\}\}/g, SAFE_EMPTY).replace(/\{\{|\}\}/g, "");
    emptied.push("(sisa)");
  }
  return { text: out, filled: filled, emptied: emptied };
}

module.exports = { SAFE_EMPTY, fillPlaceholders, hasPlaceholder };
