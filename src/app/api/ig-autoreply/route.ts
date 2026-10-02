import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { sendInstagramTextViaIGToken } from "@/lib/meta-api";
import { monitorEvent, clientIp } from "@/lib/monitor";

export const dynamic = "force-dynamic";

// ── AUTO-REPLY DM INSTAGRAM (uji) ──────────────────────────────────────────
// GET   /api/ig-autoreply            → { config, stats, rows }
// PATCH /api/ig-autoreply            → ubah config (mode/enabled/price_list/…)
// POST  /api/ig-autoreply            → aksi per baris: { id, action, text? }
//                                       action: send | save | reject
// Ledger diisi oleh service `marketing-ig-autoreply` (ig-autoreply.mjs).
// ───────────────────────────────────────────────────────────────────────────

const IG_DEVICE_ID = "dev_ig_applepalu";
const OUR_SENDER = "ikaral_appleservicepalu";

const DEFAULTS: Record<string, string> = {
  mode: "draft",
  enabled: "true",
  price_list: "",
  // 29 Sep 2026: fakta toko editable (owner) — anti-halusinasi (insiden draft "cabang Tadulako").
  store_facts:
    "Nama toko: iKARAL — servis Apple & Android, sparepart & aksesoris (Palu & Manado/Tondano).\nJam buka: Senin–Sabtu 09.45–22.00 WITA, Minggu 10.45–21.45 WITA.\nOutlet/cabang resmi (satu-satunya yang sah):\n1. PALU 1 — Jl. H. Hayun, Besusu Barat (sebelah Upnormal Cafe) — WA 0812-8500-0239\n2. PALU 2 — Jl. Tadulako No.37 (depan Toko Sentral) — WA 0821-9111-1757\n3. MANADO — Jl. Sam Ratulangi — WA 0821-8886-6288\n4. TONDANO — Jl. Sam Ratulangi No.245, Kembuan, Luaan, Tondano Timur, Minahasa, Sulawesi Utara\nAdmin Pusat: +62-821-5995-1988\nTidak ada outlet/cabang lain selain daftar di atas.",
  min_gap_sec: "300",
  max_per_hour: "60",
  window_hours: "24",
};

function ensureTables() {
  const db = getDb();
  db.exec(`CREATE TABLE IF NOT EXISTS ig_autoreply_config (key TEXT PRIMARY KEY, value TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS ig_autoreply (
    id TEXT PRIMARY KEY, conversation_id TEXT, in_message_id TEXT, customer TEXT,
    incoming TEXT, draft TEXT, status TEXT, error TEXT, model TEXT, mode TEXT,
    created_at TEXT, handled_at TEXT)`);
}

