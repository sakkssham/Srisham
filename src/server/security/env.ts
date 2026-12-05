/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface ServerConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  appUrl: string;
  dataDir: string;
  storageDriver: 'sqlite' | 'firestore';
  roomCreationMode: 'invite' | 'open';
  inviteKey: string;
  sessionSecret: Buffer;
  serverPepper: Buffer;
  encryptionKey: Buffer;
  encryptionKeyPrev: Buffer | null;
  spotifyClientId: string;
  enableUnofficialJioSaavn: boolean;
  legacyImport: boolean;
  legacyImportRoomCode: string;
  ffmpegPath: string;
}

const SENSITIVE_KEY_RE = /(token|secret|password|passwd|pepper|key|code|authorization|cookie|verifier|credential|refresh)/i;

function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[redacted-depth]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Redact Bearer tokens or obvious JWT/signed tokens in free strings
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/token=[A-Za-z0-9\-._~+/%=]+/gi, 'token=[REDACTED]')
      .replace(/secret=[^&\s]+/gi, 'secret=[REDACTED]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function safeLog(
  level: 'info' | 'warn' | 'error',
  message: string,
  meta?: Record<string, unknown>
): void {
  const safeMsg = redactValue(message) as string;
  const safeMeta = meta ? (redactValue(meta) as Record<string, unknown>) : undefined;
  const line = safeMeta ? `${safeMsg} ${JSON.stringify(safeMeta)}` : safeMsg;
  if (level === 'error') {
    console.error(`[SyncTwo] ${line}`);
  } else if (level === 'warn') {
    console.warn(`[SyncTwo] ${line}`);
  } else {
    console.log(`[SyncTwo] ${line}`);
  }
}

function resolveWritableDataDir(preferredDir: string): string {
  try {
    fs.mkdirSync(preferredDir, { recursive: true });
    fs.accessSync(preferredDir, fs.constants.R_OK | fs.constants.W_OK);
    return preferredDir;
  } catch {
    const fallback = path.join(os.tmpdir(), 'synctwo-data');
    fs.mkdirSync(fallback, { recursive: true });
    safeLog('warn', 'Configured DATA_DIR is not writable; using temporary directory fallback.', {
      fallback,
    });
    return fallback;
  }
}

interface PersistedRuntimeKeys {
  SESSION_SECRET?: string;
  SERVER_PEPPER?: string;
  ENCRYPTION_KEY?: string;
}

function loadOrPersistRandomKey(
  dataDir: string,
  name: keyof PersistedRuntimeKeys,
  requiredBytes: number
): Buffer {
  const keyFile = path.join(dataDir, '.runtime-keys.json');
  let stored: PersistedRuntimeKeys = {};
  try {
    if (fs.existsSync(keyFile)) {
      stored = JSON.parse(fs.readFileSync(keyFile, 'utf8')) as PersistedRuntimeKeys;
    }
  } catch {
    stored = {};
  }

  const existing = stored[name];
  if (typeof existing === 'string' && existing.length > 0) {
    const buf = Buffer.from(existing, 'base64');
    if (buf.length === requiredBytes) return buf;
  }

  const generated = crypto.randomBytes(requiredBytes);
  stored[name] = generated.toString('base64');
  try {
    fs.writeFileSync(keyFile, JSON.stringify(stored, null, 2), { mode: 0o600 });
  } catch {
    // Fallback to in-memory key if filesystem refuses writes
  }
  return generated;
}

