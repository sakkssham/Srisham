/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { loadServerConfig } from './env.js';
import type { UserIdentity } from '../../lib/session-state.js';

export interface SessionClaims {
  roomId: string;
  slot: UserIdentity;
  deviceId: string;
  iat: number;
  exp: number;
  v: 1;
}

export interface MediaTokenClaims {
  roomId: string;
  mediaId: string;
  exp: number;
  v: 1;
}

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const SESSION_REFRESH_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000; // Sliding refresh if >7d elapsed
export const MEDIA_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const INVITE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function generateRandomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(12).toString('base64url')}`;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Normalizes a room code (trim + collapse internal whitespace) and hashes with SERVER_PEPPER.
 */
export function normalizeRoomCode(code: string): string {
  return code.trim().replace(/\s+/g, '-');
}

export function hmacRoomCode(code: string): string {
  const cfg = loadServerConfig();
  const normalized = normalizeRoomCode(code);
  return crypto.createHmac('sha256', cfg.serverPepper).update(normalized, 'utf8').digest('hex');
}

/**
 * AES-256-GCM authenticated encryption using dedicated ENCRYPTION_KEY with key-version prefix.
 */
export function encryptSecret(plaintext: string): string {
  const cfg = loadServerConfig();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', cfg.encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload: string): string {
  const cfg = loadServerConfig();
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Malformed encrypted secret payload');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const authTag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');

  const keysToTry = [cfg.encryptionKey, ...(cfg.encryptionKeyPrev ? [cfg.encryptionKeyPrev] : [])];
  let lastErr: unknown = null;

  for (const key of keysToTry) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString('utf8');
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to decrypt secret');
}

function signPayload(payloadObj: object, purpose: string): string {
  const cfg = loadServerConfig();
  const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', cfg.sessionSecret)
    .update(`${purpose}.${encoded}`, 'utf8')
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedPayload<T>(token: string, purpose: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return null;

  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const cfg = loadServerConfig();
  const expectedSig = crypto
    .createHmac('sha256', cfg.sessionSecret)
    .update(`${purpose}.${encoded}`, 'utf8')
    .digest('base64url');

  if (!timingSafeEqualStr(providedSig, expectedSig)) return null;

  try {
    const json = Buffer.from(encoded, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function signSessionToken(
  roomId: string,
  slot: UserIdentity,
  deviceId: string,
  now = Date.now()
): string {
  const claims: SessionClaims = {
    roomId,
    slot,
    deviceId,
    iat: now,
    exp: now + SESSION_TTL_MS,
    v: 1,
  };
  return signPayload(claims, 'session');
}

export function verifySessionToken(token: string, now = Date.now()): SessionClaims | null {
  const claims = verifySignedPayload<SessionClaims>(token, 'session');
  if (!claims || claims.v !== 1) return null;
  if (!claims.roomId || !claims.deviceId || (claims.slot !== 'SAKSHAM' && claims.slot !== 'HER')) {
    return null;
  }
  if (typeof claims.exp !== 'number' || claims.exp <= now) return null;
  return claims;
}

export function shouldRefreshSession(claims: SessionClaims, now = Date.now()): boolean {
  return now - claims.iat >= SESSION_REFRESH_THRESHOLD_MS;
}

export function signMediaToken(roomId: string, mediaId: string, now = Date.now()): string {
  const claims: MediaTokenClaims = {
    roomId,
    mediaId,
    exp: now + MEDIA_TOKEN_TTL_MS,
    v: 1,
  };
  return signPayload(claims, 'media');
}

export function verifyMediaToken(
  token: string,
  expectedMediaId: string,
  now = Date.now()
): MediaTokenClaims | null {
  const claims = verifySignedPayload<MediaTokenClaims>(token, 'media');
  if (!claims || claims.v !== 1) return null;
  if (!claims.roomId || claims.mediaId !== expectedMediaId) return null;
  if (typeof claims.exp !== 'number' || claims.exp <= now) return null;
  return claims;
}
