import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapConversation } from "@/lib/mappers";
import type { DeviceFilter } from "@/lib/types";

export const dynamic = "force-dynamic";

const BASE_SELECT = `
  SELECT conv.*, d.name AS device_name, d.number AS device_number, d.store AS device_store,
         d.connection_type AS device_connection_type,
         c.name AS customer_name, c.phone AS phone, c.wa AS wa,
         ls.score AS lead_score
  FROM conversations conv
  JOIN customers c ON c.id = conv.customer_id
  LEFT JOIN devices d ON d.id = conv.device_id
  LEFT JOIN lead_scores ls ON ls.customer_id = c.id
`;

type Row = Record<string, unknown>;

function buildWhere(q: string, status: string, device: string): { sql: string; params: (string | number)[] } {
  const clauses: string[] = ["1=1"];
  const params: (string | number)[] = [];

  if (q) {
    clauses.push(`(c.name LIKE ? OR c.phone LIKE ? OR conv.last_message LIKE ?)`);
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (status) {
    clauses.push(`conv.status = ?`);
    params.push(status);
  }
  if (device && device !== "all") {
    if (device === "other") {
      // Device yang sudah tidak ada lagi di tabel devices (yatim) — jangan hilang.
      clauses.push(`(conv.device_id IS NULL OR conv.device_id NOT IN (SELECT id FROM devices))`);
    } else {
      clauses.push(`conv.device_id = ?`);
      params.push(device);
    }
  }
  return { sql: clauses.join(" AND "), params };
}

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const status = searchParams.get("status")?.trim() ?? "";
  const device = searchParams.get("device")?.trim() ?? "all";

  // List percakapan sesuai filter (q + status + device).
  const listFilter = buildWhere(q, status, device);
  const listRows = db
    .prepare(`${BASE_SELECT} WHERE ${listFilter.sql} ORDER BY conv.last_message_at DESC`)
    .all(...listFilter.params) as Row[];
  const conversations = listRows.map(mapConversation);

  // Opsi filter per nomor (dihitung dari q + status saja, biar dropdown stabil saat saring per device).
  const optsFilter = buildWhere(q, status, "all");
  const optRows = db
    .prepare(`${BASE_SELECT} WHERE ${optsFilter.sql} ORDER BY conv.last_message_at DESC`)
    .all(...optsFilter.params) as Row[];

  const buckets = new Map<string, DeviceFilter>();
  let otherCount = 0;
  for (const r of optRows) {
    const did = r.device_id ? String(r.device_id) : "";
    if (!did) {
      otherCount++;
      continue;
    }
    const dname = r.device_name ? String(r.device_name) : "";
    if (!dname) {
      // Device yatim (tidak ada di tabel devices) → kelompok "Lainnya".
      otherCount++;
      continue;
    }
    const key = did;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        id: key,
        name: dname,
        number: r.device_number ? String(r.device_number) : null,
        store: r.device_store ? String(r.device_store) : null,
        channel: r.device_connection_type ? String(r.device_connection_type) : null,
        count: 0,
      };
      buckets.set(key, bucket);
    }
    bucket.count++;
  }

  const deviceFilters: DeviceFilter[] = [
    { id: "all", name: "Semua", number: null, store: null, count: optRows.length },
    ...[...buckets.values()].sort((a, b) => b.count - a.count),
  ];
  if (otherCount > 0) {
    deviceFilters.push({ id: "other", name: "Lainnya", number: null, store: null, count: otherCount });
  }

  return NextResponse.json({ conversations, deviceFilters });
}