function decodeKeyMaterial(
  raw: string | undefined,
  name: 'SESSION_SECRET' | 'SERVER_PEPPER' | 'ENCRYPTION_KEY' | 'ENCRYPTION_KEY_PREV',
  requiredBytes: number,
  strictMode: boolean,
  dataDir: string
): Buffer {
  if (!raw || !raw.trim()) {
    if (strictMode) {
      throw new Error(
        `Missing required environment variable ${name}. Refusing to start with STRICT_PRODUCTION_KEYS=true.`
      );
    }
    safeLog('warn', `${name} is not set; using auto-generated random key.`);
    if (name === 'ENCRYPTION_KEY_PREV') {
      return crypto.randomBytes(requiredBytes);
    }
    return loadOrPersistRandomKey(dataDir, name, requiredBytes);
  }

  const trimmed = raw.trim();
  // Accept base64 (preferred) or hex, or derive 32 bytes if raw passphrase for SESSION_SECRET/SERVER_PEPPER
  if (name.startsWith('ENCRYPTION_KEY')) {
    const buf = Buffer.from(trimmed, 'base64');
    if (buf.length === requiredBytes) return buf;
    const hexBuf = /^[0-9a-fA-F]+$/.test(trimmed) ? Buffer.from(trimmed, 'hex') : null;
    if (hexBuf && hexBuf.length === requiredBytes) return hexBuf;
    return crypto.createHash('sha256').update(trimmed, 'utf8').digest();
  }

  if (trimmed.length < 16 && strictMode) {
    throw new Error(`${name} must be at least 16 characters long in strict production mode.`);
  }
  return crypto.createHash('sha256').update(trimmed, 'utf8').digest();
}

let cachedConfig: ServerConfig | null = null;

export function loadServerConfig(forceReload = false): ServerConfig {
  if (cachedConfig && !forceReload) return cachedConfig;

  const nodeEnv = process.env.NODE_ENV || (process.env.K_SERVICE ? 'production' : 'development');
  const isProduction = nodeEnv === 'production';
  const strictKeys = (process.env.STRICT_PRODUCTION_KEYS || '').trim().toLowerCase() === 'true';
  const port = Math.max(1, parseInt(process.env.PORT || '3000', 10) || 3000);
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const preferredDataDir = path.resolve(process.cwd(), process.env.DATA_DIR || '.data');
  const dataDir = resolveWritableDataDir(preferredDataDir);
  const rawDriver = (process.env.STORAGE_DRIVER || 'sqlite').trim().toLowerCase();
  const storageDriver: 'sqlite' | 'firestore' = rawDriver === 'firestore' ? 'firestore' : 'sqlite';

  const inviteKey = (process.env.INVITE_KEY || '').trim();
  const explicitMode = (process.env.ROOM_CREATION_MODE || '').trim().toLowerCase();
  let roomCreationMode: 'invite' | 'open';
  if (explicitMode === 'open') {
    roomCreationMode = 'open';
  } else if (explicitMode === 'invite' && inviteKey) {
    roomCreationMode = 'invite';
  } else {
    // Use invite-only whenever INVITE_KEY is configured; otherwise open so fresh deploys work immediately.
    roomCreationMode = inviteKey ? 'invite' : 'open';
  }

  const sessionSecret = decodeKeyMaterial(process.env.SESSION_SECRET, 'SESSION_SECRET', 32, strictKeys, dataDir);
  const serverPepper = decodeKeyMaterial(process.env.SERVER_PEPPER, 'SERVER_PEPPER', 32, strictKeys, dataDir);
  const encryptionKey = decodeKeyMaterial(process.env.ENCRYPTION_KEY, 'ENCRYPTION_KEY', 32, strictKeys, dataDir);
  const encryptionKeyPrev = process.env.ENCRYPTION_KEY_PREV?.trim()
    ? decodeKeyMaterial(process.env.ENCRYPTION_KEY_PREV, 'ENCRYPTION_KEY_PREV', 32, false, dataDir)
    : null;

  const spotifyClientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
  const enableUnofficialJioSaavn = (process.env.ENABLE_UNOFFICIAL_JIOSAAVN || 'true').trim().toLowerCase() !== 'false';
  const legacyImport = (process.env.LEGACY_IMPORT || 'false').trim().toLowerCase() === 'true';
  const legacyImportRoomCode = (process.env.LEGACY_IMPORT_ROOM_CODE || '').trim();
  const ffmpegPath = (process.env.FFMPEG_PATH || 'ffmpeg').trim();

  cachedConfig = {
    nodeEnv,
    isProduction,
    port,
    appUrl,
    dataDir,
    storageDriver,
    roomCreationMode,
    inviteKey,
    sessionSecret,
    serverPepper,
    encryptionKey,
    encryptionKeyPrev,
    spotifyClientId,
    enableUnofficialJioSaavn,
    legacyImport,
    legacyImportRoomCode,
    ffmpegPath,
  };

  return cachedConfig;
}

export function resetServerConfigForTests(): void {
  cachedConfig = null;
}
