import type {
  Product,
  Customer,
  Conversation,
  ChatMessage,
  Order,
  OrderItem,
  Agent,
  AiAgent,
  AiAgentConfig,
  AiAgentLog,
  AiProviderConfig,
  Broadcast,
  AuditLog,
  Settings,
  Device,
} from "./types";

type Row = Record<string, unknown>;

function n(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}
function s(v: unknown): string {
  return typeof v === "string" ? v : String(v ?? "");
}
function b(v: unknown): boolean {
  return v === 1 || v === "1" || v === true;
}

function normalizeDeviceStatus(value: unknown): Device["status"] {
  const status = s(value);
  if (status === "connected" || status === "connecting" || status === "disconnected") {
    return status;
  }
  // Data lama / nilai asing jangan sampai menjatuhkan layout client.
  return "disconnected";
}

export function mapProduct(r: Row, includeCost = true): Product {
  return {
    id: s(r.id),
    sku: s(r.sku),
    name: s(r.name),
    description: s(r.description),
    price: n(r.price),
    ...(includeCost ? { cost: n(r.cost) } : {}),
    brand: s(r.brand),
    stock: n(r.stock),
    category: s(r.category),
    active: b(r.active),
    image: r.image ? s(r.image) : null,
    sold: n(r.sold),
    sellingPoints: s(r.selling_points),
    unit: s(r.unit),
    createdAt: s(r.created_at),
  };
}

export function mapCustomer(r: Row): Customer {
  return {
    id: s(r.id),
    name: s(r.name),
    phone: s(r.phone),
    wa: s(r.wa),
    email: r.email ? s(r.email) : null,
    tag: r.tag ? s(r.tag) : null,
    source: s(r.source),
    totalSpent: n(r.total_spent),
    orderCount: n(r.order_count),
    address: s(r.address),
    city: s(r.city),
    notes: s(r.notes),
    deviceId: s(r.device_id),
    deviceNumber: r.device_number ? s(r.device_number) : null,
    cabang: r.store ? s(r.store) : null,
    channel: r.device_connection_type ? s(r.device_connection_type) : null,
    stage: s(r.stage) || "baru",
    broadcastConsent: (["unknown", "opted_in", "opted_out"].includes(s(r.broadcast_consent))
      ? s(r.broadcast_consent)
      : "unknown") as Customer["broadcastConsent"],
    broadcastConsentAt: r.broadcast_consent_at ? s(r.broadcast_consent_at) : null,
    broadcastConsentSource: s(r.broadcast_consent_source),
    lastActivity: r.last_activity ? s(r.last_activity) : null,
    createdAt: s(r.created_at),
  };
}

export function mapConversation(r: Row): Conversation {
  // Normalisasi defensif (21 Agu 2026): status lama 'answered' tidak dikenal
  // UI (ChatStatus) → crash client. Map ke 'replied'.
  const rawStatus = s(r.status);
  // Normalisasi defensif (21 Agu 2026): status lama 'answered' tidak dikenal
  // UI (ChatStatus) → crash client. Map ke 'replied'.
  // + 28 Sep 2026: 'open' (status awal IG bridge) → 'unread'.
  const normalized =
    rawStatus === "answered" ? "replied" : rawStatus === "open" ? "unread" : rawStatus;
  return {
    id: s(r.id),
    customerId: s(r.customer_id),
    customerName: s(r.customer_name),
    phone: s(r.phone),
    wa: s(r.wa),
    lastMessage: s(r.last_message),
    lastMessageAt: s(r.last_message_at),
    unread: n(r.unread),
    status: (normalized) as Conversation["status"],
    assignedAgentId: r.assigned_agent_id ? s(r.assigned_agent_id) : null,
    tags: safeParse<string[]>(s(r.tags), []),
    handoff: b(r.handoff),
    leadScore: r.lead_score === undefined || r.lead_score === null ? undefined : Number(r.lead_score),
    // Nomor/line WA yang melayani percakapan (JOIN devices).
    deviceId: r.device_id ? s(r.device_id) : null,
    deviceName: r.device_name ? s(r.device_name) : null,
    deviceNumber: r.device_number ? s(r.device_number) : null,
    deviceStore: r.device_store ? s(r.device_store) : null,
    channel: r.device_connection_type ? s(r.device_connection_type) : null,
  };
}

