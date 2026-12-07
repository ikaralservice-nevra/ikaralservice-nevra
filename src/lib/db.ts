import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { RUNTIME_DATA_DIR } from "./runtime-paths";

const DATA_DIR = RUNTIME_DATA_DIR;
const DB_PATH = path.join(DATA_DIR, "ikaral.db");

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 10000;");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

export function nowIso(offsetDays = 0, hour = 0, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export function isoMinusDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

export function ensureSchema() {
  const conn = getDb();
  conn.exec(`
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'disconnected',
      battery INTEGER NOT NULL DEFAULT 100,
      last_seen TEXT
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price INTEGER NOT NULL DEFAULT 0,
      cost REAL NOT NULL DEFAULT 0,
      brand TEXT NOT NULL DEFAULT '',
      stock INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT 'Umum',
      active INTEGER NOT NULL DEFAULT 1,
      image TEXT,
      sold INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      wa TEXT NOT NULL UNIQUE,
      email TEXT,
      tag TEXT,
      source TEXT NOT NULL DEFAULT 'chat',
      total_spent INTEGER NOT NULL DEFAULT 0,
      order_count INTEGER NOT NULL DEFAULT 0,
      last_activity TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      last_message TEXT NOT NULL DEFAULT '',
      last_message_at TEXT NOT NULL,
      unread INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'unread',
      assigned_agent_id TEXT,
      tags TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id),
      direction TEXT NOT NULL,
      body TEXT NOT NULL,
      sender TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'text',
      created_at TEXT NOT NULL,
      agent_id TEXT,
      media_path TEXT NOT NULL DEFAULT '',
      media_mime TEXT NOT NULL DEFAULT '',
      media_name TEXT NOT NULL DEFAULT '',
      media_size INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      items TEXT NOT NULL,
      subtotal INTEGER NOT NULL DEFAULT 0,
      shipping INTEGER NOT NULL DEFAULT 0,
      discount INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'created',
      payment_method TEXT NOT NULL DEFAULT 'transfer',
      payment_url TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'chat',
      assigned_agent_id TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT,
      expired_at TEXT
    );

    -- 08 Sep 2026 (perintah Kapten): MEMORY JANGKA PANJANG per customer —
    -- ringkasan permanen (produk diminati, intent, order) + waktu interaksi
    -- terakhir. Dipakai utk sapaan kerinduan & konteks repeat customer.
    CREATE TABLE IF NOT EXISTS customer_memories (
      customer_id TEXT PRIMARY KEY REFERENCES customers(id),
      summary TEXT NOT NULL DEFAULT '{}',
      message_count INTEGER NOT NULL DEFAULT 0,
      order_count INTEGER NOT NULL DEFAULT 0,
      last_intent TEXT NOT NULL DEFAULT '',
      intent_kind TEXT NOT NULL DEFAULT '',
      days_since_prev INTEGER NOT NULL DEFAULT 0,
      last_interaction_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'agent',
      status TEXT NOT NULL DEFAULT 'offline',
      avatar TEXT,
      conversations_handled INTEGER NOT NULL DEFAULT 0,
      sales_closed INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL,
      api_key_enc TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ai_agent (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      model TEXT NOT NULL,
      persona TEXT NOT NULL,
      temperature REAL NOT NULL DEFAULT 0.7,
      active INTEGER NOT NULL DEFAULT 1,
      auto_reply INTEGER NOT NULL DEFAULT 1,
      take_order INTEGER NOT NULL DEFAULT 1,
      close_sale INTEGER NOT NULL DEFAULT 1,
      handoff_keyword TEXT NOT NULL DEFAULT 'admin',
      currency TEXT NOT NULL DEFAULT 'IDR',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_providers (
      provider TEXT PRIMARY KEY,
      api_key_enc TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ai_agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      tone TEXT NOT NULL DEFAULT 'friendly',
      language TEXT NOT NULL DEFAULT 'id',
      model TEXT NOT NULL DEFAULT 'gpt-4o-mini',
      base_prompt TEXT NOT NULL,
      rules TEXT NOT NULL DEFAULT '',
      knowledge TEXT NOT NULL DEFAULT '',
      product_scope TEXT NOT NULL DEFAULT '[]',
      price_source TEXT NOT NULL DEFAULT 'catalog',
      wa_numbers TEXT NOT NULL DEFAULT '[]',
      schedule TEXT NOT NULL DEFAULT '[]',
      timezone TEXT NOT NULL DEFAULT 'Asia/Makassar',
      escalation_rules TEXT NOT NULL DEFAULT '[]',
      allowed_actions TEXT NOT NULL DEFAULT '[]',
      prohibitions TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_agent_logs (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      conversation_id TEXT,
      direction TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'auto',
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wa_connection_logs (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      event TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS broadcasts (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'whatsapp',
      audience_count INTEGER NOT NULL DEFAULT 0,
      sent_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      scheduled_at TEXT,
      template_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    -- 22 Agu 2026: Modul Broadcast anti-ban — template pesan & log pengiriman
    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'promo',
      channel TEXT NOT NULL DEFAULT 'whatsapp',
      used_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS broadcast_logs (
      id TEXT PRIMARY KEY,
      broadcast_id TEXT NOT NULL,
      device_id TEXT NOT NULL DEFAULT '',
      wa_number TEXT NOT NULL,
      status TEXT NOT NULL,
      error TEXT NOT NULL DEFAULT '',
      sent_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_broadcast_logs_number ON broadcast_logs (wa_number, sent_at);
    CREATE INDEX IF NOT EXISTS idx_broadcast_logs_device ON broadcast_logs (device_id, sent_at);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      detail TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL
    );

    -- 02 Sep 2026: Galeri foto (system) — semua foto produk & upload, dikompres
    -- otomatis ke WebP (ringan). Foto bisa diakses agent AI (dipakai kirim WA).
    CREATE TABLE IF NOT EXISTS gallery (
      id TEXT PRIMARY KEY,
      product_id TEXT,
      name TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      thumb TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'image/webp',
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      original_bytes INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'upload',
      file_name TEXT NOT NULL DEFAULT '',
      file_path TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      store_name TEXT NOT NULL,
      store_description TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'IDR',
      whatsapp_number TEXT NOT NULL,
      auto_reply_greeting TEXT NOT NULL,
      payment_gateway TEXT NOT NULL,
      handoff_keyword TEXT NOT NULL,
      timezone TEXT NOT NULL,
      language TEXT NOT NULL,
      email_notifications INTEGER NOT NULL DEFAULT 1,
      webhook_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
  `);

  // Lightweight migrations for columns added after initial release.
  addColumnIfMissing(conn, "products", "selling_points", "selling_points TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "products", "unit", "unit TEXT NOT NULL DEFAULT 'pcs'");

  // 08 Sep 2026: login human agent — kolom password (hash scrypt, sama dgn users).
  // NULL = agent belum punya password (tidak bisa login dashboard).
  addColumnIfMissing(conn, "agents", "password_hash", "password_hash TEXT");

  // AI provider config columns.
  addColumnIfMissing(conn, "ai_agents", "provider", "provider TEXT NOT NULL DEFAULT 'deepseek'");
  // 02 Sep 2026: default vision diprioritaskan ke OpenAI (gpt-5-nano = murah & hasil
  // maksimal utk OCR produk). Gemini/DeepSeek tetap bisa dipilih di Pengaturan.
  addColumnIfMissing(conn, "settings", "vision_provider", "vision_provider TEXT NOT NULL DEFAULT 'openai'");
  addColumnIfMissing(conn, "settings", "vision_model", "vision_model TEXT NOT NULL DEFAULT 'gpt-5-nano'");
  addColumnIfMissing(conn, "settings", "text_provider", "text_provider TEXT NOT NULL DEFAULT 'deepseek'");
  addColumnIfMissing(conn, "settings", "text_model", "text_model TEXT NOT NULL DEFAULT 'deepseek-chat'");

  // 02 Sep 2026: dorong pengguna lama ke OpenAI. Gemini 2.5/2.0 bekas default sudah
  // tak tersedia utk user baru — alihkan otomatis kalau masih pakai model lama itu.
  conn
    .prepare(
      `UPDATE settings SET vision_provider = 'openai', vision_model = 'gpt-5-nano'
       WHERE vision_provider IN ('gemini','') AND (vision_model = '' OR vision_model = 'gemini-2.0-flash')`
    )
    .run();

  // WhatsApp connection config columns.
  addColumnIfMissing(conn, "devices", "connection_type", "connection_type TEXT NOT NULL DEFAULT 'qr'");
  // 08 Sep 2026: intent_kind = sparepart | aksesoris | '' (klasifikasi beli customer).
  addColumnIfMissing(conn, "devices", "waba_id", "waba_id TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "devices", "phone_number_id", "phone_number_id TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "devices", "token_enc", "token_enc TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "devices", "verify_token", "verify_token TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "devices", "webhook_verified", "webhook_verified INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "devices", "agent_ids", "agent_ids TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(conn, "devices", "paired", "paired INTEGER NOT NULL DEFAULT 0");
  // 21 Agu 2026: tombol pause AI per nomor — saat 1, auto-reply AI dimatikan
  // untuk device ini (pesan tetap masuk inbox, hanya balasan AI yang berhenti).
  addColumnIfMissing(conn, "devices", "ai_paused", "ai_paused INTEGER NOT NULL DEFAULT 0");

  // 01 Nov 2026: cache kontak phonebook WA per device (isi dari event
  // contacts.upsert saat koneksi — roster penuh dikirim WhatsApp tiap fresh connect).
  conn.exec(`
    CREATE TABLE IF NOT EXISTS wa_contacts (
      device_id TEXT NOT NULL,
      jid TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      notify TEXT NOT NULL DEFAULT '',
      saved INTEGER NOT NULL DEFAULT 0,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      PRIMARY KEY (device_id, jid)
    );
  `);
  conn.exec(`CREATE INDEX IF NOT EXISTS idx_wa_contacts_device ON wa_contacts (device_id, last_seen_at);`);

  // Multi-nomor support (21 Agu 2026): setiap percakapan/pesan/broadcast
  // diikat ke device (nomor WA) asalnya agar nomor berbeda tidak campur.
  addColumnIfMissing(conn, "conversations", "device_id", "device_id TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "messages", "device_id", "device_id TEXT NOT NULL DEFAULT ''");
  // 12 Sep 2026: media pesan masuk disimpan di disk, metadata tetap di SQLite.
  addColumnIfMissing(conn, "messages", "media_path", "media_path TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "messages", "media_mime", "media_mime TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "messages", "media_name", "media_name TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "messages", "media_size", "media_size INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "messages", "media_error", "media_error TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "broadcasts", "device_id", "device_id TEXT NOT NULL DEFAULT ''");

  // 03 Sep 2026: galeri multi-media (foto/video/audio/dokumen) — file besar disimpan di disk.
  addColumnIfMissing(conn, "gallery", "file_name", "file_name TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "file_path", "file_path TEXT NOT NULL DEFAULT ''");
  // 26 Okt 2026 (J3): label AI untuk galeri — dry-run dulu, rename di J4.
  addColumnIfMissing(conn, "gallery", "original_name", "original_name TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_name", "ai_name TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_brand", "ai_brand TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_category", "ai_category TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_key_text", "ai_key_text TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_confidence", "ai_confidence REAL NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "gallery", "ai_raw", "ai_raw TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_model", "ai_model TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_processed_at", "ai_processed_at TEXT");
  addColumnIfMissing(conn, "gallery", "review_status", "review_status TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "file_hash", "file_hash TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "renamed_at", "renamed_at TEXT");
  addColumnIfMissing(conn, "gallery", "renamed_by", "renamed_by TEXT NOT NULL DEFAULT ''");
  // 26 Okt 2026: impor foto dari produk.ikaral.id — simpan ID/SKU sumber untuk matching.
  addColumnIfMissing(conn, "gallery", "external_id", "external_id TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "external_sku", "external_sku TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "external_name", "external_name TEXT NOT NULL DEFAULT ''");
  // 03 Sep 2026: gerbang izin tulis agent (transaksi) — default OFF utk keselamatan.
  addColumnIfMissing(conn, "settings", "agent_write_enabled", "agent_write_enabled INTEGER NOT NULL DEFAULT 0");
  // 12 Sep 2026: API key privat per AI agent, terenkripsi AES-256-GCM.
  addColumnIfMissing(conn, "ai_agents", "api_key_enc", "api_key_enc TEXT NOT NULL DEFAULT ''");
  // 12 Sep 2026: scope akses data agent. Default OFF agar agent lama tidak
  // mendapatkan akses baru secara otomatis setelah migrasi.
  conn.exec(`
    CREATE TABLE IF NOT EXISTS ai_agent_data_access (
      agent_id TEXT PRIMARY KEY REFERENCES ai_agents(id) ON DELETE CASCADE,
      catalog_master INTEGER NOT NULL DEFAULT 0,
      service_pricelist INTEGER NOT NULL DEFAULT 0,
      product_media INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);
  conn.exec(`
    INSERT OR IGNORE INTO ai_agent_data_access (agent_id, catalog_master, service_pricelist, product_media, updated_at)
    SELECT id, 0, 0, 0, created_at FROM ai_agents;
  `);
  // 12 Sep 2026: API key per agent eksternal/human, terenkripsi bila digunakan.
  addColumnIfMissing(conn, "agents", "api_key_enc", "api_key_enc TEXT NOT NULL DEFAULT ''");

  // 21 Agu 2026: human handoff (AI berhenti balas, manusia ambil alih) & follow-up.
  addColumnIfMissing(conn, "conversations", "handoff", "handoff INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "conversations", "last_followup_at", "last_followup_at TEXT");

  // 22 Agu 2026: follow-up cepat (nudge) — agent follow-up bbrp detik setelah
  // AI menjawab lalu customer diam. Terpisah dari last_followup_at (>24 jam).
  addColumnIfMissing(conn, "conversations", "last_nudge_at", "last_nudge_at TEXT");

  // 22 Agu 2026: modul broadcast — template pesan (anti-ban).
  addColumnIfMissing(conn, "broadcasts", "template_id", "template_id TEXT NOT NULL DEFAULT ''");

  // 23 Agu 2026: F1 SALES ENGINE — kuota harga anti-spam, varian produk,
  // out-of-hours reply, SOP penjualan agent (dock sync).
  addColumnIfMissing(conn, "products", "variant_group", "variant_group TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "conversations", "ooo_replied_at", "ooo_replied_at TEXT");
  // 16 Okt 2026 (perintah Kapten): follow-up berjenjang sales — 0=belum, 1=udah
  // follow-up 1 jam, 2=udah follow-up besok. Reset ke 0 saat customer balas.
  addColumnIfMissing(conn, "conversations", "followup_stage", "followup_stage INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "ai_agents", "sales_sop", "sales_sop TEXT NOT NULL DEFAULT ''");
  // 30 Agu 2026: identitas toko per agent (alamat WAJIB) + media & link agent
  // (bisa dikirim ke customer vs hanya dipelajari) + routing handoff antar agent.
  addColumnIfMissing(conn, "ai_agents", "store_name", "store_name TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "ai_agents", "store_address", "store_address TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "ai_agents", "media", "media TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(conn, "ai_agents", "reference_links", "reference_links TEXT NOT NULL DEFAULT '[]'");
  // 08 Sep 2026: instruksi mendadak (TIBA-TIBA) dari owner — di-inject prioritas #1.
  addColumnIfMissing(conn, "ai_agents", "live_direction", "live_direction TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "ai_agents", "handoff_routing", "handoff_routing TEXT NOT NULL DEFAULT '[]'");

  // 09 Okt 2026 — NEVRA COD (perintah Kapten): koordinat & status alur COD.
  addColumnIfMissing(conn, "orders", "location_lat", "location_lat REAL");
  addColumnIfMissing(conn, "orders", "location_lng", "location_lng REAL");
  addColumnIfMissing(conn, "orders", "cod_state", "cod_state TEXT NOT NULL DEFAULT 'draft'");
  addColumnIfMissing(conn, "orders", "cod_courier", "cod_courier TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "orders", "cod_bukti_path", "cod_bukti_path TEXT NOT NULL DEFAULT ''");
  // 11 Okt 2026 — KUPON ORDER (perintah Kapten): file kupon PNG per order.
  addColumnIfMissing(conn, "orders", "kupon_path", "kupon_path TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "orders", "ongkir_est", "ongkir_est INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "orders", "distance_m", "distance_m INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "customers", "lat", "lat REAL");
  addColumnIfMissing(conn, "customers", "lng", "lng REAL");
  addColumnIfMissing(conn, "settings", "store_lat", "store_lat REAL");
  addColumnIfMissing(conn, "settings", "store_lng", "store_lng REAL");
  addColumnIfMissing(conn, "settings", "store_locations", "store_locations TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(conn, "settings", "service_area", "service_area TEXT NOT NULL DEFAULT '[]'");

  // 09 Okt 2026 — MEMORY NEVRA (perintah Kapten): order tertunda (menunggu lokasi)
  // & riwayat nego/deal harga per customer.
  conn.exec(`
    CREATE TABLE IF NOT EXISTS pending_orders (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      device_id TEXT NOT NULL DEFAULT '',
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
  `);
  conn.exec(`
    CREATE TABLE IF NOT EXISTS customer_deal_logs (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      product_name TEXT NOT NULL DEFAULT '',
      initial_price REAL,
      deal_price REAL,
      qty INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'nego',
      order_id TEXT,
      created_at TEXT NOT NULL
    );
  `);
  addColumnIfMissing(conn, "settings", "memory_retention_days", "memory_retention_days INTEGER NOT NULL DEFAULT 90");
  addColumnIfMissing(conn, "settings", "recap_last_date", "recap_last_date TEXT NOT NULL DEFAULT ''");
  conn.exec(`
    CREATE TABLE IF NOT EXISTS price_queries (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      category TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(customer_id, category)
    );
  `);
  // 26 Okt 2026 (perintah Kapten): tugas restock ke manusia — agent sales tidak
  // boleh bilang "kosong"; barang dicarikan admin/toko lokal 1–3 jam.
  // 28 Okt 2026 (perintah Kapten): BOOKING SERVICE iKiko — kupon booking,
  // komplain, dan home service. TERPISAH dari orders produk Nevra supaya
  // stok/omzet/COD tidak tersentuh.
  conn.exec(`
    CREATE TABLE IF NOT EXISTS service_bookings (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      conversation_id TEXT NOT NULL DEFAULT '',
      customer_id TEXT NOT NULL DEFAULT '',
      device_id TEXT NOT NULL DEFAULT '',
      agent_id TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'whatsapp',
      customer_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      complaint TEXT NOT NULL DEFAULT '',
      actual_damage TEXT NOT NULL DEFAULT '',
      condition_note TEXT NOT NULL DEFAULT '',
      est_cost TEXT NOT NULL DEFAULT '',
      est_duration TEXT NOT NULL DEFAULT '',
      technician_id TEXT NOT NULL DEFAULT '',
      technician_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'menunggu_data',
      lat REAL,
      lng REAL,
      location_label TEXT NOT NULL DEFAULT '',
      distance_m INTEGER NOT NULL DEFAULT 0,
      kupon_path TEXT NOT NULL DEFAULT '',
      kupon_sent_at TEXT,
      followup1_at TEXT,
      followup1_sent_at TEXT,
      followup2_at TEXT,
      followup2_sent_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_service_bookings_status ON service_bookings (status, followup1_at);
    CREATE INDEX IF NOT EXISTS idx_service_bookings_convo ON service_bookings (conversation_id, created_at);
  `);
  // 12 Nov 2026 (perintah Kapten): nomor antrian store untuk booking service (iKiko).
  addColumnIfMissing(conn, "service_bookings", "queue_no", "queue_no TEXT NOT NULL DEFAULT ''");
  conn.exec(`
    CREATE TABLE IF NOT EXISTS service_complaints (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      customer_id TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      agent_id TEXT NOT NULL DEFAULT '',
      agent_name TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'service',
      item_name TEXT NOT NULL DEFAULT '',
      complaint TEXT NOT NULL DEFAULT '',
      warranty_status TEXT NOT NULL DEFAULT 'unknown',
      status TEXT NOT NULL DEFAULT 'baru',
      resolution TEXT NOT NULL DEFAULT '',
      booking_id TEXT,
      order_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  conn.exec(`
    CREATE TABLE IF NOT EXISTS home_service_requests (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      conversation_id TEXT NOT NULL DEFAULT '',
      customer_id TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      lat REAL,
      lng REAL,
      distance_m INTEGER NOT NULL DEFAULT 0,
      agent_id TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      complaint TEXT NOT NULL DEFAULT '',
      condition_note TEXT NOT NULL DEFAULT '',
      technician_id TEXT NOT NULL DEFAULT '',
      technician_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'baru',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  conn.exec(`
    CREATE TABLE IF NOT EXISTS restock_tasks (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      device_id TEXT NOT NULL DEFAULT '',
      agent_id TEXT NOT NULL DEFAULT '',
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'open',
      order_id TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_restock_customer_product ON restock_tasks(customer_id, product_name, status);
  `);

  // 23 Agu 2026: F2 CRM LENGKAP — alamat pengiriman pelanggan, skor lead,
  // catatan internal.
  addColumnIfMissing(conn, "customers", "address", "address TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "customers", "city", "city TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "customers", "notes", "notes TEXT NOT NULL DEFAULT ''");
  conn.exec(`
    CREATE TABLE IF NOT EXISTS lead_scores (
      customer_id TEXT PRIMARY KEY,
      score INTEGER NOT NULL DEFAULT 0,
      last_intent TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);
  addColumnIfMissing(conn, "lead_scores", "intent_kind", "intent_kind TEXT NOT NULL DEFAULT ''");

  // 23 Agu 2026: F3 COMMERCE — pembayaran (QRIS / link gateway), opsi ojol.
  addColumnIfMissing(conn, "settings", "payment_qris_text", "payment_qris_text TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "payment_gateway_key_enc", "payment_gateway_key_enc TEXT NOT NULL DEFAULT ''");
  conn.exec(`
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'qris',
      provider TEXT NOT NULL DEFAULT 'manual',
      amount INTEGER NOT NULL DEFAULT 0,
      qr_url TEXT NOT NULL DEFAULT '',
      payment_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      paid_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_payments_order ON payments (order_id);
  `);

  // 23 Agu 2026: F4 REMINDER — follow-up pembayaran & thank-you otomatis.
  conn.exec(`
    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      type TEXT NOT NULL,
      due_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      sent_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders (due_at, status);
    CREATE INDEX IF NOT EXISTS idx_reminders_order ON reminders (order_id, type);
  `);

  // 24 Agu 2026: HARGA MODAL & MERK — kolom internal (TIDAK pernah dikirim ke AI agent).
  addColumnIfMissing(conn, "products", "cost", "cost REAL NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "products", "brand", "brand TEXT NOT NULL DEFAULT ''");

  // 23 Agu 2026: F5 OMNICHANNEL — engine publish multi-kanal (try-post API).
  addColumnIfMissing(conn, "settings", "omni_base_url", "omni_base_url TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "omni_api_token_enc", "omni_api_token_enc TEXT NOT NULL DEFAULT ''");
  // 29 Agu 2026: kunci API publik katalog (agent luar: LORD/Atlas/dll).
  addColumnIfMissing(conn, "settings", "public_api_key_enc", "public_api_key_enc TEXT NOT NULL DEFAULT ''");
  // 02 Sep 2026 (audit keamanan): secret untuk verifikasi signature webhook
  // pembayaran & Meta (WhatsApp Cloud). Terenkripsi AES-256-GCM.
  addColumnIfMissing(conn, "settings", "payment_webhook_secret_enc", "payment_webhook_secret_enc TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "meta_app_secret_enc", "meta_app_secret_enc TEXT NOT NULL DEFAULT ''");

  // 28 Sep 2026: F6 — auto-reply sosial (Messenger/Instagram). Kolom setting
  // untuk webhook Meta: token verifikasi (plain), token halaman (terenkripsi),
  // page id, akun IG business, dan saklar utama auto-reply (default OFF agar
  // aman: modul tidak langsung membalas sebelum owner mengaktifkan).
  addColumnIfMissing(conn, "settings", "social_auto_reply_enabled", "social_auto_reply_enabled INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "settings", "meta_verify_token", "meta_verify_token TEXT NOT NULL DEFAULT ''");
  // 04 Okt 2026 (perintah Kapten): sumber harga gudang ICIS untuk agent WA (Nevra).
  addColumnIfMissing(conn, "settings", "produk_api_url", "produk_api_url TEXT NOT NULL DEFAULT 'https://produk.ikaral.id'");
  addColumnIfMissing(conn, "settings", "produk_api_token_enc", "produk_api_token_enc TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "meta_page_access_token_enc", "meta_page_access_token_enc TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "meta_page_id", "meta_page_id TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "ig_business_account_id", "ig_business_account_id TEXT NOT NULL DEFAULT ''");

  // 28 Sep 2026: F7 — auto-reply TikTok. Token & secret terenkripsi; client key &
  // verify token disimpan plain (verify token bukan secret sensitif).
  addColumnIfMissing(conn, "settings", "tiktok_client_key", "tiktok_client_key TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "tiktok_client_secret_enc", "tiktok_client_secret_enc TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "tiktok_access_token_enc", "tiktok_access_token_enc TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "settings", "tiktok_verify_token", "tiktok_verify_token TEXT NOT NULL DEFAULT ''");

  // 31 Agu 2026: CRM OTOMATIS + LAPORAN PER NOMOR/CABANG (perintah Kapten via LORD)
  // - customers.device_id = nomor WA asal customer; stage = pipeline (baru/pelanggan/loyal)
  // - orders.device_id = nomor WA asal order
  // - devices.store = label cabang (Palu / Manado-Tondano / Admin)
  // - customer_notes = catatan/timeline CRM per customer
  addColumnIfMissing(conn, "customers", "device_id", "device_id TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "customers", "stage", "stage TEXT NOT NULL DEFAULT 'baru'");
  addColumnIfMissing(conn, "customers", "updated_at", "updated_at TEXT");
  // 02 Sep 2026: consent eksplisit untuk broadcast. Kontak unknown tidak pernah
  // boleh menerima broadcast sampai operator mencatat izin yang sah.
  addColumnIfMissing(conn, "customers", "broadcast_consent", "broadcast_consent TEXT NOT NULL DEFAULT 'unknown'");
  addColumnIfMissing(conn, "customers", "broadcast_consent_at", "broadcast_consent_at TEXT");
  addColumnIfMissing(conn, "customers", "broadcast_consent_source", "broadcast_consent_source TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "orders", "device_id", "device_id TEXT NOT NULL DEFAULT ''");
  // 26 Okt 2026: stiker thermal (belum bayar & LUNAS dicetak terpisah).
  addColumnIfMissing(conn, "orders", "printed_at", "printed_at TEXT");
  addColumnIfMissing(conn, "orders", "printed_by", "printed_by TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "orders", "lunas_printed_at", "lunas_printed_at TEXT");
  addColumnIfMissing(conn, "orders", "lunas_printed_by", "lunas_printed_by TEXT NOT NULL DEFAULT ''");
  // 08 Sep 2026: follow-up order otomatis (20-35 mnt) & terima kasih + video unboxing.
  addColumnIfMissing(conn, "orders", "followup_sent_at", "followup_sent_at TEXT");
  addColumnIfMissing(conn, "orders", "thanks_sent_at", "thanks_sent_at TEXT");
  // 10 Nov 2026 (perintah Kapten): sequence pasca-pickup OJOL (COD manual).
  // pickup_at = saat admin klik "Diambil & dibayar ojol"; eta_min = estimasi tiba;
  // travel_notified_at / delivery_check_at / rating_asked_at = penanda anti-dobel.
  addColumnIfMissing(conn, "orders", "pickup_at", "pickup_at TEXT");
  addColumnIfMissing(conn, "orders", "eta_min", "eta_min INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "orders", "travel_notified_at", "travel_notified_at TEXT");
  addColumnIfMissing(conn, "orders", "delivery_check_at", "delivery_check_at TEXT");
  addColumnIfMissing(conn, "orders", "rating_asked_at", "rating_asked_at TEXT");
  addColumnIfMissing(conn, "devices", "store", "store TEXT NOT NULL DEFAULT ''");
  conn.exec(`
    CREATE TABLE IF NOT EXISTS customer_notes (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      note TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_customer_notes_customer ON customer_notes (customer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_customers_device ON customers (device_id);
    CREATE INDEX IF NOT EXISTS idx_customers_broadcast_consent ON customers (broadcast_consent);
    CREATE INDEX IF NOT EXISTS idx_orders_device ON orders (device_id);
  `);

  // 23 Agu 2026: BOT TELEGRAM MONITORING — event log untuk dikirim ke Telegram.
  conn.exec(`
    CREATE TABLE IF NOT EXISTS broadcast_recipients (
      id TEXT PRIMARY KEY,
      broadcast_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      wa_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      error TEXT NOT NULL DEFAULT '',
      sent_at TEXT,
      UNIQUE(broadcast_id, customer_id)
    );
    CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_pending ON broadcast_recipients (broadcast_id, status);
    CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_customer ON broadcast_recipients (customer_id, broadcast_id);
  `);

  // 02 Sep 2026: mode audience broadcast (selected / all opted-in).
  addColumnIfMissing(conn, "broadcasts", "audience_mode", "audience_mode TEXT NOT NULL DEFAULT 'selected'");
  addColumnIfMissing(conn, "broadcasts", "audience_limit", "audience_limit INTEGER");

  // 08 Sep 2026: pencarian sumber eksternal (SearXNG) utk edukasi agent iKiko.
  addColumnIfMissing(conn, "settings", "knowledge_search_enabled", "knowledge_search_enabled INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "settings", "knowledge_search_url", "knowledge_search_url TEXT NOT NULL DEFAULT ''");

  conn.exec(`
    CREATE TABLE IF NOT EXISTS monitor_events (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      sent_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_monitor_events_unsent ON monitor_events (sent_at, created_at);
  `);

  // 29 Sep 2026 (perintah Kapten): DAPUR AGENT AI — profil/karakter agent,
  // pengetahuan (upload dokumen + OCR), daftar harga terstruktur, cache sumber API.
  conn.exec(`
    CREATE TABLE IF NOT EXISTS agent_profile (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS agent_knowledge (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'text',
      mime TEXT NOT NULL DEFAULT 'text/plain',
      size INTEGER NOT NULL DEFAULT 0,
      content TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_knowledge_active ON agent_knowledge (active, created_at);
    CREATE TABLE IF NOT EXISTS agent_price_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_price_items_name ON agent_price_items (active, name);
    CREATE TABLE IF NOT EXISTS agent_price_cache (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      fetched_at TEXT NOT NULL
    );
  `);

  // 28 Sep 2026: index dashboard operasional agar antrean prioritas dan
  // statistik AI tetap responsif saat data percakapan/log bertambah di VPS.
  // DIPINDAHKAN ke akhir migrasi: wajib berjalan SETELAH semua CREATE TABLE
  // (mis. lead_scores dibuat belakangan) agar fresh-install tidak gagal.
  conn.exec(`
    CREATE INDEX IF NOT EXISTS idx_conversations_priority
      ON conversations (handoff, unread, last_message_at);
    CREATE INDEX IF NOT EXISTS idx_conversations_assigned
      ON conversations (assigned_agent_id, last_message_at);
    CREATE INDEX IF NOT EXISTS idx_lead_scores_priority
      ON lead_scores (score, updated_at);
    CREATE INDEX IF NOT EXISTS idx_ai_agent_logs_agent_time
      ON ai_agent_logs (agent_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_ai_agent_logs_kind_time
      ON ai_agent_logs (kind, created_at);
    CREATE INDEX IF NOT EXISTS idx_monitor_events_time
      ON monitor_events (created_at);
  `);

  // 28 Okt 2026 — MASTER BARANG POS (Excel Kapten) + pipeline galeri.
  // `master_items` menyimpan nama/kode/harga per cabang (Palu & Tondano).
  // `product_branch_prices` menyimpan harga jual/modal per cabang untuk
  // produk yang sudah tampil di katalog.
  conn.exec(`
    CREATE TABLE IF NOT EXISTS master_items (
      id TEXT PRIMARY KEY,
      kode_barang TEXT NOT NULL DEFAULT '',
      nama TEXT NOT NULL,
      kategori TEXT NOT NULL DEFAULT '',
      supplier TEXT NOT NULL DEFAULT '',
      harga_beli REAL NOT NULL DEFAULT 0,
      margin REAL NOT NULL DEFAULT 0,
      harga_jual REAL NOT NULL DEFAULT 0,
      stok INTEGER NOT NULL DEFAULT 0,
      stok_min INTEGER NOT NULL DEFAULT 0,
      barcode TEXT NOT NULL DEFAULT '',
      cabang TEXT NOT NULL DEFAULT '',
      foto_url TEXT NOT NULL DEFAULT '',
      source_created_at TEXT NOT NULL DEFAULT '',
      source_updated_at TEXT NOT NULL DEFAULT '',
      imported_at TEXT NOT NULL,
      norm_name TEXT NOT NULL DEFAULT '',
      name_key TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_master_kode_cabang ON master_items(kode_barang, cabang);
    CREATE INDEX IF NOT EXISTS idx_master_norm ON master_items(norm_name);
    CREATE INDEX IF NOT EXISTS idx_master_cabang ON master_items(cabang);

    CREATE TABLE IF NOT EXISTS product_branch_prices (
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      branch TEXT NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      margin REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (product_id, branch)
    );

    CREATE TABLE IF NOT EXISTS product_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id TEXT,
      master_item_id TEXT,
      field TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      actor TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_product_history_product
      ON product_history(product_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_product_history_master
      ON product_history(master_item_id, created_at);

    CREATE TABLE IF NOT EXISTS price_surveys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      master_item_id TEXT NOT NULL,
      nama TEXT NOT NULL,
      cabang TEXT NOT NULL,
      harga_sekarang REAL NOT NULL DEFAULT 0,
      harga_pasar REAL,
      sumber TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      hasil_json TEXT NOT NULL DEFAULT '',
      selisih_pct REAL,
      status TEXT NOT NULL DEFAULT 'queued',
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      processed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_price_surveys_status
      ON price_surveys(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_price_surveys_master
      ON price_surveys(master_item_id);
  `);
  addColumnIfMissing(conn, "gallery", "master_item_id", "master_item_id TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "master_score", "master_score REAL NOT NULL DEFAULT 0");
  addColumnIfMissing(conn, "gallery", "master_branch", "master_branch TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "ai_source", "ai_source TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(conn, "gallery", "published_at", "published_at TEXT");
  addColumnIfMissing(conn, "settings", "default_price_branch", "default_price_branch TEXT NOT NULL DEFAULT 'Palu'");
  // 07 Des 2026 (perintah Kapten): pilih mesin AI — "api" (provider API key)
  // atau "agent" (agent OpenClaw gateway sebagai otak; WA tetap di aplikasi).
  addColumnIfMissing(conn, "settings", "ai_engine", "ai_engine TEXT NOT NULL DEFAULT 'api'");
  // 30 Okt 2026 (perintah Kapten): laman "Orderan Batal" — catat waktu order dibatalkan.
  addColumnIfMissing(conn, "orders", "cancelled_at", "cancelled_at TEXT");
}

function addColumnIfMissing(
  conn: DatabaseSync,
  table: string,
  column: string,
  ddl: string
) {
  const cols = conn.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    conn.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

function id(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 28 Okt 2026 — HISTORI BARANG (perintah Kapten).
 * Mencatat import master, perubahan modal/harga/stok, publish dari galeri,
 * dan hasil survey harga. Dipakai panel "icon mata" di Master & Produk.
 */
export interface HistoryEntryInput {
  productId?: string | null;
  masterItemId?: string | null;
  field: string;
  oldValue?: string | number | null;
  newValue?: string | number | null;
  source?: string;
  actor?: string;
  createdAt?: string;
}

export function logProductHistory(entries: HistoryEntryInput[]) {
  if (!entries.length) return;
  const conn = getDb();
  const ins = conn.prepare(
    `INSERT INTO product_history
       (product_id, master_item_id, field, old_value, new_value, source, actor, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const e of entries) {
    ins.run(
      e.productId ?? null,
      e.masterItemId ?? null,
      e.field,
      e.oldValue == null ? null : String(e.oldValue),
      e.newValue == null ? null : String(e.newValue),
      e.source ?? "manual",
      e.actor ?? "system",
      e.createdAt ?? nowIso()
    );
  }
}

/**
 * Seed user login (role permanen) — 22 Agu 2026, perintah Kapten.
 * owner = full akses · admin = tanpa hapus/batal · user = read-only.
 * Password di-hash scrypt. Idempoten (hanya seed kalau tabel kosong).
 */
export function seedUsersIfEmpty() {
  const conn = getDb();
  const count = conn.prepare(`SELECT COUNT(*) AS c FROM users`).get() as { c: number };
  if (count.c > 0) return;
  // hashPassword diimport lazy supaya db.ts tidak menarik node:crypto statis
  // (yang memicu webpack menelusuri baileys/libsignal).
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { hashPassword } = require("./auth") as typeof import("./auth");
  const now = new Date().toISOString();
  const ins = conn.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)`
  );
  conn.exec("BEGIN");
  ins.run(id("usr"), "admin@ikaral.id", "Kapten Yanri", hashPassword("ikaral2024"), "owner", now);
  ins.run(id("usr"), "cs@ikaral.id", "Admin CS", hashPassword("CsIkaral2026"), "admin", now);
  ins.run(id("usr"), "user@ikaral.id", "User Lihat", hashPassword("UserIkaral2026"), "user", now);
  conn.exec("COMMIT");
}

// 29 Sep 2026: baris settings default WAJIB ada. Tanpa ini GET /api/settings → 404
// ("Pengaturan belum ada") dan halaman Pengaturan gagal render (uncaught rejection).
export function seedSettingsIfEmpty() {
  const conn = getDb();
  const count = conn.prepare(`SELECT COUNT(*) AS c FROM settings`).get() as { c: number };
  if (count.c > 0) return;
  conn
    .prepare(
      `INSERT INTO settings (id, store_name, store_description, whatsapp_number, auto_reply_greeting,
         payment_gateway, handoff_keyword, timezone, language, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id("set"),
      "iKaral Store",
      "Toko servis Apple — Palu. Pelayanan profesional, cepat, bergaransi.",
      "",
      "Halo, terima kasih sudah menghubungi iKaral. Ada yang bisa kami bantu?",
      "manual",
      "CS",
      "Asia/Makassar",
      "id",
      new Date().toISOString()
    );
}

export function isSeeded(): boolean {
  const conn = getDb();
  const row = conn.prepare("SELECT COUNT(*) AS c FROM products").get() as { c: number };
  return row.c > 0;
}

export function seedAiProvidersIfEmpty() {
  const conn = getDb();
  const count = conn.prepare(`SELECT COUNT(*) AS c FROM ai_providers`).get() as { c: number };
  if (count.c > 0) return;
  const ins = conn.prepare(
    `INSERT INTO ai_providers (provider, api_key_enc, active, updated_at) VALUES (?, '', 1, ?)`
  );
  const now = new Date().toISOString();
  conn.exec("BEGIN");
  ins.run("deepseek", now);
  ins.run("openai", now);
  ins.run("gemini", now);
  conn.exec("COMMIT");
}

export function seedAiAgentsIfEmpty() {
  const conn = getDb();
  const count = conn.prepare(`SELECT COUNT(*) AS c FROM ai_agents`).get() as { c: number };
  if (count.c > 0) return;

  const defaults = {
    prohibitions: [
      "Menyebut harga modal",
      "Menjanjikan stok tanpa cek database",
      "Menyebut nama platform / mesin AI",
      "Keluar dari topik toko",
    ],
    escalationRules: [
      { trigger: "keluhan keras", action: "escalate" },
      { trigger: "refund", action: "escalate" },
      { trigger: "harga tidak cocok", action: "escalate" },
      { trigger: "minta bicara manusia", action: "escalate" },
      { trigger: "transaksi", threshold: 1000000, action: "escalate" },
    ],
    allowedActions: [
      "buat_order",
      "cek_stok",
      "kirim_katalog",
      "tag_customer",
      "kirim_notifikasi",
      "panggil_webhook",
    ],
  };

  conn
    .prepare(
      `INSERT INTO ai_agents (id, name, description, tone, language, model, base_prompt, rules, knowledge, product_scope, price_source, wa_numbers, schedule, timezone, escalation_rules, allowed_actions, prohibitions, active, created_at, provider)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id("aia"),
      "Kara — Sales AI",
      "Asisten penjualan utama untuk toko skincare iKARAL.",
      "friendly",
      "id",
      "deepseek-chat",
      "Kamu adalah Kara, customer service ramah untuk toko skincare iKARAL. Jawab singkat, hangat, dan informatif. Selalu tawarkan bantuan dan arahkan ke produk.",
      "Jawab hanya berdasarkan knowledge dan katalog. Jika ragu, eskalasi ke admin.",
      "Profil toko: iKARAL Skincare, toko skincare premium.\nJam buka: 09.00-21.00 WITA.\nKebijakan garansi: produk yang rusak/pecah saat pengiriman bisa ditukar maksimal 3 hari setelah diterima dengan bukti unboxing.",
      JSON.stringify({ mode: "all", categories: [], productIds: [] }),
      "catalog",
      JSON.stringify(["6281234567890"]),
      JSON.stringify([{ day: "everyday", start: "09:00", end: "21:00" }]),
      "Asia/Makassar",
      JSON.stringify(defaults.escalationRules),
      JSON.stringify(defaults.allowedActions),
      JSON.stringify(defaults.prohibitions),
      1,
      nowIso(-280, 9, 0),
      "deepseek"
    );
}

export function seedDatabase() {
  // SEED NONAKTIF PERMANEN (21 Agu 2026) — perintah Kapten: tanpa data contoh.
  // return dini ini membuat data demo TIDAK PERNAH muncul lagi, bahkan jika
  // build lama (yang masih memanggil seed) di-deploy ulang oleh pihak lain.
  return;
  if (isSeeded()) return;
  const conn = getDb();

  const insertDevice = conn.prepare(
    `INSERT INTO devices (id, name, number, status, battery, last_seen) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertProduct = conn.prepare(
    `INSERT INTO products (id, sku, name, description, price, stock, category, active, image, sold, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertCustomer = conn.prepare(
    `INSERT INTO customers (id, name, phone, wa, email, tag, source, total_spent, order_count, last_activity, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertConversation = conn.prepare(
    `INSERT INTO conversations (id, customer_id, last_message, last_message_at, unread, status, assigned_agent_id, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertMessage = conn.prepare(
    `INSERT INTO messages (id, conversation_id, direction, body, sender, kind, created_at, agent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertOrder = conn.prepare(
    `INSERT INTO orders (id, code, customer_id, items, subtotal, shipping, discount, total, status, payment_method, payment_url, source, assigned_agent_id, created_at, paid_at, expired_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertAgent = conn.prepare(
    `INSERT INTO agents (id, name, email, role, status, avatar, conversations_handled, sales_closed, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertAudit = conn.prepare(
    `INSERT INTO audit_logs (id, actor, action, target, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  conn.exec("BEGIN");

  // Devices
  insertDevice.run(id("dev"), "WA Utama", "6281234567890", "connected", 87, nowIso(0, new Date().getHours(), new Date().getMinutes()));
  insertDevice.run(id("dev"), "WA CS 2", "6289876543210", "disconnected", 0, nowIso(-2, 18, 30));

  // Agents
  insertAgent.run(id("agent"), "Rangga Kusuma", "rangga@ikaral.id", "owner", "online", null, 128, 92, nowIso(-340, 9, 0));
  insertAgent.run(id("agent"), "Dewi Lestari", "dewi@ikaral.id", "admin", "online", null, 204, 143, nowIso(-300, 9, 0));
  insertAgent.run(id("agent"), "Bagus Prasetyo", "bagus@ikaral.id", "agent", "offline", null, 86, 51, nowIso(-210, 9, 0));
  insertAgent.run(id("agent"), "Kirana Putri", "kirana@ikaral.id", "agent", "busy", null, 57, 34, nowIso(-120, 9, 0));

  const catData: [string, number, number][] = [
    ["Skincare", 125000, 3],
    ["Serum", 189000, 3],
    ["Sunscreen", 98000, 3],
    ["Masker", 65000, 3],
    ["Paket Bundle", 325000, 2],
  ];

  const products: { id: string; sku: string; name: string; price: number; category: string; stock: number; sold: number }[] = [];

  const productNames: Record<string, string[]> = {
    Skincare: ["Facial Wash Aloe", "Toner Hydrating", "Moisturizer Glow"],
    Serum: ["Vitamin C Serum", "Niacinamide 10%", "Retinol Night Serum"],
    Sunscreen: ["Sunscreen SPF 50", "Sunstick SPF 45", "Sunscreen Body"],
    Masker: ["Clay Mask Detox", "Sheet Mask Brightening", "Sleeping Mask Aloe"],
    "Paket Bundle": ["Bundle Glowing Trio", "Bundle Acne Care"],
  };

  for (const [cat, price, count] of catData) {
    const names = productNames[cat] ?? [];
    for (let i = 0; i < count; i++) {
      const name = names[i] ?? `${cat} ${i + 1}`;
      const p = {
        id: id("prod"),
        sku: `SKU-${(Math.floor(Math.random() * 9000) + 1000)}`,
        name,
        price,
        category: cat,
        stock: Math.floor(Math.random() * 80) + 10,
        sold: Math.floor(Math.random() * 320) + 40,
      };
      products.push(p);
      insertProduct.run(p.id, p.sku, p.name, `${name} — produk unggulan kategori ${cat}.`, p.price, p.stock, cat, 1, null, p.sold, nowIso(-200, 10, 0));
    }
  }

  // Customers
  const custNames: [string, string, string | null, string | null][] = [
    ["Sari Wulandari", "081298765432", "sari.w@gmail.com", "VIP"],
    ["Andi Pratama", "081234567890", "andi.p@gmail.com", "Retail"],
    ["Maya Rahmawati", "081377788899", null, "Wholesale"],
    ["Rizky Fadillah", "082112345678", "rizky.f@yahoo.com", "VIP"],
    ["Intan Permata", "083812341234", null, "Retail"],
    ["Budi Santoso", "085612349876", "budi.s@gmail.com", "Retail"],
    ["Nadia Safira", "087811112222", "nadia@gmail.com", "Wholesale"],
    ["Fajar Nugroho", "089911112222", null, "Retail"],
    ["Laila Husna", "081733344455", "laila.h@gmail.com", "VIP"],
    ["Dimas Arya", "082244455566", null, "Retail"],
  ];

  const customers: { id: string; name: string; wa: string; totalSpent: number; orderCount: number; tag: string | null }[] = [];
  custNames.forEach(([name, phone, email, tag], i) => {
    const c = {
      id: id("cus"),
      name,
      wa: `${phone}@c.us`,
      totalSpent: Math.floor(Math.random() * 900000) + 120000,
      orderCount: Math.floor(Math.random() * 12) + 1,
      tag,
    };
    customers.push(c);
    insertCustomer.run(
      c.id, name, phone.startsWith("08") ? `08${phone.slice(2)}` : phone, c.wa, email, tag,
      ["chat", "manual", "broadcast"][Math.floor(Math.random() * 3)],
      c.totalSpent, c.orderCount, nowIso(-Math.floor(Math.random() * 5), 14, 0),
      nowIso(-(i * 4), 9, 0)
    );
  });

  // Conversations + messages
  const agentRows = conn.prepare("SELECT id, name FROM agents").all() as { id: string; name: string }[];

  const convos = customers.map((c, i) => {
    const status = ["unread", "read", "replied", "resolved"][i % 4];
    const unread = status === "unread" ? Math.floor(Math.random() * 4) + 1 : 0;
    const convoId = id("con");
    const assignedId = i % 3 !== 0 && agentRows.length ? agentRows[i % agentRows.length].id : null;
    insertConversation.run(
      convoId, c.id, `Halo, saya mau tanya produk ${products[i % products.length].name}`,
      nowIso(-i, 10 + (i % 8), (i * 7) % 60), unread, status,
      assignedId, JSON.stringify([c.tag].filter(Boolean))
    );
    return { convoId, customer: c, index: i };
  });

  for (const c of convos) {
    const p = products[c.index % products.length];
    const msgs = [
      { dir: "in", body: `Halo kak, apakah ${p.name} ready stock?`, at: nowIso(-c.index, 9 + (c.index % 5), 10), kind: "text" },
      { dir: "out", body: `Halo kak ${c.customer.name.split(" ")[0]}! Ready kok, kak 😊. Ada yang bisa dibantu?`, at: nowIso(-c.index, 9 + (c.index % 5), 12), kind: "text" },
    ];
    if (c.index % 2 === 0) {
      msgs.push({ dir: "in", body: `Mau order 1 pcs ya kak. Bisa kirim hari ini?`, at: nowIso(-c.index, 9 + (c.index % 5), 20), kind: "text" });
      msgs.push({ dir: "out", body: `Bisa banget kak! Ini link pembayarannya ya, silakan dicek. 🙏`, at: nowIso(-c.index, 9 + (c.index % 5), 25), kind: "order" });
    }
    for (const m of msgs) {
      insertMessage.run(id("msg"), c.convoId, m.dir as string, m.body, m.dir === "in" ? c.customer.name : "iKARAL Bot", m.kind, m.at, null);
    }
  }

  // Orders
  const orderStatuses = ["paid", "paid", "paid", "created", "created", "expired"];
  for (let i = 0; i < 24; i++) {
    const c = customers[i % customers.length];
    const p = products[i % products.length];
    const qty = (i % 3) + 1;
    const subtotal = p.price * qty;
    const shipping = subtotal > 150000 ? 0 : 12000;
    const status = orderStatuses[i % orderStatuses.length];
    const paid = status === "paid";
    const item = { productId: p.id, productName: p.name, price: p.price, qty };
    insertOrder.run(
      id("ord"),
      `INV-${String(1000 + i)}`,
      c.id,
      JSON.stringify([item]),
      subtotal,
      shipping,
      0,
      subtotal + shipping,
      status,
      ["transfer", "qris", "cod"][i % 3],
      `https://pay.ikaral.id/${Math.random().toString(36).slice(2, 10)}`,
      ["chat", "manual", "broadcast"][i % 3],
      i % 4 === 0 ? null : agentRows[i % agentRows.length].id,
      nowIso(-(i % 14), 10 + (i % 8), (i * 11) % 60),
      paid ? nowIso(-(i % 14), 11 + (i % 8), (i * 13) % 60) : null,
      status === "expired" ? nowIso(-1, 10, 0) : null
    );
  }

  // AI agent
  conn.prepare(
    `INSERT INTO ai_agent (id, name, model, persona, temperature, active, auto_reply, take_order, close_sale, handoff_keyword, currency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id("ai"), "Kara — Sales AI", "gpt-4o-mini",
    "Kamu adalah Kara, customer service ramah untuk toko skincare iKARAL. Jawab singkat, hangat, dan informatif. Selalu tawarkan bantuan dan arahan ke produk.",
    0.7, 1, 1, 1, 1, "admin", "IDR", nowIso(-280, 9, 0)
  );

  // Broadcasts
  const broadcastStatus = ["sent", "sent", "scheduled", "draft"];
  broadcastStatus.forEach((s, i) => {
    const audience = [420, 210, 615, 0][i];
    const sent = s === "sent" ? audience : 0;
    conn.prepare(
      `INSERT INTO broadcasts (id, title, body, channel, audience_count, sent_count, status, scheduled_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id("bc"), ["Promo Bundling Glow", "Flash Sale Serum", "Edukasi Skincare", "Ucapan Pelanggan"][i],
      ["Diskon 20% untuk bundle Glowing Trio hari ini!", "Hanya 4 jam! Serum Vitamin C diskon 30%.", "Tips memilih sunscreen yang tepat untuk kulitmu.", "Terima kasih sudah setia bersama iKARAL!"][i],
      "whatsapp", audience, sent, s,
      s === "scheduled" ? nowIso(2, 9, 0) : null,
      nowIso(-(i + 1) * 3, 9, 0)
    );
  });

  // Audit logs
  const auditActions: [string, string, string, string][] = [
    ["Rangga Kusuma", "login", "Session", "Login berhasil dari dashboard web"],
    ["Kara (AI)", "auto_reply", "Conversation", "Membalas 14 pesan masuk otomatis"],
    ["Dewi Lestari", "update", "Product", "Memperbarui harga produk Vitamin C Serum"],
    ["Rangga Kusuma", "create", "Broadcast", "Membuat broadcast baru 'Promo Bundling Glow'"],
    ["Sistem", "payment", "Order", "Pembayaran INV-1002 dikonfirmasi otomatis"],
    ["Bagus Prasetyo", "update", "Customer", "Mengubah tag pelanggan menjadi VIP"],
    ["Kirana Putri", "logout", "Session", "Logout dari perangkat"],
    ["Rangga Kusuma", "update", "Settings", "Mengubah kata kunci handoff ke 'admin'"],
  ];
  auditActions.forEach(([actor, action, target, detail], i) => {
    insertAudit.run(id("log"), actor, action, target, detail, `103.${i + 20}.0.1`, nowIso(-i, 8 + i, i * 5));
  });

  // Settings
  conn.prepare(
    `INSERT INTO settings (id, store_name, store_description, currency, whatsapp_number, auto_reply_greeting, payment_gateway, handoff_keyword, timezone, language, email_notifications, webhook_url, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id("set"), "iKARAL Skincare", "Toko skincare dan kecantikan premium untuk kulit sehat bercahaya.",
    "IDR", "6281234567890", "Halo! 👋 Terima kasih sudah menghubungi iKARAL Skincare. Kak Kara siap membantu kamu 😊",
    "Midtrans", "admin", "Asia/Makassar", "id", 1, "https://api.ikaral.id/webhook", nowIso(-1, 9, 0)
  );


  conn.exec("COMMIT");
}
