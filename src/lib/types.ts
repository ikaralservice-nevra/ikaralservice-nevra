export type DeviceStatus = "connected" | "connecting" | "disconnected";

export type ChatStatus = "unread" | "read" | "replied" | "resolved";

export type OrderStatus =
  | "created"
  | "pending_payment"
  | "paid"
  | "shipped"
  | "completed"
  | "cancelled"
  | "refunded"
  | "expired";

export type AgentRole = "owner" | "admin" | "agent" | "kasir" | "teknisi";

export type AgentStatus = "online" | "offline" | "busy";

export type DeviceConnectionType = "qr" | "cloud";

export interface Device {
  id: string;
  name: string;
  number: string;
  status: DeviceStatus;
  battery: number;
  lastSeen: string;
  connectionType: DeviceConnectionType;
  wabaId: string;
  phoneNumberId: string;
  hasToken: boolean;
  verifyToken: string;
  webhookVerified: boolean;
  agentIds: string[];
  paired: boolean;
  aiPaused: boolean;
  /** 31 Agu 2026: label cabang (Palu / Manado-Tondano / Admin-Pusat). */
  store: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  price: number;
  /** Harga modal hanya tersedia dari endpoint privat owner/admin. */
  cost?: number;
  brand: string;
  stock: number;
  category: string;
  active: boolean;
  image: string | null;
  sold: number;
  sellingPoints: string;
  unit: string;
  createdAt: string;
}

/** 02 Sep 2026: Galeri foto — foto produk & upload, otomatis dikompres ke WebP. */
export interface GalleryPhoto {
  id: string;
  productId: string | null;
  productName: string | null;
  name: string;
  caption: string;
  /** Data WebP lengkap (base64). Untuk preview grid pakai `thumb`. */
  data?: string;
  /** Thumbnail WebP kecil (base64) agar grid ringan. */
  thumb: string;
  mediaType: string;
  width: number;
  height: number;
  sizeBytes: number;
  originalBytes: number;
  source: string;
  /** Nama file asli (utk video/audio/dokumen). */
  fileName: string;
  /** Path relatif file di disk (utk video/audio/dokumen). */
  filePath: string;
  createdAt: string;
  /** 28 Okt 2026 — hasil pipeline Master Barang. */
  aiName?: string;
  aiBrand?: string;
  aiCategory?: string;
  aiKeyText?: string;
  aiConfidence?: number;
  aiModel?: string;
  aiSource?: string;
  reviewStatus?: string;
  masterItemId?: string;
  masterScore?: number;
  masterBranch?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  wa: string;
  email: string | null;
  tag: string | null;
  source: string;
  totalSpent: number;
  orderCount: number;
  /** F2 23 Agu 2026: alamat pengiriman & catatan (diisi AI saat order / manual). */
  address: string;
  city: string;
  notes: string;
  /** 31 Agu 2026: CRM — nomor WA asal (device), cabang & pipeline stage. */
  deviceId: string;
  deviceNumber: string | null;
  cabang: string | null;
  /** 29 Sep 2026: kanal asal customer (dari devices.connection_type). */
  channel?: string | null;
  stage: string;
  broadcastConsent: "unknown" | "opted_in" | "opted_out";
  broadcastConsentAt: string | null;
  broadcastConsentSource: string;
  lastActivity: string | null;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  direction: "in" | "out";
  body: string;
  from: string;
  kind: "text" | "image" | "audio" | "video" | "document" | "location" | "contact" | "sticker" | "order" | "payment" | "system";
  createdAt: string;
  agentId: string | null;
  mediaUrl?: string | null;
  mediaMime?: string | null;
  mediaName?: string | null;
  mediaError?: string | null;
}

export interface Conversation {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  wa: string;
  lastMessage: string;
  lastMessageAt: string;
  unread: number;
  status: ChatStatus;
  assignedAgentId: string | null;
  tags: string[];
  /** true = AI dihentikan untuk percakapan ini, manusia yang pegang. */
  handoff?: boolean;
  /** F2 23 Agu 2026: skor lead (0-100+) — badge 🔥 Hot saat ≥70. */
  leadScore?: number;
  /** Line/device WA yang melayani percakapan ini (untuk filter & badge nomor). */
  deviceId?: string | null;
  deviceName?: string | null;
  deviceNumber?: string | null;
  deviceStore?: string | null;
  /** 29 Sep 2026: kanal percakapan (dari devices.connection_type) — 'instagram' | 'qr' | 'baileys' | 'cloud'. */
  channel?: string | null;
}

