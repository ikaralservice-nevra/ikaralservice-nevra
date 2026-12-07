"use strict";
/**
 * Sumber tunggal harga SERVICE iKARAL = POS /api/v1/services (baca-saja, key agent CS).
 * Dipakai bersama jalur IG (ig-autoreply.mjs) dan WA (service-pricelist.ts).
 * Aturan Kapten (4 Des 2026): harga disebut sebagai harga final (tanpa kata estimasi);
 * tingkatan resmi Standar / Original Super / Original Premium; jangan sebut cabutan/copotan;
 * jangan bocorkan sumber/domain; pelanggan tidak perlu tahu harga part (hanya total service).
 */
const GRADE_LABEL = { standar: "Standar", "ori-super": "Original Super", "ori-premium": "Original Premium", oled: "OLED" };

function cleanPart(s) {
  return String(s || "").replace(/\s*\/\s*Cabutan/gi, "").replace(/\s{2,}/g, " ").trim();
}

function makeItem(o) {
  const category = String(o.category || "").trim();
  const part = cleanPart(o.part);
  const tier = String(o.tier || "");
  const tiered = (category === "LCD" || category === "Battery") && !!tier;
  const label = tiered ? (category === "Battery" ? "Baterai " : "LCD ") + tier : part;
  return {
    id: String(o.id || ""),
    modelSlug: String(o.modelSlug || ""),
    model: String(o.model || "").trim(),
    category: category,
    part: part,
    tier: tier,
    label: label,
    price: Math.round(Number(o.price) || 0),
    imageUrl: String(o.imageUrl || ""),
  };
}

function parseRow(row) {
  const id = String((row && row.id) || "");
  const seg = id.split("/");
  const name = String((row && row.name) || "");
  const k = name.lastIndexOf(" \u2014 ");
  const partRaw = k >= 0 ? name.slice(0, k) : name;
  const model = k >= 0 ? name.slice(k + 3) : "";
  const category = String((row && row.category) || "");
  const tiered = category === "LCD" || category === "Battery";
  const tier = tiered ? (GRADE_LABEL[String(seg[3] || "").toLowerCase()] || "") : "";
  return makeItem({ id: id, modelSlug: seg[0] || "", model: model, category: category, part: partRaw, tier: tier, price: row && row.price, imageUrl: row && row.image_url });
}

