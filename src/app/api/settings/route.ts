import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { initDb } from "@/lib/init";
import { getDb, nowIso } from "@/lib/db";
import { mapSettings, mapAiProvider } from "@/lib/mappers";
import { encryptSecret } from "@/lib/crypto";
import { isProviderId, providerSupportsVision, providerModels } from "@/lib/ai";
import type { Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const row = db.prepare(`SELECT * FROM settings LIMIT 1`).get() as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    return NextResponse.json({ error: "Pengaturan belum ada" }, { status: 404 });
  }
  const providerRows = db
    .prepare(`SELECT * FROM ai_providers ORDER BY provider`)
    .all() as Record<string, unknown>[];
  return NextResponse.json({
    settings: mapSettings(row),
    providers: providerRows.map(mapAiProvider),
    webhookSecrets: {
      paymentWebhookSecretSet: !!row.payment_webhook_secret_enc,
      metaAppSecretSet: !!row.meta_app_secret_enc,
    },
    socialAutoReply: {
      enabled: Number(row.social_auto_reply_enabled ?? 0) === 1,
      pageAccessTokenSet: !!row.meta_page_access_token_enc,
      pageId: String(row.meta_page_id ?? ""),
      igBusinessAccountId: String(row.ig_business_account_id ?? ""),
      verifyTokenSet: !!row.meta_verify_token,
      tiktok: {
        accessTokenSet: !!row.tiktok_access_token_enc,
        clientSecretSet: !!row.tiktok_client_secret_enc,
        clientKey: String(row.tiktok_client_key ?? ""),
        verifyTokenSet: !!row.tiktok_verify_token,
      },
    },
  });
}

