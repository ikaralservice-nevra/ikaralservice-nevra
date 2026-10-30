import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import { compressBase64Image } from "@/lib/image";
import fs from "node:fs";
import path from "node:path";
import type { GalleryPhoto } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Folder file galeri (video/audio/dokumen). Sama dengan WorkingDirectory service. */
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), "public", "uploads");

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function nowIsoFmt() {
  return nowIso(0, new Date().getHours(), new Date().getMinutes());
}

function extFromType(type: string): string {
  const m: Record<string, string> = {
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/wav": ".wav",
    "audio/ogg": ".ogg",
    "application/pdf": ".pdf",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/zip": ".zip",
  };
  return m[type] || ".bin";
}

/** Sinkronkan foto produk (products.image) yang belum ada di galeri → masukkan (dengan watermark). */
async function hydrateProductPhotos(db: ReturnType<typeof getDb>) {
  const rows = db
    .prepare(`SELECT id, name, image FROM products WHERE image IS NOT NULL AND image != ''`)
    .all() as { id: string; name: string; image: string }[];

  for (const p of rows) {
    const exists = db.prepare(`SELECT id FROM gallery WHERE product_id = ? LIMIT 1`).get(p.id);
    if (exists) continue;
    try {
      const full = await compressBase64Image(p.image, { watermark: true });
      db.prepare(
        `INSERT INTO gallery (id, product_id, name, caption, data, thumb, media_type, width, height, size_bytes, original_bytes, source, created_at)
         VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 'product', ?)`
      ).run(
        uid("gal"),
        p.id,
        p.name,
        full.buffer.toString("base64"),
        full.thumbBuffer.toString("base64"),
        full.mediaType,
        full.width,
        full.height,
        full.sizeBytes,
        full.originalBytes,
        nowIsoFmt()
      );
    } catch {
      /* gambar rusak — lewati */
    }
  }
}

function mapGalleryRow(r: Record<string, unknown>): GalleryPhoto {
  return {
    id: String(r.id),
    productId: r.product_id ? String(r.product_id) : null,
    productName: r.product_name ? String(r.product_name) : null,
    name: String(r.name ?? ""),
    caption: String(r.caption ?? ""),
    thumb: String(r.thumb ?? ""),
    mediaType: String(r.media_type ?? "image/webp"),
    width: Number(r.width ?? 0),
    height: Number(r.height ?? 0),
    sizeBytes: Number(r.size_bytes ?? 0),
    originalBytes: Number(r.original_bytes ?? 0),
    source: String(r.source ?? "upload"),
    fileName: String(r.file_name ?? ""),
    filePath: String(r.file_path ?? ""),
    createdAt: String(r.created_at ?? ""),
    aiName: String(r.ai_name ?? ""),
    aiBrand: String(r.ai_brand ?? ""),
    aiCategory: String(r.ai_category ?? ""),
    aiKeyText: String(r.ai_key_text ?? ""),
    aiConfidence: Number(r.ai_confidence ?? 0),
    aiModel: String(r.ai_model ?? ""),
    aiSource: String(r.ai_source ?? ""),
    reviewStatus: String(r.review_status ?? ""),
    masterItemId: String(r.master_item_id ?? ""),
    masterScore: Number(r.master_score ?? 0),
    masterBranch: String(r.master_branch ?? ""),
  };
}

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  await hydrateProductPhotos(db);
  const includePublished =
    new URL(req.url).searchParams.get("includePublished") === "1";
  const rows = db
    .prepare(
      `SELECT g.*, p.name AS product_name
       FROM gallery g
       LEFT JOIN products p ON p.id = g.product_id
       ${includePublished ? "" : "WHERE (g.product_id IS NULL OR g.product_id = '')"}
       ORDER BY g.created_at DESC`
    )
    .all() as Record<string, unknown>[];
  return NextResponse.json({ photos: rows.map(mapGalleryRow) });
}