async function fetchPosServices(opts) {
  const o = opts || {};
  const base = String(o.base || process.env.POS_AGENT_API_URL || process.env.POS_API_URL || "http://127.0.0.1:7100").replace(/\/+$/, "");
  const key = String(o.key || process.env.POS_AGENT_CS_KEY || "").trim();
  if (!key) throw new Error("POS_AGENT_CS_KEY belum diisi");
  const per = 200;
  const out = [];
  for (let page = 1; page <= 40; page++) {
    const res = await fetch(base + "/api/v1/services?page=" + page + "&per_page=" + per, {
      headers: { "x-api-key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(o.timeoutMs || 15000),
    });
    if (!res.ok) throw new Error("POS services HTTP " + res.status);
    const j = await res.json();
    const rows = Array.isArray(j && j.data) ? j.data : [];
    for (let i = 0; i < rows.length; i++) {
      const it = parseRow(rows[i]);
      if (it.model && it.part && it.price > 0) out.push(it);
    }
    const total = Number(j && j.meta && j.meta.total) || 0;
    if (!rows.length || page * per >= total) break;
  }
  if (!out.length) throw new Error("POS services kosong");
  return out;
}

function toCompact(items) {
  return items.map(function (i) { return [i.id, i.model, i.category, i.part, i.tier, i.price]; });
}
function fromCompact(arr) {
  return (Array.isArray(arr) ? arr : []).map(function (r) {
    return makeItem({ id: r[0], modelSlug: String(r[0] || "").split("/")[0], model: r[1], category: r[2], part: r[3], tier: r[4], price: r[5] });
  });
}

/* ---------- pencocokan model dari teks pelanggan ---------- */
const DROP = new Set(["gen", "generation", "series", "inch", "inci", "the"]);
const SOFT_RE = [/^m\d$/, /^a\d{2}$/];

function uniq(a) { return Array.from(new Set(a)); }

function modelSpec(name) {
  let s = String(name || "").toLowerCase();
  const soft = new Set();
  s = s.replace(/(\d+(?:\.\d+)?)"/g, function (_m, n) { soft.add(n); return " " + n + " "; });
  s = s.replace(/\(([^)]*)\)/g, function (_m, inner) {
    String(inner).split(/[^a-z0-9.]+/).forEach(function (t) { if (t) soft.add(t); });
    return " ";
  });
  s = s.replace(/(\d)(st|nd|rd|th)\b/g, "$1");
  const alt = [];
  s = s.replace(/\b([a-z0-9]+)\/([a-z0-9]+)\b/g, function (_m, a, b) { alt.push([a, b]); return " "; });
  const toks = s.replace(/[^a-z0-9. ]/g, " ").split(/\s+/).filter(Boolean).filter(function (t) { return !DROP.has(t); });
  const hard = [];
  toks.forEach(function (t) {
    if (soft.has(t)) return;
    if (SOFT_RE.some(function (r) { return r.test(t); })) { soft.add(t); return; }
    hard.push(t);
  });
  if (hard[0] === "apple" && hard[1] === "watch") hard.shift();
  return { hard: uniq(hard), soft: Array.from(soft), alt: alt };
}

function norm(s) {
  return String(s || "").toLowerCase()
    .replace(/promax/g, "pro max")
    .replace(/iphone(?=\d)/g, "iphone ")
    .replace(/\b(?:ip|iph)\s*(\d{1,2}|x[rs]?|se)\b/g, "iphone $1")
    .replace(/(\d)(st|nd|rd|th)\b/g, "$1")
    .replace(/(\d)(pro|plus|mini|max|ultra|air)\b/g, "$1 $2")
    .replace(/[^a-z0-9. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function msgTokens(message) {
  return norm(message).split(" ").map(function (t) { return t.replace(/^\.+|\.+$/g, ""); }).filter(Boolean);
}

function scoreModel(spec, mt) {
  for (let i = 0; i < spec.hard.length; i++) if (!mt.has(spec.hard[i])) return null;
  for (let j = 0; j < spec.alt.length; j++) if (!(mt.has(spec.alt[j][0]) || mt.has(spec.alt[j][1]))) return null;
  let score = spec.hard.length + (spec.alt.length ? 0.5 : 0);
  let hit = 0;
  let miss = 0;
  spec.soft.forEach(function (t) { if (mt.has(t)) hit++; else miss++; });
  score += hit * 0.5 - miss * 0.1;
  return { score: score, softHit: hit };
}

function pickModels(items, message) {
  const specs = new Map();
  items.forEach(function (it) { if (it.model && !specs.has(it.model)) specs.set(it.model, modelSpec(it.model)); });
  const mt = new Set(msgTokens(message));
  if (!mt.size) return { kind: "none" };
  const cands = [];
  specs.forEach(function (spec, model) {
    const r = scoreModel(spec, mt);
    if (r) cands.push({ model: model, score: r.score, softHit: r.softHit });
  });
  if (!cands.length) return { kind: "none" };
  cands.sort(function (a, b) { return b.score - a.score; });
  const best = cands[0];
  const near = cands.filter(function (c) { return c.score >= best.score - 0.35; });
  if (best.softHit === 0 && near.length > 2) {
    return { kind: "ambiguous", names: near.slice(0, 8).map(function (c) { return c.model; }) };
  }
  const ties = cands.filter(function (c) { return c.score >= best.score - 0.001; });
  return { kind: "ok", models: ties.slice(0, 2).map(function (c) { return c.model; }) };
}

/* ---------- maksud part dari pesan ---------- */
const INTENTS = [
  { msg: /lcd|layar|screen|display|oled|touchscreen|pecah|retak|garis|blank/, item: /lcd|layar|oled/i },
  { msg: /baterai|battery|batre|batrey|boros|drop|kembung|health/, item: /baterai|battery/i },
  { msg: /kamera|camera|\bcam\b|lensa|webcam/, item: /kamera|cam|lensa/i },
  { msg: /speaker|suara|\bmic\b|microphone|buzzer/, item: /speaker|mic|buzzer/i },
  { msg: /charge|charging|\bcas\b|ngecas|colok|konektor|\bport\b|lubang|lightning|type.?c|usb/, item: /charging|port|on-off|volume|konektor|charger/i },
  { msg: /housing|casing|bodi|\bbody\b|backglass|back glass|kaca belakang|bezel|frame|\bnfc\b|wireless/, item: /housing|backglass|back glass|nfc|case/i },
  { msg: /face ?id|taptic|getar|ear speaker|true ?tone|antena|antenna|wifi|bluetooth|sensor|proximity|\bsim\b|home|touch ?id|crown|smart connector/, item: /face id|taptic|ear speaker|true tone|antenna|wifi|bluetooth|sensor|sim|home|touch id|crown|connector/i },
  { msg: /mati total|bootloop|bootlop|no power|\bboard\b|\bic\b|nand|water|kena air|cair|liquid|signal|sinyal|baseband|backlight|restore|mati/, item: /mati total|repair|restore|water damage|logicboard/i },
  { msg: /keyboard|trackpad|topcase|bottomcase|logic ?board|\bram\b|\bssd\b|\bfan\b|charger/, item: /keyboard|trackpad|topcase|bottomcase|logicboard|ram|ssd|fan|heatsink|charger/i },
];
function detectIntents(text) {
  const t = String(text || "").toLowerCase();
  return INTENTS.filter(function (x) { return x.msg.test(t); }).map(function (x) { return x.item; });
}

function rp(n) { return "Rp" + Math.round(n).toLocaleString("id-ID"); }

function defaultSel(it) {
  return it.category === "LCD" || it.category === "Battery" || /lcd|layar|oled|baterai|battery/i.test(it.part);
}

function buildPriceBlock(items, message, opts) {
  const o = opts || {};
  if (!Array.isArray(items) || !items.length) return "";
  const fb = (o.fallbackMessages || []).map(String);
  const tries = [String(message || "")].concat(fb);
  let pick = { kind: "none" };
  for (let i = 0; i < tries.length; i++) {
    if (!tries[i].trim()) continue;
    pick = pickModels(items, tries[i]);
    if (pick.kind !== "none") break;
  }
  if (pick.kind === "none") return "";
  if (pick.kind === "ambiguous") {
    return "MODEL BELUM SPESIFIK \u2014 tanyakan tipe/tahun/ukuran yang tepat sebelum menyebut harga. Pilihan yang ada: " + pick.names.join(" | ");
  }
  let intents = detectIntents(message);
  if (!intents.length) intents = detectIntents(fb.join(" "));
  const lines = ["DAFTAR HARGA SERVICE iKARAL (harga final, sudah termasuk part + jasa pasang; hanya angka di daftar ini yang boleh disebut):"];
  pick.models.forEach(function (model) {
    const rows = items.filter(function (i) { return i.model === model; });
    let sel = intents.length
      ? rows.filter(function (it) { return intents.some(function (re) { return re.test(it.category + " " + it.part); }); })
      : rows.filter(defaultSel);
    if (!sel.length) sel = rows.filter(defaultSel);
    if (!sel.length) sel = rows.slice(0, 8);
    lines.push("\u2014 " + model);
    const seen = new Set();
    let n = 0;
    sel.forEach(function (it) {
      const key = it.label + "|" + it.price;
      if (seen.has(key) || n >= 18) return;
      seen.add(key);
      n++;
      lines.push("- " + it.label + ": " + rp(it.price));
    });
    const shown = new Set(sel.map(function (it) { return it.id; }));
    const rest = rows.filter(function (it) { return !shown.has(it.id); });
    const cats = uniq(rows.map(function (it) { return it.category; }));
    const others = uniq(rest.map(function (it) { return cats.length > 1 ? it.category : it.label; })).slice(0, 12);
    if (others.length) {
      lines.push("(bagian lain tersedia untuk " + model + ": " + others.join(", ") + " \u2014 sebut harganya hanya setelah pelanggan menanyakan bagian itu)");
    }
  });
  return lines.join("\n");
}

module.exports = { GRADE_LABEL, makeItem, parseRow, fetchPosServices, toCompact, fromCompact, pickModels, buildPriceBlock, rp };
