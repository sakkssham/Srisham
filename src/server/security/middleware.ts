/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Request, Response, NextFunction } from 'express';
import type { IncomingMessage } from 'http';
import { loadServerConfig } from './env.js';
import {
  SessionClaims,
  verifySessionToken,
  shouldRefreshSession,
  signSessionToken,
  SESSION_TTL_MS,
} from './crypto.js';

export const SESSION_COOKIE_NAME = 'synctwo_session';

export interface AuthenticatedRequest extends Request {
  session?: SessionClaims;
}

export function getClientIp(req: Request | IncomingMessage): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const sock = req.socket?.remoteAddress;
  return sock || 'unknown';
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isRequestHttps(req) || loadServerConfig().isProduction;
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isRequestHttps(req) || loadServerConfig().isProduction;
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function extractRawSessionToken(req: IncomingMessage): string | null {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookieHeader(req.headers['cookie']);
  return cookies[SESSION_COOKIE_NAME] || null;
}

/**
 * Security response headers middleware.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com https://accounts.google.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.saavncdn.com https://i.scdn.co https://*.scdn.co https://lh3.googleusercontent.com https://*.googleusercontent.com",
    "media-src 'self' blob: https://*.saavncdn.com https:",
    "connect-src 'self' ws: wss: https://accounts.spotify.com https://api.spotify.com https://firestore.googleapis.com https://*.firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://apis.google.com https://*.googleapis.com https://*.firebaseapp.com https://*.firebaseio.com wss://*.firebaseio.com",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');

  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');

  if (isRequestHttps(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Strict CORS: allow only own origin or configured APP_URL
  const origin = req.headers.origin;
  if (origin) {
    const cfg = loadServerConfig();
    const host = req.headers.host || '';
    const proto = isRequestHttps(req) ? 'https' : 'http';
    const selfOrigin = `${proto}://${host}`;
    const allowed =
      origin === selfOrigin ||
      (cfg.appUrl && origin === cfg.appUrl) ||
      (!cfg.isProduction && (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')));

    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-SyncTwo-CSRF');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}

/**
 * Factory for session authentication middleware backed by Storage device check.
 */
export function createAuthMiddleware(
  isDeviceValid: (roomId: string, deviceId: string) => boolean
) {
  return function requireSession(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const token = extractRawSessionToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const claims = verifySessionToken(token);
    if (!claims) {
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }

    if (!isDeviceValid(claims.roomId, claims.deviceId)) {
      res.status(401).json({ error: 'Device is no longer authorized in this room' });
      return;
    }

    // Sliding session refresh
    if (shouldRefreshSession(claims)) {
      const refreshed = signSessionToken(claims.roomId, claims.slot, claims.deviceId);
      setSessionCookie(req, res, refreshed);
    }

    req.session = claims;
    next();
  };
}