export async function PATCH(req: NextRequest) {
  initDb();
  const __auth = requireAuth(req);
  if (!__auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  const body = (await req.json().catch(() => null)) as Partial<Settings> & {
    providers?: { provider?: string; key?: string; clearKey?: boolean; active?: boolean }[];
    paymentQrisText?: string;
    paymentGatewayKey?: string;
    omniBaseUrl?: string;
    omniApiToken?: string;
    paymentWebhookSecret?: string;
    metaAppSecret?: string;
    socialAutoReplyEnabled?: boolean;
    aiEngine?: "api" | "agent";
    metaVerifyToken?: string;
    metaPageAccessToken?: string;
    metaPageId?: string;
    igBusinessAccountId?: string;
    tiktokClientKey?: string;
    tiktokClientSecret?: string;
    tiktokAccessToken?: string;
    tiktokVerifyToken?: string;
  } | null;
  if (!body) {
    return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });
  }

  const existing = db.prepare(`SELECT * FROM settings LIMIT 1`).get() as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Pengaturan belum ada" }, { status: 404 });
  }

  const id = String(existing.id);
  const storeName = body.storeName?.trim() ?? String(existing.store_name);
  const storeDescription = body.storeDescription ?? String(existing.store_description);
  const whatsappNumber = body.whatsappNumber?.trim() ?? String(existing.whatsapp_number);
  const autoReplyGreeting = body.autoReplyGreeting ?? String(existing.auto_reply_greeting);
  const paymentGateway = body.paymentGateway?.trim() ?? String(existing.payment_gateway);
  const handoffKeyword = body.handoffKeyword?.trim() ?? String(existing.handoff_keyword);
  const timezone = body.timezone?.trim() ?? String(existing.timezone);
  const language = body.language?.trim() ?? String(existing.language);
  const webhookUrl = body.webhookUrl ?? String(existing.webhook_url);
  const emailNotifications =
    body.emailNotifications === undefined
      ? Number(existing.email_notifications) === 1
      : body.emailNotifications;

  // Vision config: only vision-capable providers allowed.
  const visionProvider = body.visionProvider ?? String(existing.vision_provider ?? "gemini");
  if (!isProviderId(visionProvider) || !providerSupportsVision(visionProvider)) {
    return NextResponse.json(
      { error: `Provider vision tidak valid: ${visionProvider}. Pilih OpenAI/Gemini/DeepSeek (mendukung gambar).` },
      { status: 400 }
    );
  }
  const visionModel = body.visionModel ?? String(existing.vision_model ?? "gpt-5-nano");
  if (!providerModels(visionProvider).includes(visionModel)) {
    return NextResponse.json(
      { error: `Model "${visionModel}" tidak dikenal untuk provider ${visionProvider}.` },
      { status: 400 }
    );
  }

  // Text config.
  const textProvider = body.textProvider ?? String(existing.text_provider ?? "deepseek");
  if (!isProviderId(textProvider)) {
    return NextResponse.json({ error: `Provider teks tidak valid: ${textProvider}` }, { status: 400 });
  }
  const textModel = body.textModel ?? String(existing.text_model ?? "deepseek-chat");
  if (!providerModels(textProvider).includes(textModel)) {
    return NextResponse.json(
      { error: `Model "${textModel}" tidak dikenal untuk provider ${textProvider}.` },
      { status: 400 }
    );
  }

  db.prepare(
    `UPDATE settings SET store_name = ?, store_description = ?, whatsapp_number = ?, auto_reply_greeting = ?, payment_gateway = ?, handoff_keyword = ?, timezone = ?, language = ?, email_notifications = ?, webhook_url = ?, vision_provider = ?, vision_model = ?, text_provider = ?, text_model = ?, updated_at = ? WHERE id = ?`
  ).run(
    storeName,
    storeDescription,
    whatsappNumber,
    autoReplyGreeting,
    paymentGateway,
    handoffKeyword,
    timezone,
    language,
    emailNotifications ? 1 : 0,
    webhookUrl,
    visionProvider,
    visionModel,
    textProvider,
    textModel,
    nowIso(0, new Date().getHours(), new Date().getMinutes()),
    id
  );

  // 07 Des 2026: mesin AI — API provider atau agent OpenClaw gateway.
  if (body.aiEngine !== undefined) {
    db.prepare(`UPDATE settings SET ai_engine = ? WHERE id = ?`).run(
      body.aiEngine === "agent" ? "agent" : "api",
      id
    );
  }

  // F5 (23 Agu): konfigurasi omnichannel — engine publish multi-kanal.
  if (body.omniBaseUrl !== undefined || body.omniApiToken !== undefined) {
    const baseUrl = body.omniBaseUrl === undefined ? String(existing.omni_base_url ?? "") : String(body.omniBaseUrl);
    const token = body.omniApiToken === undefined ? undefined : String(body.omniApiToken);
    const { encryptSecret } = await import("@/lib/crypto");
    if (token !== undefined) {
      db.prepare(`UPDATE settings SET omni_base_url = ?, omni_api_token_enc = ? WHERE id = ?`).run(
        baseUrl,
        token ? encryptSecret(token) : "",
        id
      );
    } else {
      db.prepare(`UPDATE settings SET omni_base_url = ? WHERE id = ?`).run(baseUrl, id);
    }
  }

  // F3 (23 Agu): konfigurasi pembayaran — QRIS statis toko & server key gateway.
  if (body.paymentQrisText !== undefined || body.paymentGatewayKey !== undefined) {
    const qrisText = body.paymentQrisText === undefined ? String(existing.payment_qris_text ?? "") : String(body.paymentQrisText);
    const key = body.paymentGatewayKey === undefined ? undefined : String(body.paymentGatewayKey);
    const { savePaymentConfig } = await import("@/lib/payment");
    savePaymentConfig(qrisText, key === undefined ? null : key);
  }

  // 08 Sep 2026: pencarian sumber eksternal (SearXNG) utk edukasi agent — toggle + URL.
  if (body.knowledgeSearchEnabled !== undefined || body.knowledgeSearchUrl !== undefined) {
    const enabled =
      body.knowledgeSearchEnabled === undefined
        ? Number(existing.knowledge_search_enabled) === 1
        : body.knowledgeSearchEnabled;
    const url =
      body.knowledgeSearchUrl === undefined
        ? String(existing.knowledge_search_url ?? "")
        : String(body.knowledgeSearchUrl).trim();
    db.prepare(`UPDATE settings SET knowledge_search_enabled = ?, knowledge_search_url = ? WHERE id = ?`).run(
      enabled ? 1 : 0,
      url,
      id
    );
  }

  // 02 Sep 2026 (audit keamanan): secret verifikasi webhook (pembayaran & Meta).
  // Nilai disimpan terenkripsi; kirim string kosong untuk menghapus.
  if (body.paymentWebhookSecret !== undefined || body.metaAppSecret !== undefined) {
    const setSecret = (column: string, value: string | undefined) => {
      if (value === undefined) return;
      db.prepare(`UPDATE settings SET ${column} = ? WHERE id = ?`).run(
        value ? encryptSecret(value) : "",
        id
      );
    };
    setSecret("payment_webhook_secret_enc", body.paymentWebhookSecret);
    setSecret("meta_app_secret_enc", body.metaAppSecret);
  }

  // 28 Sep 2026: F6 — auto-reply sosial Meta (Messenger/Instagram).
  // Page Access Token disimpan terenkripsi; verify token & id disimpan plain.
  if (
    body.socialAutoReplyEnabled !== undefined ||
    body.metaVerifyToken !== undefined ||
    body.metaPageAccessToken !== undefined ||
    body.metaPageId !== undefined ||
    body.igBusinessAccountId !== undefined
  ) {
    const socialEnabled =
      body.socialAutoReplyEnabled === undefined
        ? Number(existing.social_auto_reply_enabled) === 1
        : body.socialAutoReplyEnabled;
    const verifyToken =
      body.metaVerifyToken === undefined
        ? String(existing.meta_verify_token ?? "")
        : String(body.metaVerifyToken).trim();
    const pageId =
      body.metaPageId === undefined
        ? String(existing.meta_page_id ?? "")
        : String(body.metaPageId).trim();
    const igBusinessId =
      body.igBusinessAccountId === undefined
        ? String(existing.ig_business_account_id ?? "")
        : String(body.igBusinessAccountId).trim();

    db.prepare(
      `UPDATE settings SET social_auto_reply_enabled = ?, meta_verify_token = ?, meta_page_id = ?, ig_business_account_id = ? WHERE id = ?`
    ).run(socialEnabled ? 1 : 0, verifyToken, pageId, igBusinessId, id);

    if (body.metaPageAccessToken !== undefined) {
      const pageToken = String(body.metaPageAccessToken);
      db.prepare(`UPDATE settings SET meta_page_access_token_enc = ? WHERE id = ?`).run(
        pageToken ? encryptSecret(pageToken) : "",
        id
      );
    }
  }

  // 28 Sep 2026: F7 — konfigurasi TikTok (token & secret terenkripsi).
  if (
    body.tiktokClientKey !== undefined ||
    body.tiktokClientSecret !== undefined ||
    body.tiktokAccessToken !== undefined ||
    body.tiktokVerifyToken !== undefined
  ) {
    if (body.tiktokClientKey !== undefined) {
      db.prepare(`UPDATE settings SET tiktok_client_key = ? WHERE id = ?`).run(
        String(body.tiktokClientKey).trim(),
        id
      );
    }
    if (body.tiktokVerifyToken !== undefined) {
      db.prepare(`UPDATE settings SET tiktok_verify_token = ? WHERE id = ?`).run(
        String(body.tiktokVerifyToken).trim(),
        id
      );
    }
    const setEnc = (column: string, value: string | undefined) => {
      if (value === undefined) return;
      db.prepare(`UPDATE settings SET ${column} = ? WHERE id = ?`).run(
        value ? encryptSecret(value) : "",
        id
      );
    };
    setEnc("tiktok_client_secret_enc", body.tiktokClientSecret);
    setEnc("tiktok_access_token_enc", body.tiktokAccessToken);
  }

  // Provider keys (encrypted). Empty key = keep existing.
  const providers = Array.isArray(body.providers) ? body.providers : [];
  for (const p of providers) {
    const provider = p?.provider?.trim();
    if (!provider || !isProviderId(provider)) continue;
    // Non-empty key = save (encrypted). clearKey = remove stored key.
    // Empty key without clearKey = keep existing (UI sends empty field by default).
    if (typeof p.key === "string" && p.key.trim() !== "") {
      db.prepare(`UPDATE ai_providers SET api_key_enc = ?, updated_at = ? WHERE provider = ?`).run(
        encryptSecret(p.key.trim()),
        new Date().toISOString(),
        provider
      );
    } else if (p.clearKey === true) {
      db.prepare(`UPDATE ai_providers SET api_key_enc = '', updated_at = ? WHERE provider = ?`).run(
        new Date().toISOString(),
        provider
      );
    }
    if (p.active !== undefined) {
      db.prepare(`UPDATE ai_providers SET active = ? WHERE provider = ?`).run(
        p.active ? 1 : 0,
        provider
      );
    }
  }

  const row = db.prepare(`SELECT * FROM settings WHERE id = ?`).get(id) as Record<string, unknown>;
  const providerRows = db
    .prepare(`SELECT * FROM ai_providers ORDER BY provider`)
    .all() as Record<string, unknown>[];
  return NextResponse.json({
    settings: mapSettings(row),
    providers: providerRows.map(mapAiProvider),
  });
}
