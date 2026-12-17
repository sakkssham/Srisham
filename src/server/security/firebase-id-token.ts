/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface JwkCache {
  keys: Map<string, crypto.KeyObject>;
  expiresAt: number;
}

let cachedJwks: JwkCache | null = null;
let cachedProjectId: string | null | undefined = undefined;

function getFirebaseProjectId(): string | null {
  if (cachedProjectId !== undefined) return cachedProjectId;
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return cachedProjectId;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (typeof parsed?.projectId === 'string' && parsed.projectId.trim()) {
        const projectId: string = parsed.projectId.trim();
        cachedProjectId = projectId;
        return projectId;
      }
    }
  } catch {
    // No firebase config present
  }
  cachedProjectId = null;
  return null;
}

async function fetchFirebaseJwks(forceRefresh = false): Promise<Map<string, crypto.KeyObject>> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(FIREBASE_JWKS_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return cachedJwks?.keys ?? new Map();
    const json = (await res.json()) as { keys?: Array<Record<string, unknown>> };
    const keyMap = new Map<string, crypto.KeyObject>();
    for (const jwk of json.keys || []) {
      if (typeof jwk.kid === 'string') {
        try {
          const keyObj = crypto.createPublicKey({ key: jwk as any, format: 'jwk' });
          keyMap.set(jwk.kid, keyObj);
        } catch {
          // Skip malformed key
        }
      }
    }
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const ttlMs = maxAgeMatch ? Math.min(24 * 3600_000, Math.max(60_000, Number(maxAgeMatch[1]) * 1000)) : 3600_000;
    cachedJwks = { keys: keyMap, expiresAt: now + ttlMs };
    return keyMap;
  } catch {
    clearTimeout(timer);
    return cachedJwks?.keys ?? new Map();
  }
}

export interface VerifiedFirebaseClaims {
  uid: string;
  email?: string;
  emailVerified?: boolean;
}

/**
 * Cryptographically verifies a Firebase Auth RS256 ID token against Google's public JWKS
 * without requiring firebase-admin or service account credentials.
 */
export async function verifyFirebaseIdToken(
  idToken: string | undefined | null
): Promise<VerifiedFirebaseClaims | null> {
  if (!idToken || typeof idToken !== 'string') return null;
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;

  const parts = idToken.trim().split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = Number(payload.exp || 0);
  const iat = Number(payload.iat || 0);
  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  const iss = typeof payload.iss === 'string' ? payload.iss : '';

  if (
    !sub ||
    aud !== projectId ||
    iss !== `https://securetoken.google.com/${projectId}` ||
    exp <= nowSec ||
    iat > nowSec + 300
  ) {
    return null;
  }

  let keys = await fetchFirebaseJwks(false);
  let pubKey = keys.get(header.kid);
  if (!pubKey) {
    keys = await fetchFirebaseJwks(true);
    pubKey = keys.get(header.kid);
  }
  if (!pubKey) return null;

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(sigB64, 'base64url');
  const valid = crypto.verify('RSA-SHA256', signingInput, pubKey, signature);
  if (!valid) return null;

  return {
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
  };
}
