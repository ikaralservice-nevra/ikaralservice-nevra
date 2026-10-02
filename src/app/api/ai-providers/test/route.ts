import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { callChat, isProviderId, providerModels } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST: test an AI provider key with a short message.
export async function POST(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as {
    provider?: string;
    model?: string;
    message?: string;
  } | null;

  const provider = body?.provider?.trim() ?? "";
  if (!isProviderId(provider)) {
    return NextResponse.json({ error: "Provider tidak valid" }, { status: 400 });
  }
  const model = body?.model?.trim() || providerModels(provider)[0];
  if (!providerModels(provider).includes(model)) {
    return NextResponse.json(
      { error: `Model "${model}" tidak dikenal untuk provider ${provider}.` },
      { status: 400 }
    );
  }

  const message = (body?.message?.trim() || "Halo! Ini tes koneksi.").slice(0, 500);

  try {
    const reply = await callChat(
      provider,
      model,
      "Kamu adalah asisten pengujian. Jawab singkat dalam Bahasa Indonesia.",
      message,
      100,
      0.3
    );
    return NextResponse.json({ ok: true, provider, model, reply });
  } catch (e) {
    return NextResponse.json(
      { ok: false, provider, model, error: (e as Error).message || "Gagal tes provider" },
      { status: 502 }
    );
  }
}