export function mapMessage(r: Row): ChatMessage {
  return {
    id: s(r.id),
    conversationId: s(r.conversation_id),
    direction: s(r.direction) as ChatMessage["direction"],
    body: s(r.body),
    from: s(r.sender),
    kind: s(r.kind) as ChatMessage["kind"],
    createdAt: s(r.created_at),
    agentId: r.agent_id ? s(r.agent_id) : null,
    mediaUrl: r.media_path ? `/api/messages/${encodeURIComponent(s(r.id))}/media` : null,
    mediaMime: r.media_mime ? s(r.media_mime) : null,
    mediaName: r.media_name ? s(r.media_name) : null,
    mediaError: r.media_error ? s(r.media_error) : null,
  };
}

export function mapOrder(r: Row): Order {
  return {
    id: s(r.id),
    code: s(r.code),
    customerId: s(r.customer_id),
    customerName: s(r.customer_name),
    phone: s(r.phone),
    items: safeParse<OrderItem[]>(s(r.items), []),
    subtotal: n(r.subtotal),
    shipping: n(r.shipping),
    discount: n(r.discount),
    total: n(r.total),
    status: s(r.status) as Order["status"],
    paymentMethod: s(r.payment_method),
    paymentUrl: s(r.payment_url),
    source: s(r.source) as Order["source"],
    assignedAgentId: r.assigned_agent_id ? s(r.assigned_agent_id) : null,
    createdAt: s(r.created_at),
    paidAt: r.paid_at ? s(r.paid_at) : null,
    expiredAt: r.expired_at ? s(r.expired_at) : null,
    cancelledAt: r.cancelled_at ? s(r.cancelled_at) : null,
  };
}

export function mapAiAgentConfig(r: Row): AiAgentConfig {
  return {
    id: s(r.id),
    name: s(r.name),
    description: s(r.description),
    tone: s(r.tone),
    language: s(r.language),
    provider: s(r.provider) || "deepseek",
    model: s(r.model),
    basePrompt: s(r.base_prompt),
    rules: s(r.rules),
    knowledge: s(r.knowledge),
    productScope: safeParse<AiAgentConfig["productScope"]>(s(r.product_scope), {
      mode: "all",
      categories: [],
      productIds: [],
    }),
    priceSource: s(r.price_source),
    waNumbers: safeParse<string[]>(s(r.wa_numbers), []),
    schedule: safeParse<AiAgentConfig["schedule"]>(s(r.schedule), []),
    timezone: s(r.timezone),
    escalationRules: safeParse<AiAgentConfig["escalationRules"]>(s(r.escalation_rules), []),
    allowedActions: safeParse<string[]>(s(r.allowed_actions), []),
    prohibitions: safeParse<string[]>(s(r.prohibitions), []),
    salesSop: safeParse<Record<string, unknown>>(s(r.sales_sop), {}),
    storeName: s(r.store_name),
    storeAddress: s(r.store_address),
    media: safeParse<AiAgentConfig["media"]>(s(r.media), []),
    referenceLinks: safeParse<AiAgentConfig["referenceLinks"]>(s(r.reference_links), []),
    liveDirection: s(r.live_direction),
    handoffRouting: safeParse<AiAgentConfig["handoffRouting"]>(s(r.handoff_routing), []),
    active: b(r.active),
    createdAt: s(r.created_at),
    hasApiKey: Boolean(r.api_key_enc),
    dataAccess: {
      catalogMaster: b(r.catalog_master),
      servicePricelist: b(r.service_pricelist),
      productMedia: b(r.product_media),
    },
  };
}

export function mapAiAgentLog(r: Row): AiAgentLog {
  return {
    id: s(r.id),
    agentId: s(r.agent_id),
    conversationId: r.conversation_id ? s(r.conversation_id) : null,
    direction: s(r.direction) as AiAgentLog["direction"],
    kind: s(r.kind),
    body: s(r.body),
    createdAt: s(r.created_at),
  };
}

export function mapAgent(r: Row): Agent {
  return {
    id: s(r.id),
    name: s(r.name),
    email: s(r.email),
    role: s(r.role) as Agent["role"],
    status: s(r.status) as Agent["status"],
    avatar: r.avatar ? s(r.avatar) : null,
    conversationsHandled: n(r.conversations_handled),
    salesClosed: n(r.sales_closed),
    joinedAt: s(r.joined_at),
    hasPassword: Boolean(r.password_hash),
  };
}

