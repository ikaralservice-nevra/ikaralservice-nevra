import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { RUNTIME_DATA_DIR } from "@/lib/runtime-paths";
import {
  readProfile,
  saveProfile,
  listKnowledgeMeta,
  listPriceItems,
} from "@/lib/agent-brain";

// DAPUR AGENT AI (29 Sep 2026, perintah Kapten) — OWNER ONLY.
// Halaman training agent: karakter, pengetahuan, sumber harga, status mesin.
export const dynamic = "force-dynamic";

function guardOwner(req: NextRequest): { ok: true } | { ok: false; res: NextResponse } {
  const auth = requireAuth(req);
  if (!auth) return { ok: false, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (auth.role !== "owner") {
    return { ok: false, res: NextResponse.json({ error: "Hanya owner yang boleh mengelola training agent." }, { status: 403 }) };
  }
  return { ok: true };
}

function tailFile(p: string, lines = 3): { text: string; modified: string } {
  try {
    const st = fs.statSync(p);
    const content = fs.readFileSync(p, "utf8").trimEnd().split("\n");
    return { text: content.slice(-lines).join("\n"), modified: st.mtime.toISOString() };
  } catch {
    return { text: "", modified: "" };
  }
}

function machineConfig() {
  const db = getDb();
  db.exec(`CREATE TABLE IF NOT EXISTS ig_autoreply_config (key TEXT PRIMARY KEY, value TEXT)`);
  const rows = db.prepare(`SELECT key, value FROM ig_autoreply_config`).all() as { key: string; value: string }[];
  const o: Record<string, string> = {};
  for (const r of rows) o[r.key] = r.value;
  return {
    enabled: (o.enabled ?? "true") === "true",
    mode: o.mode === "send" ? "send" : "draft",
    minGapSec: Number(o.min_gap_sec || 300),
    maxPerHour: Number(o.max_per_hour || 60),
    windowHours: Number(o.window_hours || 24),
  };
}

export async function GET(req: NextRequest) {
  initDb();
  const g = guardOwner(req);
  if (!g.ok) return g.res;

  const db = getDb();
  let stats: Record<string, number> = {};
  try {
    const rows = db
      .prepare(`SELECT status, COUNT(*) n FROM ig_autoreply WHERE status != 'baseline' GROUP BY status`)
      .all() as { status: string; n: number }[];
    for (const r of rows) stats[r.status] = r.n;
  } catch {
    stats = {};
  }

  const dataDir = RUNTIME_DATA_DIR;
  return NextResponse.json({
    profile: readProfile(),
    knowledge: listKnowledgeMeta(),
    priceItems: listPriceItems(),
    machine: machineConfig(),
    stats,
    logs: {
      autoreply: tailFile(path.join(dataDir, "ig-autoreply.log"), 3),
      bridge: tailFile(path.join(dataDir, "ig-bridge.log"), 2),
    },
    now: new Date().toISOString(),
  });
}

export async function PATCH(req: NextRequest) {
  initDb();
  const g = guardOwner(req);
  if (!g.ok) return g.res;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });

  // Machine config terpisah (enabled/mode) → ditulis ke ig_autoreply_config.
  const patch: Record<string, unknown> = { ...body };
  const machine: Record<string, string> = {};
  if (body.machine && typeof body.machine === "object") {
    const m = body.machine as Record<string, unknown>;
    if (m.enabled !== undefined) machine.enabled = m.enabled ? "true" : "false";
    if (m.mode !== undefined) machine.mode = m.mode === "send" ? "send" : "draft";
    if (m.minGapSec !== undefined) machine.min_gap_sec = String(Math.max(0, Number(m.minGapSec) || 300));
    if (m.maxPerHour !== undefined) machine.max_per_hour = String(Math.max(1, Number(m.maxPerHour) || 60));
    if (m.windowHours !== undefined) machine.window_hours = String(Math.max(1, Number(m.windowHours) || 24));
  }
  delete patch.machine;

  const profile = saveProfile(patch);

  if (Object.keys(machine).length) {
    const db = getDb();
    db.exec(`CREATE TABLE IF NOT EXISTS ig_autoreply_config (key TEXT PRIMARY KEY, value TEXT)`);
    const put = db.prepare(
      `INSERT INTO ig_autoreply_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    );
    for (const [k, v] of Object.entries(machine)) put.run(k, v);
  }

  return NextResponse.json({ ok: true, profile, machine: machineConfig() });
}