export interface DeviceFilter {
  id: string;
  name: string;
  number: string | null;
  store: string | null;
  count: number;
  /** 29 Sep 2026: kanal device (instagram / whatsapp) untuk label dropdown. */
  channel?: string | null;
}

export interface OrderItem {
  productId: string;
  productName: string;
  price: number;
  qty: number;
}

export interface Order {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  phone: string;
  items: OrderItem[];
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  status: OrderStatus;
  paymentMethod: string;
  paymentUrl: string;
  source: "chat" | "manual" | "broadcast";
  assignedAgentId: string | null;
  createdAt: string;
  paidAt: string | null;
  expiredAt: string | null;
  cancelledAt: string | null;
}

export interface Agent {
  id: string;
  name: string;
  email: string;
  role: AgentRole;
  status: AgentStatus;
  avatar: string | null;
  conversationsHandled: number;
  salesClosed: number;
  joinedAt: string;
  /** true kalau agent sudah punya password login (hash TIDAK pernah dikirim). */
  hasPassword?: boolean;
}

export interface AiAgent {
  id: string;
  name: string;
  model: string;
  persona: string;
  temperature: number;
  active: boolean;
  autoReply: boolean;
  takeOrder: boolean;
  closeSale: boolean;
  handoffKeyword: string;
  currency: string;
  createdAt: string;
}

export interface ProductScope {
  mode: "all" | "categories" | "products";
  categories: string[];
  productIds: string[];
}

export interface EscalationRule {
  trigger: string;
  threshold?: number;
  action: "escalate";
}

export interface ScheduleDay {
  day: string;
  start: string;
  end: string;
}

export interface AiAgentConfig {
  id: string;
  name: string;
  description: string;
  tone: string;
  language: string;
  provider: string;
  model: string;
  basePrompt: string;
  rules: string;
  knowledge: string;
  productScope: ProductScope;
  priceSource: string;
  waNumbers: string[];
  schedule: ScheduleDay[];
  timezone: string;
  escalationRules: EscalationRule[];
  allowedActions: string[];
  prohibitions: string[];
  /** F1 23 Agu 2026: SOP penjualan (upsell/cross-sell/varian) — disinkronkan ke dock agent. */
  salesSop: Record<string, unknown>;
  /** 30 Agu 2026: identitas toko agent (alamat WAJIB diisi sebelum simpan). */
  storeName: string;
  storeAddress: string;
  /** Media/foto/dokumen yang bisa dipelajari &/atau dikirim agent. */
  media: AgentMediaItem[];
  /** Link referensi (promo, sosmed, dll) yang dipelajari &/atau dikirim agent. */
  referenceLinks: AgentLinkItem[];
  /** Instruksi mendadak (TIBA-TIBA) dari owner — di-inject prioritas #1. */
  liveDirection: string;
  /** Aturan handoff antar agent (intent → target). */
  handoffRouting: AgentHandoffRule[];
  active: boolean;
  createdAt: string;
  /** API key agent untuk membaca katalog harga, stok, dan foto produk. Nilai rahasia tidak pernah dikirim ke browser. */
  hasApiKey?: boolean;
  /** Hak akses data agent; default semua false untuk agent lama/baru. */
  dataAccess: AgentDataAccess;
}

export interface AgentDataAccess {
  catalogMaster: boolean;
  servicePricelist: boolean;
  productMedia: boolean;
}

export interface AgentMediaItem {
  name: string;
  kind: "image" | "document" | "link";
  url: string;
  canSend: boolean;
}

export interface AgentLinkItem {
  label: string;
  url: string;
  canSend: boolean;
}

export interface AgentHandoffRule {
  intent: string;
  targetName: string;
  targetWa: string;
}

export interface AiAgentLog {
  id: string;
  agentId: string;
  conversationId: string | null;
  direction: "in" | "out";
  kind: string;
  body: string;
  createdAt: string;
}

export interface AiAgentPerformance {
  agentId: string;
  agentName: string;
  totalChats: number;
  autoReplied: number;
  escalated: number;
  convertedOrders: number;
}

export interface Broadcast {
  id: string;
  title: string;
  body: string;
  channel: "whatsapp" | "email";
  audienceCount: number;
  sentCount: number;
  status: "draft" | "scheduled" | "sending" | "sent" | "failed" | "paused";
  scheduledAt: string | null;
  createdAt: string;
  deviceId?: string;
  templateId?: string;
  audienceMode?: "selected" | "all_opted_in";
  audienceLimit?: number | null;
}