export function mapAiAgent(r: Row): AiAgent {
  return {
    id: s(r.id),
    name: s(r.name),
    model: s(r.model),
    persona: s(r.persona),
    temperature: Number(r.temperature ?? 0.7),
    active: b(r.active),
    autoReply: b(r.auto_reply),
    takeOrder: b(r.take_order),
    closeSale: b(r.close_sale),
    handoffKeyword: s(r.handoff_keyword),
    currency: s(r.currency),
    createdAt: s(r.created_at),
  };
}

export function mapBroadcast(r: Row): Broadcast {
  return {
    id: s(r.id),
    title: s(r.title),
    body: s(r.body),
    channel: s(r.channel) as Broadcast["channel"],
    audienceCount: n(r.audience_count),
    sentCount: n(r.sent_count),
    status: s(r.status) as Broadcast["status"],
    scheduledAt: r.scheduled_at ? s(r.scheduled_at) : null,
    createdAt: s(r.created_at),
    deviceId: r.device_id ? s(r.device_id) : undefined,
    templateId: r.template_id ? s(r.template_id) : undefined,
    audienceMode: (s(r.audience_mode) || "selected") as Broadcast["audienceMode"],
    audienceLimit: r.audience_limit === null || r.audience_limit === undefined ? null : n(r.audience_limit),
  };
}

export function mapAuditLog(r: Row): AuditLog {
  return {
    id: s(r.id),
    actor: s(r.actor),
    action: s(r.action),
    target: s(r.target),
    detail: s(r.detail),
    ip: s(r.ip),
    createdAt: s(r.created_at),
  };
}

export function mapSettings(r: Row): Settings {
  return {
    id: s(r.id),
    storeName: s(r.store_name),
    storeDescription: s(r.store_description),
    currency: s(r.currency),
    whatsappNumber: s(r.whatsapp_number),
    autoReplyGreeting: s(r.auto_reply_greeting),
    paymentGateway: s(r.payment_gateway),
    handoffKeyword: s(r.handoff_keyword),
    timezone: s(r.timezone),
    language: s(r.language),
    emailNotifications: b(r.email_notifications),
    webhookUrl: s(r.webhook_url),
    paymentQrisText: s(r.payment_qris_text),
    omniBaseUrl: s(r.omni_base_url),
    visionProvider: s(r.vision_provider) || "openai",
    visionModel: s(r.vision_model) || "gpt-5-nano",
    textProvider: s(r.text_provider) || "deepseek",
    textModel: s(r.text_model) || "deepseek-chat",
    knowledgeSearchEnabled: b(r.knowledge_search_enabled),
    knowledgeSearchUrl: s(r.knowledge_search_url),
    socialAutoReplyEnabled: b(r.social_auto_reply_enabled),
    metaPageId: s(r.meta_page_id),
    igBusinessAccountId: s(r.ig_business_account_id),
    tiktokClientKey: s(r.tiktok_client_key),
    aiEngine: s(r.ai_engine) === "agent" ? "agent" : "api",
    updatedAt: s(r.updated_at),
  };
}

export function mapAiProvider(r: Row): AiProviderConfig {
  return {
    provider: s(r.provider),
    active: b(r.active),
    hasKey: !!r.api_key_enc,
    updatedAt: s(r.updated_at),
  };
}

export function mapDevice(r: Row): Device {
  return {
    id: s(r.id),
    name: s(r.name),
    number: s(r.number),
    status: normalizeDeviceStatus(r.status),
    battery: n(r.battery),
    lastSeen: r.last_seen ? s(r.last_seen) : "",
    connectionType: (s(r.connection_type) || "qr") as Device["connectionType"],
    wabaId: s(r.waba_id),
    phoneNumberId: s(r.phone_number_id),
    hasToken: !!r.token_enc,
    verifyToken: s(r.verify_token),
    webhookVerified: b(r.webhook_verified),
    agentIds: safeParse<string[]>(s(r.agent_ids), []),
    paired: b(r.paired),
    aiPaused: b(r.ai_paused),
    store: s(r.store),
  };
}

export function safeParse<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}