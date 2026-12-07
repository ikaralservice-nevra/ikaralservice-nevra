import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb } from "@/lib/db";
import { mapAiAgentConfig } from "@/lib/mappers";
import { chatComplete, isProviderId, providerModels } from "@/lib/ai";
import { buildAgentSystemPrompt, buildExtraContext, agentPromptHasPlaceholder } from "@/lib/baileys-sockets";
import { buildProdukPriceContext } from "@/lib/produk-pricelist";
import { buildServicePriceContext } from "@/lib/service-pricelist";
import { getAgentDataAccess } from "@/lib/agent-api";
import { resolveBrain } from "@/lib/openclaw-engine";
const { resolveCabangPos } = require("@/lib/pos-catalog-policy.cjs") as {
  resolveCabangPos: (store: string) => string | null;
};

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { message?: string } | null;

  const message = body?.message?.trim();
  // Diagnostik internal (29 Nov 2026): kirim header x-debug-context: 1 untuk
  // melihat konteks harga yang benar-benar diterima model. Tetap butuh auth.
  const debugContext = req.headers.get("x-debug-context") === "1";
  if (!message) {
    return NextResponse.json({ error: "Pesan tes wajib diisi" }, { status: 400 });
  }

  const row = db.prepare(`SELECT * FROM ai_agents WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    return NextResponse.json({ error: "AI Agent tidak ditemukan" }, { status: 404 });
  }
  const agent = mapAiAgentConfig(row);
  const rawProvider = (isProviderId(agent.provider) ? agent.provider : "deepseek") as Parameters<typeof chatComplete>[0];
  // 07 Des 2026 (perintah Kapten): tombol tes WAJIB memakai jalur yang sama dengan
  // produksi — engine "agent" = gateway OpenClaw (mkt-*) sebagai penangan utama,
  // provider API key menjadi cadangan (fallback berantai di bawah).
  const brain = resolveBrain(String(row.id ?? ""), rawProvider, agent.model);
  const provider = (isProviderId(brain.provider) ? brain.provider : rawProvider) as Parameters<typeof chatComplete>[0];
  const model = String(brain.model || agent.model);

  // Prompt & konteks SAMA persis dengan auto-reply produksi (21 Agu 2026):
  // katalog live (scope + price_source + query) + riwayat order (none di tes).
  // 12 Nov 2026 (perintah Kapten): uji coba WAJIB memakai konteks harga yang SAMA
  // dengan produksi — sebelumnya hanya katalog lokal (87 barang), sehingga agent
  // terlihat "tidak menyebut harga" padahal jalur WA asli menerima data ICIS.
  let extraContext = buildExtraContext(db, row, message, "");
  // 4 Des 2026: placeholder {{...}} diisi data yang SAMA dengan produksi; kosong -> kalimat aman.
  const promptVars: Record<string, string> = { STATUS_ORDER: "tidak ada pesanan aktif" };
  const priceSource = String(row.price_source ?? "");
  const access = getAgentDataAccess(String(row.id ?? ""));
  if (priceSource === "service" && access.service_pricelist) {
    try {
      const svc = await buildServicePriceContext(message);
      if (svc) {
        promptVars.DAFTAR_HARGA_SERVICE = svc;
        if (!agentPromptHasPlaceholder(row, "DAFTAR_HARGA_SERVICE")) extraContext += "\n\n" + svc;
      }
    } catch { /* opsional */ }
  }
  if (priceSource === "service" && access.service_pricelist && !promptVars.DAFTAR_HARGA_SERVICE) {
    extraContext +=
      "\n\n[DATA HARGA SERVICE TIDAK TERSEDIA untuk pesan ini] Jangan menyebut angka harga apa pun. " +
      "Jujur bahwa harganya belum ada di data, tanyakan tipe + keluhan, dan tawarkan cek ke admin/teknisi di store.";
  }
  if (priceSource === "produk") {
    try {
      const produkCtx = await buildProdukPriceContext(message, [], resolveCabangPos(String(row.store_name ?? "")));
      if (produkCtx) {
        const fotoRule = produkCtx.includes("foto siap dikirim")
          ? "[ATURAN FOTO POS] Tulis GAMBAR hanya untuk produk yang ditandai foto siap dikirim."
          : "[ATURAN FOTO POS] Tanpa foto pada data, jangan tulis GAMBAR atau mengaku foto tersedia.";
        promptVars.DATA_KATALOG = produkCtx + "\n\n" + fotoRule;
        if (!agentPromptHasPlaceholder(row, "DATA_KATALOG")) extraContext += "\n\n" + produkCtx + "\n\n" + fotoRule;
      }
    } catch { /* opsional */ }
  }
  const system = buildAgentSystemPrompt(row, "Pelanggan Tes", extraContext, promptVars);

  try {
    // 12 Sep 2026 (perintah Kapten): tombol tes memakai fallback yang SAMA dengan
    // jalur produksi — provider utama gagal/off → provider berikutnya tetap menjawab,
    // sehingga hasil tes mencerminkan balasan asli yang diterima customer.
    let lastError = "";
    const attempt = async (p: Parameters<typeof chatComplete>[0], m: string): Promise<string | null> => {
      try {
        return await chatComplete(p, m, system, message);
      } catch (error) {
        lastError = (error as Error).message;
        return null;
      }
    };
    let reply = await attempt(provider, model);
    if (reply === null) {
      await new Promise((r) => setTimeout(r, 800));
      reply = await attempt(provider, model);
    }
    if (reply === null && provider !== "deepseek") {
      const fbModel = providerModels("deepseek")[0] || "deepseek-chat";
      reply = await attempt("deepseek", fbModel);
    }
    if (reply === null && provider === "deepseek") {
      reply = await attempt("gemini", "gemini-3.1-flash-lite");
    }
    if (reply === null) {
      return NextResponse.json({ error: lastError || "Gagal tes chat" }, { status: 502 });
    }
    // Persist the test exchange to the agent log.
    db.prepare(
      `INSERT INTO ai_agent_logs (id, agent_id, conversation_id, direction, kind, body, created_at)
       VALUES (?, ?, NULL, 'in', 'test', ?, ?)`
    ).run(
      `aial_${Math.random().toString(36).slice(2, 10)}`,
      id,
      message,
      new Date().toISOString()
    );
    db.prepare(
      `INSERT INTO ai_agent_logs (id, agent_id, conversation_id, direction, kind, body, created_at)
       VALUES (?, ?, NULL, 'out', 'test', ?, ?)`
    ).run(
      `aial_${Math.random().toString(36).slice(2, 10)}`,
      id,
      reply,
      new Date().toISOString()
    );

    return NextResponse.json(
      debugContext
        ? { reply, context: extraContext, contextLength: extraContext.length, systemHasRawPlaceholder: /\{\{|\}\}/.test(system) }
        : { reply }
    );
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message || "Gagal tes chat" },
      { status: 502 }
    );
  }
}