export interface Template {
  id: string;
  name: string;
  body: string;
  category: string;
  channel: string;
  usedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
  ip: string;
  createdAt: string;
}

export interface Settings {
  id: string;
  storeName: string;
  storeDescription: string;
  currency: string;
  whatsappNumber: string;
  autoReplyGreeting: string;
  paymentGateway: string;
  handoffKeyword: string;
  timezone: string;
  language: string;
  emailNotifications: boolean;
  webhookUrl: string;
  /** F3 23 Agu 2026: teks/URL QRIS statis toko (dikirim AI saat order). */
  paymentQrisText: string;
  /** F5 23 Agu 2026: URL engine omnichannel (try-post). Token TIDAK pernah diekspos ke client. */
  omniBaseUrl: string;
  visionProvider: string;
  visionModel: string;
  textProvider: string;
  textModel: string;
  /** 08 Sep 2026: sumber pengetahuan eksternal (SearXNG) utk edukasi agent. */
  knowledgeSearchEnabled: boolean;
  knowledgeSearchUrl: string;
  /** 28 Sep 2026: auto-reply sosial (Meta/TikTok) — saklar utama & id non-secret. */
  socialAutoReplyEnabled: boolean;
  metaPageId: string;
  igBusinessAccountId: string;
  tiktokClientKey: string;
  /** 07 Des 2026: mesin AI — "api" (provider API key) atau "agent" (OpenClaw gateway). */
  aiEngine: "api" | "agent";
  updatedAt: string;
}

export interface AiProviderConfig {
  provider: string;
  active: boolean;
  hasKey: boolean;
  updatedAt: string;
}

/** 28 Sep 2026: status konfigurasi auto-reply sosial (Meta + TikTok). */
export interface SocialAutoReplyStatus {
  enabled: boolean;
  pageAccessTokenSet: boolean;
  pageId: string;
  igBusinessAccountId: string;
  verifyTokenSet: boolean;
  tiktok: {
    accessTokenSet: boolean;
    clientSecretSet: boolean;
    clientKey: string;
    verifyTokenSet: boolean;
  };
}

export interface DashboardStat {
  revenue: number;
  revenueDelta: number;
  orders: number;
  ordersDelta: number;
  customers: number;
  customersDelta: number;
  conversations: number;
  conversationsDelta: number;
  unreadChats: number;
}

/** Ringkasan operasional nyata untuk antrean pelayanan dan aktivitas AI agent. */
export interface DashboardOperations {
  summary: {
    priorityCount: number;
    unreadCount: number;
    handoffCount: number;
    hotLeadCount: number;
    aiMessages24h: number;
    aiReplies24h: number;
    aiEscalations24h: number;
    aiFailures24h: number;
  };
  priorities: DashboardPriorityConversation[];
  agents: DashboardAgentActivity[];
  events: DashboardActivityEvent[];
}

export interface DashboardPriorityConversation {
  conversationId: string;
  customerId: string;
  customerName: string;
  phone: string;
  lastMessage: string;
  lastMessageAt: string;
  unread: number;
  handoff: boolean;
  leadScore: number;
  assignedAgentId: string | null;
  assignedAgentName: string | null;
  deviceName: string | null;
  priorityScore: number;
  reasons: string[];
}

export interface DashboardAgentActivity {
  agentId: string;
  agentName: string;
  active: boolean;
  totalMessages24h: number;
  autoReplies24h: number;
  escalations24h: number;
  failures24h: number;
  lastActivityAt: string | null;
}

export interface DashboardActivityEvent {
  id: string;
  type: string;
  title: string;
  detail: string;
  createdAt: string;
}

export interface RevenuePoint {
  label: string;
  revenue: number;
  orders: number;
}

export interface CategoryStat {
  category: string;
  sales: number;
}

export interface AgentPerformance {
  agentId: string;
  agentName: string;
  conversations: number;
  closed: number;
  revenue: number;
  /** 28 Okt 2026: metrik booking service iKiko (bukan omzet produk). */
  bookings?: number;
  kupon?: number;
}

export interface ReportSummary {
  totalRevenue: number;
  totalOrders: number;
  totalItems: number;
  avgOrderValue: number;
  totalCustomers: number;
  newCustomers: number;
  paidOrders: number;
  conversionRate: number;
}