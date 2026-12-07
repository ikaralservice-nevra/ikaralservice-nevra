import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { addKnowledge, deleteKnowledge, listKnowledge, listKnowledgeMeta, ocrImage, toggleKnowledge } from "@/lib/agent-brain";

// 4 Des 2026 (perintah Kapten): perubahan/hapus dokumen -> isi lama otomatis masuk riwayat versi (bisa dikembalikan).
const { snapshotKnowledge } = require("../../../../lib/agent-versions.cjs") as {
  snapshotKnowledge: (db: unknown, kid: string, meta?: { by?: string; source?: string; note?: string; action?: string }) => number | null;
};

// PENGETAHUAN AGENT — upload dokumen (teks/PDF/gambar→OCR). OWNER ONLY.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function owner(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.role !== "owner") return NextResponse.json({ error: "Hanya owner." }, { status: 403 });
  return null;
}

function pdftotext(file: string): Promise<string> {
  return new Promise((resolve) => {
    execFile("pdftotext", ["-layout", file, "-"], { timeout: 120000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve("");
      resolve(String(stdout || ""));
    });
  });
}

export async function GET(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (id) {
    const row = listKnowledge().find((k) => k.id === id);
    if (!row) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
    return NextResponse.json({ item: row });
  }
  return NextResponse.json({ items: listKnowledgeMeta() });
}

export async function POST(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const contentType = req.headers.get("content-type") || "";

  let name = "";
  let kind = "text";
  let mime = "text/plain";
  let content = "";

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "File tidak ditemukan" }, { status: 400 });
    if (file.size > 12 * 1024 * 1024) return NextResponse.json({ error: "Ukuran file maksimal 12 MB" }, { status: 400 });
    name = String(form.get("name") || file.name || "dokumen");
    mime = file.type || "application/octet-stream";
    const buf = Buffer.from(await file.arrayBuffer());
    const lower = name.toLowerCase();
    const tmp = path.join(os.tmpdir(), `agentlab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${path.extname(lower) || ".bin"}`);
    fs.writeFileSync(tmp, buf);
    try {
      if (mime.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif|heic)$/.test(lower)) {
        kind = "ocr";
        const r = await ocrImage(tmp);
        if (!r.ok) return NextResponse.json({ error: `OCR gagal: ${r.error}` }, { status: 502 });
        content = String(r.text || "");
      } else if (mime === "application/pdf" || lower.endsWith(".pdf")) {
        kind = "pdf";
        content = await pdftotext(tmp);
        if (!content.trim()) {
          // PDF hasil scan → coba OCR halaman pertama
          const png = `${tmp}.png`;
          await new Promise<void>((resolve) => {
            execFile("pdftoppm", ["-png", "-r", "150", "-f", "1", "-l", "1", tmp, `${tmp}_pg`], { timeout: 120000 }, () => resolve());
          });
          const cand = fs.existsSync(png) ? png : null;
          if (cand) {
            const r = await ocrImage(cand);
            if (r.ok) content = String(r.text || "");
          }
        }
        if (!content.trim()) return NextResponse.json({ error: "PDF tidak menghasilkan teks (kosong/gambar tidak terbaca)" }, { status: 422 });
      } else {
        kind = "text";
        content = buf.toString("utf8");
      }
    } finally {
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* abaikan */
      }
    }
  } else {
    const body = (await req.json().catch(() => null)) as { name?: string; content?: string; kind?: string } | null;
    if (!body || !String(body.content || "").trim()) {
      return NextResponse.json({ error: "Isi dokumen kosong" }, { status: 400 });
    }
    name = String(body.name || "catatan");
    content = String(body.content);
    kind = String(body.kind || "text");
  }

  const id = addKnowledge(name, content, kind, mime);
  return NextResponse.json({ ok: true, id, chars: content.length });
}

export async function DELETE(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id wajib" }, { status: 400 });
  try {
    const au = requireAuth(req);
    snapshotKnowledge(getDb(), id, { by: au ? String(au.userId) : "owner", source: "dashboard", action: "delete", note: "dihapus dari dashboard" });
  } catch { /* riwayat opsional */ }
  deleteKnowledge(id);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
  initDb();
  const bad = owner(req);
  if (bad) return bad;
  const body = (await req.json().catch(() => null)) as { id?: string; active?: boolean } | null;
  if (!body?.id) return NextResponse.json({ error: "id wajib" }, { status: 400 });
  try {
    const au = requireAuth(req);
    snapshotKnowledge(getDb(), body.id, { by: au ? String(au.userId) : "owner", source: "dashboard", action: "update", note: "ubah status aktif dari dashboard" });
  } catch { /* riwayat opsional */ }
  toggleKnowledge(body.id, body.active !== false);
  return NextResponse.json({ ok: true });
}
