"use client";

import type {
  Agent,
  AiAgent,
  AuditLog,
  Broadcast,
  ChatMessage,
  Conversation,
  Customer,
  DashboardStat,
  DashboardOperations,
  GalleryPhoto,
  Order,
  Product,
  ReportSummary,
  RevenuePoint,
  Settings,
  Device,
  Template,
} from "./types";

let redirectingToLogin = false;

export class ApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`API ${status}: ${body}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

function redirectAfterSessionExpiry() {
  if (
    typeof window === "undefined" ||
    window.location.pathname === "/login" ||
    redirectingToLogin
  ) {
    return;
  }

  redirectingToLogin = true;
  window.location.replace("/login");
}

/** Fetch wrapper for authenticated browser requests.
 * A stale ik_session cookie is handled in one place so every feature returns
 * the user to login instead of leaving a page full of failed API actions.
 */
export async function fetchApi(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) redirectAfterSessionExpiry();
  return res;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetchApi(url, init);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiError(res.status, text);
  }
  return res.json() as Promise<T>;
}

function query(params: Record<string, string | number | undefined | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const api = {
  // Dashboard
  dashboard: () =>
    request<{ stats: DashboardStat; revenue: RevenuePoint[] }>("/api/dashboard"),
  dashboardOperations: () =>
    request<DashboardOperations>("/api/dashboard/operations"),

  // Products
  products: (params: { q?: string; category?: string } = {}) =>
    request<{ products: Product[]; categories: string[] }>(`/api/products${query(params)}`),
  productCosts: (ids?: string[]) =>
    request<{ costs: Record<string, number> }>(
      `/api/products/costs${query({ ids: ids?.join(",") })}`
    ),
  productHistory: (params: { productId?: string; masterItemId?: string }) =>
    request<{
      history: {
        id: number;
        product_id: string | null;
        master_item_id: string | null;
        field: string;
        old_value: string | null;
        new_value: string | null;
        source: string;
        actor: string;
        created_at: string;
      }[];
      branchPrices: Record<string, { cost?: number; price: number; stock: number }>;
      supplier: string;
      master: Record<string, unknown> | null;
    }>(`/api/products/history${query(params)}`),
  priceSurveyList: () =>
    request<{
      rows: {
        id: number;
        master_item_id: string;
        nama: string;
        cabang: string;
        harga_sekarang: number;
        harga_pasar: number | null;
        sumber: string;
        url: string;
        selisih_pct: number | null;
        status: string;
        error: string;
        created_at: string;
        processed_at: string | null;
      }[];
      stats: Record<string, number>;
    }>("/api/price-survey"),
  priceSurveyAction: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>("/api/price-survey", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createProduct: (payload: Partial<Product>) =>
    request<{ product: Product }>("/api/products", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateProduct: (id: string, payload: Partial<Product>) =>
    request<{ product: Product }>(`/api/products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteProduct: (id: string) =>
    request<{ ok: true }>(`/api/products/${id}`, { method: "DELETE" }),
  analyzeProduct: (images: { data: string; mediaType: string }[]) =>
    request<{
      draft: {
        name: string;
        brand: string;
        category: string;
        description: string;
        sellingPoints: string[];
        suggestedPrice: number;
        cost: number;
        stock: number;
        sku: string;
        unit: string;
        ocrText: string;
      };
      nameMatch: {
        id: string;
        sku: string;
        name: string;
        category: string;
        score: number;
        hasImage: boolean;
      } | null;
      nameCandidates: {
        id: string;
        sku: string;
        name: string;
        category: string;
        score: number;
        hasImage: boolean;
      }[];
    }>("/api/products/analyze", {
      method: "POST",
      body: JSON.stringify({ images }),
    }),
  searchProductImages: (payload: { name: string; category?: string }) =>
    request<{ images: { url: string; thumbnail: string | null; title: string; source: string | null }[]; query: string }>(
      "/api/products/search-image",
      { method: "POST", body: JSON.stringify(payload) }
    ),
  bulkPriceUpdate: (payload: { margin: number; scope: { type: string; value?: string }; branch?: string }) =>
    request<{ updated: number; skipped: number; margin: number; branch: string | null; totalAffected: number }>("/api/products/bulk-price", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  setProductImageFromUrl: (payload: { productId: string; url: string; addToGallery?: boolean }) =>
    request<{ ok: true; productId: string }>("/api/products/set-image-url", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  suggestProduct: (payload: { name: string; category?: string }) =>
    request<{
      suggestion: {
        description: string;
        sellingPoints: string[];
        category: string;
        suggestedPrice: number;
      };
    }>("/api/products/suggest", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Gallery (02 Sep 2026) — sistem galeri foto + kompres WebP
  galleryList: () => request<{ photos: GalleryPhoto[] }>("/api/gallery"),
  galleryUpload: (payload: {
    images: { data: string; mediaType: string }[];
    caption?: string;
    source?: string;
  }) =>
    request<{ photos: GalleryPhoto[] }>("/api/gallery", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  galleryUploadFiles: async (form: FormData) => {
    const res = await fetch("/api/gallery", {
      method: "POST",
      body: form,
      cache: "no-store",
    });
    if (res.status === 401) {
      redirectAfterSessionExpiry();
      throw new ApiError(401, await res.text());
    }
    const json = (await res.json().catch(() => null)) as { photos?: GalleryPhoto[] } | null;
    if (!res.ok) throw new ApiError(res.status, JSON.stringify(json));
    return { photos: json?.photos ?? [] };
  },
  galleryDelete: (id: string) =>
    request<{ ok: true }>(`/api/gallery/${id}`, { method: "DELETE" }),
  gallerySetAsProduct: (id: string, productId: string) =>
    request<{ ok: true }>(`/api/gallery/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ productId }),
      }),
  galleryUpdateAi: (id: string, payload: { aiName?: string; aiBrand?: string; aiCategory?: string; reviewStatus?: string }) =>
    request<{ ok: true }>(`/api/gallery/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  galleryPublish: (id: string) =>
    request<{ productId: string; productName: string; created: boolean }>("/api/gallery/publish", {
      method: "POST",
      body: JSON.stringify({ id }),
    }),
  galleryAutoName: (payload: { ids?: string[]; limit?: number; publish?: boolean }) =>
    request<{ processed: number; published: number; results: { id: string; name: string; status: string; score: number; branch: string; productId?: string; error?: string }[] }>(
      "/api/gallery/auto-name",
      { method: "POST", body: JSON.stringify(payload) }
    ),
  masterItems: (params: { q?: string; branch?: string; limit?: number } = {}) =>
    request<{ rows: { id: string; kode_barang: string; nama: string; kategori: string; supplier: string; harga_beli: number; margin: number; harga_jual: number; stok: number; cabang: string; barcode: string }[]; total: number; branches: Record<string, number> }>(
      `/api/master/items${query(params)}`
    ),
  masterImport: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/master/import", { method: "POST", body: form, cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error || "Gagal impor master");
    return json as { total: number; inserted: number; updated: number; skipped: number; branches: Record<string, number> };
  },
  syncPosMaster: () =>
    request<{
      ok: true;
      total: number;
      inserted: number;
      updated: number;
      branches: Record<string, { received: number; inserted: number; updated: number }>;
    }>("/api/master/sync-pos", { method: "POST", body: JSON.stringify({}) }),
  branchPrices: (ids: string[]) =>
    request<{ prices: Record<string, Record<string, { cost: number; price: number; stock: number }>> }>(
      `/api/products/branch-prices${query({ ids: ids.join(",") })}`
    ),

  // Orders
  orders: (params: { q?: string; status?: string; from?: string; to?: string; scope?: string } = {}) =>
    request<{ orders: Order[] }>(`/api/orders${query(params)}`),
  updateOrderStatus: (id: string, status: string) =>
    request<{ order: Order }>(`/api/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  createOrder: (payload: {
    customerId: string;
    items: { productId: string; qty: number }[];
    shipping?: number;
    discount?: number;
    paymentMethod?: string;
    source?: string;
  }) =>
    request<{ order: Order }>("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Customers
  customers: (params: { q?: string; tag?: string; stage?: string; cabang?: string; consent?: string; page?: number; pageSize?: number } = {}) =>
    request<{
      customers: Customer[];
      tags: string[];
      cabangs: string[];
      stages: string[];
      total: number;
      page: number;
      pageSize: number;
      consentCounts: { unknown: number; optedIn: number; optedOut: number };
    }>(`/api/customers${query(params)}`),
  importCustomers: (payload: {
    contacts: { name: string; wa: string; email?: string }[];
    consent?: "unknown" | "opted_in" | "opted_out";
    consentSource?: string;
  }) =>
    request<{
      imported: number;
      created: number;
      updated: number;
      duplicates: number;
      invalid: number;
      errors: { row: number; reason: string }[];
    }>("/api/customers/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateCustomer: (id: string, payload: Partial<Customer>) =>
    request<{ customer: Customer }>(`/api/customers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  customerNotes: (id: string) =>
    request<{ notes: { id: string; note: string; author: string; createdAt: string }[] }>(`/api/customers/${id}/notes`),
  addCustomerNote: (id: string, note: string, author = "") =>
    request<{ note: { id: string; note: string; author: string; createdAt: string } }>(`/api/customers/${id}/notes`, {
      method: "POST",
      body: JSON.stringify({ note, author }),
    }),
  customerOrders: (id: string) => request<{ orders: Order[] }>(`/api/customers/${id}/orders`),

  // Devices & agents
  devices: () => request<{ devices: Device[] }>("/api/devices"),
  createDevice: (payload: { name: string; number: string }) =>
    request<{ device: Device }>("/api/devices", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateDevice: (id: string, payload: Partial<Device> & { token?: string }) =>
    request<{ device: Device }>(`/api/devices/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteDevice: (id: string) =>
    request<{ ok: true }>(`/api/devices/${id}`, { method: "DELETE" }),
  deviceQr: (id: string) =>
    request<{ qr: string | null; status: string }>(`/api/devices/${id}/qr`),
  stopDeviceQr: (id: string) =>
    request<{ ok: true }>(`/api/devices/${id}/qr`, { method: "DELETE" }),
  deviceLogs: (id: string) =>
    request<{
      logs: { id: string; deviceId: string; event: string; detail: string; createdAt: string }[];
    }>(`/api/devices/${id}/logs`),
  agents: () => request<{ agents: Agent[] }>("/api/agents"),
  createAgent: (payload: Partial<Agent> & { password?: string }) =>
    request<{ agent: Agent }>("/api/agents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAgent: (id: string, payload: Partial<Agent> & { password?: string }) =>
    request<{ agent: Agent }>(`/api/agents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAgent: (id: string) =>
    request<{ ok: true }>(`/api/agents/${id}`, { method: "DELETE" }),
  agentPerformance: () => request<{ performance: import("./types").AgentPerformance[] }>("/api/agents/performance"),

  // Chat
  conversations: (params: { q?: string; status?: string; device?: string } = {}) =>
    request<{ conversations: Conversation[]; deviceFilters?: import("./types").DeviceFilter[] }>(
      `/api/conversations${query(params)}`
    ),
  conversation: (id: string) =>
    request<{ conversation: Conversation; messages: ChatMessage[] }>(
      `/api/conversations/${id}`
    ),
  updateConversationStatus: (id: string, status: string) =>
    request<{ conversation: Conversation }>(`/api/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  // 15 Okt 2026 (perintah Kapten): kontrol handoff dari UI.
  updateConversationHandoff: (id: string, handoff: boolean) =>
    request<{ conversation: Conversation }>(`/api/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ handoff }),
    }),
  sendMessage: (id: string, body: string) =>
    request<{ message: ChatMessage }>(`/api/conversations/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),
  markRead: (id: string) =>
    request<{ ok: true }>(`/api/conversations/${id}/read`, { method: "POST" }),

  // AI agent (legacy single config)
  aiAgent: () => request<{ agent: AiAgent | null }>("/api/ai-agent"),
  updateAiAgent: (payload: Partial<AiAgent>) =>
    request<{ agent: AiAgent }>("/api/ai-agent", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // AI agents (full module)
  aiAgents: () =>
    request<{
      agents: (import("./types").AiAgentConfig & {
        totalChats: number;
        autoReplied: number;
        escalated: number;
      })[];
    }>("/api/ai-agents"),
  aiAgentPresets: () =>
    request<{
      presets: {
        key: "ikiko" | "nevra";
        role: "cs" | "sales";
        name: string;
        description: string;
        tone: string;
        language: string;
        provider: string;
        model: string;
        basePrompt: string;
        rules: string;
        knowledge: string;
        allowedActions: string[];
        prohibitions: string[];
      }[];
    }>("/api/ai-agents/presets"),
  createAiAgent: (payload: Partial<import("./types").AiAgentConfig>) =>
    request<{ agent: import("./types").AiAgentConfig; apiKey?: string }>("/api/ai-agents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAiAgentConfig: (id: string, payload: Partial<import("./types").AiAgentConfig>) =>
    request<{ agent: import("./types").AiAgentConfig; apiKey?: string }>(`/api/ai-agents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAiAgent: (id: string) =>
    request<{ ok: true }>(`/api/ai-agents/${id}`, { method: "DELETE" }),
  testAiAgent: (id: string, message: string) =>
    request<{ reply: string }>(`/api/ai-agents/${id}/test`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  aiAgentLogs: (id: string) =>
    request<{ logs: import("./types").AiAgentLog[] }>(`/api/ai-agents/${id}/logs`),
  aiAgentPerformance: () =>
    request<{ performance: import("./types").AiAgentPerformance[] }>(
      "/api/ai-agents/performance"
    ),

  // Broadcast
  broadcasts: () => request<{ broadcasts: Broadcast[] }>("/api/broadcasts"),
  createBroadcast: (payload: Partial<Broadcast> & { customerIds?: string[] }) =>
    request<{ broadcast: Broadcast }>("/api/broadcasts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateBroadcast: (id: string, payload: Partial<Broadcast>) =>
    request<{ broadcast: Broadcast }>(`/api/broadcasts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  generateBroadcastDraft: (payload: { agentId: string; context: string }) =>
    request<{ title: string; body: string }>("/api/broadcasts/ai-draft", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteBroadcast: (id: string) =>
    request<{ ok: true }>(`/api/broadcasts/${id}`, { method: "DELETE" }),

  // Template broadcast (anti-ban: pesan pendek, semua kiriman dari template)
  templates: () => request<{ templates: Template[] }>("/api/templates"),
  createTemplate: (payload: Partial<Template>) =>
    request<{ template: Template }>("/api/templates", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTemplate: (id: string, payload: Partial<Template>) =>
    request<{ template: Template }>(`/api/templates/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteTemplate: (id: string) =>
    request<{ ok: true }>(`/api/templates/${id}`, { method: "DELETE" }),

  // Auth (22 Agu 2026)
  authMe: () =>
    request<{ user: { id: string; email: string; name: string; role: string; agentRole?: string } | null }>("/api/auth/me"),
  authLogout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),

  // Reports
  reportSummary: (range: string) =>
    request<{ summary: ReportSummary; revenue: RevenuePoint[] }>(
      `/api/reports/summary${query({ range })}`
    ),

  // Settings
  settings: () =>
    request<{
      settings: Settings;
      providers: import("./types").AiProviderConfig[];
      webhookSecrets: { paymentWebhookSecretSet: boolean; metaAppSecretSet: boolean };
      socialAutoReply: import("./types").SocialAutoReplyStatus;
    }>("/api/settings"),
  updateSettings: (
    payload: Partial<Settings> & {
      providers?: { provider: string; key?: string; clearKey?: boolean; active?: boolean }[];
      metaAppSecret?: string;
      metaVerifyToken?: string;
      metaPageAccessToken?: string;
      tiktokClientSecret?: string;
      tiktokAccessToken?: string;
      tiktokVerifyToken?: string;
    }
  ) =>
    request<{
      settings: Settings;
      providers: import("./types").AiProviderConfig[];
      socialAutoReply: import("./types").SocialAutoReplyStatus;
    }>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  testAiProvider: async (payload: { provider: string; model?: string; message?: string }) => {
    const res = await fetchApi("/api/ai-providers/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      provider?: string;
      model?: string;
      reply?: string;
      error?: string;
    } | null;
    if (!json) throw new Error(`API ${res.status}: respons tidak valid`);
    return json;
  },

  // Audit log
  auditLogs: () => request<{ logs: AuditLog[] }>("/api/audit-logs"),
};