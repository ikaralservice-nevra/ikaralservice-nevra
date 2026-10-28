import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso, logProductHistory } from "@/lib/db";
import { searchMarketPrice, locationForBranch } from "@/lib/serpapi";

export const dynamic = "force-dynamic";

/**
 * 28 Okt 2026 — SURVEY HARGA PASAR (Fase D, perintah Kapten).
 * GET  → daftar hasil survey + statistik antrean.
 * POST → aksi:
 *   { action:"enqueue", branch, count }  ambil N barang acak stok > 0 → antrean
 *   { action:"run", limit }              proses antrean via SerpAPI (per batch)
 *   { action:"apply", ids? }             terapkan harga pasar → master + cabang + histori
 *   { action:"clear" }                   kosongkan antrean (owner/admin)
 * Lokasi pencarian: Sulawesi Utara (Tondano/Manado) & Sulawesi Tengah (Palu).
 * Harga pasar = median hasil nyata; sumber dicatat; harga boleh di bawah modal.
 */

let running = false;

function branchLabel(cabang: string): string {
  const c = (cabang || "").toLowerCase();
  return c.includes("tondano") || c.includes("tdc") || c.includes("manado")
    ? "Tondano"
    : "Palu";
}

export async function GET(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, master_item_id, nama, cabang, harga_sekarang, harga_pasar, sumber,
              url, selisih_pct, status, error, created_at, processed_at
       FROM price_surveys ORDER BY id DESC LIMIT 500`
    )
    .all();
  const stats = db
    .prepare(
      `SELECT status, COUNT(*) AS c FROM price_surveys GROUP BY status`
    )
    .all() as { status: string; c: number }[];
  const statMap: Record<string, number> = {
    queued: 0,
    done: 0,
    failed: 0,
    applied: 0,
  };
  for (const s of stats) statMap[s.status] = s.c;
  return NextResponse.json({ rows, stats: statMap });
}

export async function POST(req: NextRequest) {
  initDb();
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as {
    action?: string;
    branch?: string;
    count?: number;
    limit?: number;
    ids?: number[];
  } | null;
  const action = String(body?.action ?? "");

  if (action === "enqueue") {
    const branch = String(body?.branch ?? "Tondano");
    const count = Math.min(250, Math.max(1, Number(body?.count ?? 250) || 250));
    const like = branch === "Palu" ? "%palu%" : "%tondano%";
    const like2 = branch === "Palu" ? "%palu%" : "%tdc%";
    const rows = db
      .prepare(
        `SELECT m.id, m.nama, m.cabang, m.harga_jual, m.harga_beli
         FROM master_items m
         WHERE m.stok > 0 AND (LOWER(m.cabang) LIKE ? OR LOWER(m.cabang) LIKE ?)
           AND m.id NOT IN (
             SELECT master_item_id FROM price_surveys WHERE status IN ('queued','done')
           )
         ORDER BY RANDOM() LIMIT ?`
      )
      .all(like, like2, count) as {
      id: string;
      nama: string;
      cabang: string;
      harga_jual: number;
      harga_beli: number;
    }[];
    const ins = db.prepare(
      `INSERT INTO price_surveys (master_item_id, nama, cabang, harga_sekarang, status, created_at)
       VALUES (?, ?, ?, ?, 'queued', ?)`
    );
    db.exec("BEGIN");
    try {
      for (const r of rows) {
        ins.run(r.id, r.nama, r.cabang, Number(r.harga_jual) || 0, nowIso());
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return NextResponse.json({ added: rows.length, branch });
  }

  if (action === "run") {
    if (running) {
      return NextResponse.json({ error: "Analisa sedang berjalan, tunggu selesai" }, { status: 409 });
    }
    running = true;
    try {
      const limit = Math.min(25, Math.max(1, Number(body?.limit ?? 10) || 10));
      const queue = db
        .prepare(`SELECT id, nama, cabang, harga_sekarang FROM price_surveys WHERE status = 'queued' ORDER BY id ASC LIMIT ?`)
        .all(limit) as {
        id: number;
        nama: string;
        cabang: string;
        harga_sekarang: number;
      }[];

      let done = 0;
      let failed = 0;
      for (const row of queue) {
        try {
          const market = await searchMarketPrice(row.nama, locationForBranch(row.cabang));
          const selisih =
            row.harga_sekarang > 0 && market.price
              ? ((market.price - row.harga_sekarang) / row.harga_sekarang) * 100
              : null;
          db.prepare(
            `UPDATE price_surveys
             SET harga_pasar = ?, sumber = ?, url = ?, hasil_json = ?, selisih_pct = ?,
                 status = ?, error = '', processed_at = ?
             WHERE id = ?`
          ).run(
            market.price,
            market.source,
            market.url,
            JSON.stringify({ samples: market.samples, count: market.count }),
            selisih == null ? null : Number(selisih.toFixed(1)),
            market.price ? "done" : "failed",
            nowIso(),
            row.id
          );
          if (market.price) done += 1;
          else failed += 1;
        } catch (e) {
          const msg = e instanceof Error ? e.message : "gagal";
          db.prepare(
            `UPDATE price_surveys SET status = 'failed', error = ?, processed_at = ? WHERE id = ?`
          ).run(msg, nowIso(), row.id);
          failed += 1;
        }
      }
      const remaining = (
        db.prepare(`SELECT COUNT(*) AS c FROM price_surveys WHERE status = 'queued'`).get() as {
          c: number;
        }
      ).c;
      return NextResponse.json({ processed: queue.length, done, failed, remaining });
    } finally {
      running = false;
    }
  }

  if (action === "apply") {
    const ids = Array.isArray(body?.ids) && body.ids.length ? body.ids : null;
    const rows = (
      ids
        ? db
            .prepare(
              `SELECT id, master_item_id, nama, cabang, harga_sekarang, harga_pasar, sumber
               FROM price_surveys WHERE status = 'done' AND id IN (${ids.map(() => "?").join(",")})`
            )
            .all(...ids)
        : db
            .prepare(
              `SELECT id, master_item_id, nama, cabang, harga_sekarang, harga_pasar, sumber
               FROM price_surveys WHERE status = 'done'`
            )
            .all()
    ) as {
      id: number;
      master_item_id: string;
      nama: string;
      cabang: string;
      harga_sekarang: number;
      harga_pasar: number;
      sumber: string;
    }[];

    const upMaster = db.prepare(`UPDATE master_items SET harga_jual = ? WHERE id = ?`);
    const upBranch = db.prepare(
      `UPDATE product_branch_prices SET price = ?, updated_at = ?
       WHERE product_id IN (SELECT product_id FROM gallery WHERE master_item_id = ? AND product_id IS NOT NULL)
         AND branch = ?`
    );
    const markApplied = db.prepare(`UPDATE price_surveys SET status = 'applied' WHERE id = ?`);

    db.exec("BEGIN");
    try {
      let applied = 0;
      for (const r of rows) {
        const label = branchLabel(r.cabang);
        upMaster.run(r.harga_pasar, r.master_item_id);
        upBranch.run(r.harga_pasar, nowIso(), r.master_item_id, label);
        // Histori: master + produk terkait (icon mata).
        const productIds = db
          .prepare(
            `SELECT product_id FROM gallery WHERE master_item_id = ? AND product_id IS NOT NULL`
          )
          .all(r.master_item_id) as { product_id: string }[];
        logProductHistory([
          {
            masterItemId: r.master_item_id,
            productId: productIds[0]?.product_id ?? null,
            field: `price_survey:${label}`,
            oldValue: r.harga_sekarang,
            newValue: r.harga_pasar,
            source: `survey_harga${r.sumber ? ` (${r.sumber})` : ""}`,
            actor: auth.userId,
          },
        ]);
        markApplied.run(r.id);
        applied += 1;
      }
      db.exec("COMMIT");
      return NextResponse.json({ applied });
    } catch (e) {
      db.exec("ROLLBACK");
      return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
  }

  if (action === "clear") {
    const res = db.prepare(`DELETE FROM price_surveys`).run();
    return NextResponse.json({ cleared: res.changes });
  }

  return NextResponse.json({ error: "Aksi tidak dikenal" }, { status: 400 });
}