export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();

  const contentType = req.headers.get("content-type") || "";

  // ── Mode multipart: unggah file apa pun (foto/video/audio/dokumen) ──
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return NextResponse.json({ error: "File wajib dikirim" }, { status: 400 });
    }
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const created: GalleryPhoto[] = [];
    const caption = String(
      (form.get("caption") as FormDataEntryValue | null) ?? ""
    ).trim();

    for (const file of files) {
      const buf = Buffer.from(await file.arrayBuffer());
      const type = file.type || "application/octet-stream";
      const name = file.name || `File ${new Date().toLocaleString("id-ID")}`;

      if (type.startsWith("image/")) {
        // Foto → kompres + watermark, simpan base64 (kecil).
        const full = await compressBase64Image(buf.toString("base64"), { watermark: true });
        const id = uid("gal");
        db.prepare(
          `INSERT INTO gallery (id, product_id, name, caption, data, thumb, media_type, width, height, size_bytes, original_bytes, source, created_at)
           VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upload', ?)`
        ).run(
          id,
          name,
          caption,
          full.buffer.toString("base64"),
          full.thumbBuffer.toString("base64"),
          full.mediaType,
          full.width,
          full.height,
          full.sizeBytes,
          full.originalBytes,
          nowIsoFmt()
        );
        const row = db.prepare(`SELECT g.*, NULL AS product_name FROM gallery g WHERE g.id = ?`).get(id) as Record<string, unknown>;
        created.push(mapGalleryRow(row));
      } else {
        // Video/audio/dokumen → simpan file ke disk.
        const safeBase = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
        const ext = path.extname(safeBase) || extFromType(type);
        const fname = `${uid("med")}${ext}`;
        const relPath = `uploads/${fname}`;
        const absPath = path.join(UPLOAD_DIR, fname);
        fs.writeFileSync(absPath, buf);
        const id = uid("gal");
        db.prepare(
          `INSERT INTO gallery (id, product_id, name, caption, data, thumb, media_type, width, height, size_bytes, original_bytes, source, file_name, file_path, created_at)
           VALUES (?, NULL, ?, ?, '', '', ?, 0, 0, ?, ?, 'upload', ?, ?, ?)`
        ).run(
          id,
          safeBase || name,
          caption,
          type,
          buf.length,
          buf.length,
          name,
          relPath,
          nowIsoFmt()
        );
        const row = db.prepare(`SELECT g.*, NULL AS product_name FROM gallery g WHERE g.id = ?`).get(id) as Record<string, unknown>;
        created.push(mapGalleryRow(row));
      }
    }
    return NextResponse.json({ photos: created });
  }

  // ── Mode JSON lama: unggah foto base64 (tetap didukung utk kompatibilitas) ──
  const body = (await req.json().catch(() => null)) as
    | { images?: { data: string; mediaType: string }[]; caption?: string; source?: string }
    | null;

  if (!body || !Array.isArray(body.images) || body.images.length === 0) {
    return NextResponse.json({ error: "Foto wajib dikirim" }, { status: 400 });
  }
  const images = body.images.filter((i) => i && i.data);
  if (images.length === 0) {
    return NextResponse.json({ error: "Data foto kosong" }, { status: 400 });
  }

  const caption = body.caption?.trim() ?? "";
  const source = body.source === "product" ? "product" : "upload";
  const createdPhotos: GalleryPhoto[] = [];

  for (const img of images) {
    const full = await compressBase64Image(img.data, { watermark: true });
    const id = uid("gal");
    const name = `Foto ${new Date().toLocaleString("id-ID")}`;
    db.prepare(
      `INSERT INTO gallery (id, product_id, name, caption, data, thumb, media_type, width, height, size_bytes, original_bytes, source, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      caption,
      full.buffer.toString("base64"),
      full.thumbBuffer.toString("base64"),
      full.mediaType,
      full.width,
      full.height,
      full.sizeBytes,
      full.originalBytes,
      source,
      nowIsoFmt()
    );
    const row = db.prepare(`SELECT g.*, NULL AS product_name FROM gallery g WHERE g.id = ?`).get(id) as Record<string, unknown>;
    createdPhotos.push(mapGalleryRow(row));
  }

  return NextResponse.json({ photos: createdPhotos });
}
