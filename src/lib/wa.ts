import fs from "node:fs";
import path from "node:path";

import QRCode from "qrcode";
import { getDb } from "./db";
import { encryptSecret, decryptSecret } from "./crypto";
import { WA_SESSIONS_DIR } from "./runtime-paths";

export { encryptSecret, decryptSecret };

const SESSIONS_DIR = WA_SESSIONS_DIR;

function sessionDir(id: string) {
  return path.join(SESSIONS_DIR, id);
}

function ensureDir(id: string) {
  const dir = sessionDir(id);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function readSession(id: string): Promise<Record<string, unknown>> {
  const file = path.join(ensureDir(id), "creds.json");
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function writeSession(id: string, creds: Record<string, unknown>) {
  const file = path.join(ensureDir(id), "creds.json");
  fs.writeFileSync(file, JSON.stringify(creds), "utf8");
}

export async function clearSession(id: string) {
  const dir = sessionDir(id);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

export function logConnection(deviceId: string, event: string, detail = "") {
  const db = getDb();
  db.prepare(
    `INSERT INTO wa_connection_logs (id, device_id, event, detail, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(
    `wal_${Math.random().toString(36).slice(2, 10)}`,
    deviceId,
    event,
    detail,
    new Date().toISOString()
  );
}

export function setDeviceStatus(deviceId: string, status: string, paired?: boolean) {
  const db = getDb();
  if (paired !== undefined) {
    db.prepare(`UPDATE devices SET status = ?, paired = ?, last_seen = ? WHERE id = ?`).run(
      status,
      paired ? 1 : 0,
      new Date().toISOString(),
      deviceId
    );
  } else {
    db.prepare(`UPDATE devices SET status = ?, last_seen = ? WHERE id = ?`).run(
      status,
      new Date().toISOString(),
      deviceId
    );
  }
}

// In-memory QR cache: deviceId -> qr data url (kept until scanned or closed)
// (23 Sep 2026) globalThis: sama seperti registry socket — mencegah 2 instance
// modul Next.js memegang 2 cache QR terpisah.
const qrGlobal = globalThis as unknown as {
  __waQrCache?: Map<string, { qr: string; expiresAt: number; socket: unknown }>;
};
const qrCache: Map<string, { qr: string; expiresAt: number; socket: unknown }> =
  qrGlobal.__waQrCache ?? (qrGlobal.__waQrCache = new Map());

export function getCachedQr(deviceId: string): string | null {
  const entry = qrCache.get(deviceId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) return null;
  return entry.qr;
}

export async function generateQrDataUrl(deviceId: string, qr: string): Promise<string> {
  return QRCode.toDataURL(qr, { margin: 1, width: 320 });
}

export function cacheQr(deviceId: string, qr: string, socket: unknown) {
  qrCache.set(deviceId, { qr, expiresAt: Date.now() + 180_000, socket });
}

export function clearQr(deviceId: string) {
  qrCache.delete(deviceId);
}