function readConfig(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare(`SELECT key, value FROM ig_autoreply_config`).all() as { key: string; value: string }[];
  const out = { ...DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function logAudit(actor: string, action: string, target: string, detail: string, ip: string) {
  try {
    const db = getDb();
    db.prepare(`INSERT INTO audit_logs (id, actor, action, target, detail, ip, created_at) VALUES (?,?,?,?,?,?,?)`)
      .run(`log_${Math.random().toString(36).slice(2, 10)}`, actor, action, target, detail, ip, new Date().toISOString());
  } catch {
    /* audit tidak boleh menggagalkan aksi */
  }
}

export async function GET(req: NextRequest) {
  initDb();
  ensureTables();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM ig_autoreply WHERE status != 'baseline' ORDER BY COALESCE(handled_at, created_at) DESC LIMIT 200`)
    .all() as Record<string, unknown>[];

  const counts = db
    .prepare(`SELECT status, COUNT(*) n FROM ig_autoreply WHERE status != 'baseline' GROUP BY status`)
    .all() as { status: string; n: number }[];
  const stats: Record<string, number> = { draft: 0, sent: 0, sent_manual: 0, skipped_handoff: 0, skipped_window: 0, skipped_gap: 0, superseded: 0, rejected: 0, error: 0 };
  for (const c of counts) stats[c.status] = c.n;

  const cfg = readConfig();
  // 29 Sep 2026: konfigurasi mesin (mode/kirim otomatis/daftar harga) hanya
  // dikirim ke OWNER. Admin cukup melihat antrean & riwayat.
  const isOwner = auth.role === "owner";
  return NextResponse.json({
    config: isOwner
      ? {
          mode: cfg.mode,
          enabled: cfg.enabled === "true",
          priceList: cfg.price_list,
          storeFacts: cfg.store_facts,
          minGapSec: Number(cfg.min_gap_sec),
          maxPerHour: Number(cfg.max_per_hour),
          windowHours: Number(cfg.window_hours),
        }
      : null,
    stats,
    rows,
  });
}

export async function PATCH(req: NextRequest) {
  initDb();
  ensureTables();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // 29 Sep 2026: ubah konfigurasi mesin balas otomatis = OWNER ONLY.
  if (auth.role !== "owner") {
    return NextResponse.json({ error: "Hanya owner yang boleh mengubah pengaturan mesin balas otomatis." }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as {
    mode?: string; enabled?: boolean; priceList?: string; storeFacts?: string; minGapSec?: number; maxPerHour?: number; windowHours?: number;
  } | null;
  if (!body) return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });

  const db = getDb();
  const put = db.prepare(`INSERT INTO ig_autoreply_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  if (body.mode !== undefined) {
    const m = body.mode === "send" ? "send" : "draft";
    put.run("mode", m);
    logAudit(auth.userId, "update", "ig-autoreply", `Mode balas otomatis → ${m}`, clientIp(req.headers));
  }
  if (body.enabled !== undefined) put.run("enabled", body.enabled ? "true" : "false");
  if (body.priceList !== undefined) put.run("price_list", String(body.priceList).slice(0, 20000));
  if (body.storeFacts !== undefined) put.run("store_facts", String(body.storeFacts).slice(0, 8000));
  if (body.minGapSec !== undefined) put.run("min_gap_sec", String(Math.max(0, Number(body.minGapSec) || 0)));
  if (body.maxPerHour !== undefined) put.run("max_per_hour", String(Math.max(1, Number(body.maxPerHour) || 60)));
  if (body.windowHours !== undefined) put.run("window_hours", String(Math.max(1, Number(body.windowHours) || 24)));

  return NextResponse.json({ ok: true, config: readConfig() });
}

export async function POST(req: NextRequest) {
  initDb();
  ensureTables();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { id?: string; action?: string; text?: string } | null;
  const id = String(body?.id ?? "");
  const action = String(body?.action ?? "");
  if (!id || !["send", "save", "reject"].includes(action)) {
    return NextResponse.json({ error: "id/action tidak valid" }, { status: 400 });
  }

  const db = getDb();
  const row = db.prepare(`SELECT * FROM ig_autoreply WHERE id = ?`).get(id) as
    | { id: string; conversation_id: string; customer: string; incoming: string; draft: string; status: string }
    | undefined;
  if (!row) return NextResponse.json({ error: "Draft tidak ditemukan" }, { status: 404 });

  const text = String(body?.text ?? row.draft ?? "").trim();
  const now = new Date().toISOString();

  if (action === "save") {
    db.prepare(`UPDATE ig_autoreply SET draft = ?, handled_at = ? WHERE id = ?`).run(text, now, id);
    return NextResponse.json({ ok: true, status: "draft" });
  }

  if (action === "reject") {
    db.prepare(`UPDATE ig_autoreply SET status = 'rejected', handled_at = ? WHERE id = ?`).run(now, id);
    logAudit(auth.userId, "auto_reply", "ig-autoreply", `Draft ditolak: ${row.customer}`, clientIp(req.headers));
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  // action === "send" → kirim ke Instagram (persetujuan manusia dari UI)
  if (!text) return NextResponse.json({ error: "Teks balasan kosong" }, { status: 400 });

  const cust = db
    .prepare(`SELECT c.wa AS wa FROM conversations conv JOIN customers c ON c.id = conv.customer_id WHERE conv.id = ?`)
    .get(row.conversation_id) as { wa?: string } | undefined;
  const igsid = String(cust?.wa ?? "").trim();
  if (!igsid) return NextResponse.json({ error: "IGSID pelanggan tidak ditemukan" }, { status: 400 });

  try {
    await sendInstagramTextViaIGToken(igsid, text);
  } catch (err) {
    db.prepare(`UPDATE ig_autoreply SET status = 'error', error = ?, handled_at = ? WHERE id = ?`)
      .run((err as Error).message.slice(0, 200), now, id);
    monitorEvent("ai_no_response", "Auto-reply IG gagal kirim", `@${row.customer}: ${(err as Error).message}`.slice(0, 160), { conversationId: row.conversation_id });
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }

  const mid = `msg_igauto_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  db.prepare(`INSERT INTO messages (id, conversation_id, direction, body, sender, kind, created_at, agent_id, device_id)
              VALUES (?, ?, 'out', ?, ?, 'text', ?, NULL, ?)`)
    .run(mid, row.conversation_id, text, OUR_SENDER, now, IG_DEVICE_ID);
  db.prepare(`UPDATE conversations SET last_message = ?, last_message_at = ?, unread = 0, status = 'replied' WHERE id = ?`)
    .run(text.slice(0, 200), now, row.conversation_id);
  db.prepare(`UPDATE ig_autoreply SET draft = ?, status = 'sent_manual', error = '', handled_at = ? WHERE id = ?`)
    .run(text, now, id);

  logAudit(auth.userId, "auto_reply", "ig-autoreply", `Balasan IG dikirim manual: @${row.customer}`, clientIp(req.headers));
  return NextResponse.json({ ok: true, status: "sent_manual" });
}
