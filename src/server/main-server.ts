/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { SyncServer } from './sync-server.js';
import { spotifyService } from './spotify-client.js';
import { getCalibratedTestToneWav } from './test-tone-generator.js';
import { UserIdentity } from '../lib/session-state.js';
import { loadServerConfig, safeLog } from './security/env.js';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  securityHeadersMiddleware,
} from './security/middleware.js';
import { apiWriteLimiter } from './security/rate-limit.js';
import {
  SourceSwitchSchema,
  SpotifyCallbackSchema,
  SpotifyDeviceSelectSchema,
  SpotifyPkceRegisterSchema,
} from './security/schemas.js';
import { getStorage } from './storage/index.js';
import { runLegacyImportIfEnabled } from './legacy/import-legacy.js';
import { createRoomsRouter } from './routes/rooms.js';
import { createLibraryLikesVoiceRouter } from './routes/library-likes-voice.js';

// In-memory bounded PKCE state store: state -> { verifier, roomId, slot, expiresAt }
interface PkceEntry {
  verifier: string;
  roomId: string;
  slot: UserIdentity;
  expiresAt: number;
}

const pkceVerifiers = new Map<string, PkceEntry>();

function prunePkceVerifiers(now = Date.now()): void {
  for (const [k, v] of pkceVerifiers.entries()) {
    if (v.expiresAt <= now) pkceVerifiers.delete(k);
  }
}

export async function createAppServer() {
  const cfg = loadServerConfig();
  const storage = getStorage();
  runLegacyImportIfEnabled(storage);

  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '256kb' }));

  const httpServer = http.createServer(app);
  const syncServer = new SyncServer(httpServer);

  const requireSession = createAuthMiddleware((roomId, deviceId) => {
    const dev = storage.getDevice(roomId, deviceId);
    return Boolean(dev);
  });

  // General API write rate limit
  app.use('/api', (req: Request, res: Response, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const check = apiWriteLimiter.consume(getClientIp(req));
    if (!check.allowed) {
      res.status(429).json({ error: `Too many requests. Retry in ${check.retryAfterSec}s.` });
      return;
    }
    next();
  });

  // ========================
  // PUBLIC HEALTH & TEST TONE
  // ========================

  app.get('/api/health', (_req: Request, res: Response) => {
    const storageOk = storage.ping();
    res.status(storageOk ? 200 : 503).json({
      status: storageOk ? 'ok' : 'degraded',
      storage: storageOk ? 'ok' : 'error',
      service: 'SyncTwo',
      serverTime: Date.now(),
    });
  });

  app.get('/api/test-tone.wav', (_req: Request, res: Response) => {
    const wavBuffer = getCalibratedTestToneWav();
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', wavBuffer.length);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(wavBuffer);
  });

  // ========================
  // ROOMS, LIBRARY, LIKES, VOICE NOTES, MEDIA
  // ========================

  app.use('/api/rooms', createRoomsRouter(requireSession, () => syncServer));
  app.use('/api', createLibraryLikesVoiceRouter(requireSession, () => syncServer));

  // ========================
  // SPOTIFY PKCE OAUTH & CONNECT (Strictly Room-Scoped & Authenticated)
  // ========================

  app.get('/api/spotify/status', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const room = storage.getRoomById(session.roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    res.json({
      configured: spotifyService.isConfigured(),
      spotifyEnabled: room.spotifyEnabled,
      clientId: spotifyService.getClientId() || undefined,
      users: spotifyService.getRoomUsersPublicStatus(session.roomId),
    });
  });

  app.post('/api/spotify/pkce/register', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = SpotifyPkceRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid PKCE registration payload' });
      return;
    }

    prunePkceVerifiers();
    pkceVerifiers.set(parsed.data.state, {
      verifier: parsed.data.verifier,
      roomId: session.roomId,
      slot: session.slot,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    res.json({ success: true });
  });

  app.post('/api/spotify/callback', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = SpotifyCallbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Spotify callback parameters' });
      return;
    }

    const { code, state, redirectUri } = parsed.data;
    const pkce = pkceVerifiers.get(state);
    if (!pkce || pkce.expiresAt <= Date.now() || pkce.roomId !== session.roomId || pkce.slot !== session.slot) {
      pkceVerifiers.delete(state);
      res.status(400).json({ error: 'OAuth state expired or does not match your session. Try again.' });
      return;
    }
    pkceVerifiers.delete(state);

    const clientId = spotifyService.getClientId();
    if (!clientId) {
      res.status(500).json({ error: 'SPOTIFY_CLIENT_ID is not configured on the server.' });
      return;
    }

    try {
      const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      });

      const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      if (!tokenRes.ok) {
        safeLog('warn', 'Spotify PKCE token exchange failed', { status: tokenRes.status });
        res.status(400).json({ error: 'Spotify authorization exchange failed. Try reconnecting.' });
        return;
      }

      const tokenData = await tokenRes.json();
      spotifyService.storeTokens(
        session.roomId,
        session.slot,
        tokenData.access_token,
        tokenData.refresh_token,
        tokenData.expires_in || 3600
      );

      const profile = await spotifyService.getProfile(session.roomId, session.slot);
      void syncServer.broadcastRoomState(session.roomId);

      res.json({
        success: true,
        identity: session.slot,
        displayName: profile?.displayName,
        isPremium: profile?.isPremium,
      });
    } catch {
      res.status(502).json({ error: 'Could not reach Spotify to complete login' });
    }
  });

  // Popup HTML responder for Spotify OAuth redirect (never leaks tokens to logs; posts code+state to opener)
  app.get('/auth/spotify/callback', (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const error = typeof req.query.error === 'string' ? req.query.error : '';

    const payload = JSON.stringify({
      type: 'SPOTIFY_AUTH_CALLBACK',
      code,
      state,
      error,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SyncTwo — Spotify Authorization</title>
  <style>
    body { background: #050506; color: #f4f4f6; font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    .card { text-align: center; padding: 2rem; border-radius: 1.5rem; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); max-width: 340px; }
  </style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0 0 0.5rem 0;font-weight:600;">${error ? 'Authorization cancelled' : 'Connected'}</h2>
    <p style="margin:0;opacity:0.7;font-size:0.9rem;">Returning to SyncTwo…</p>
  </div>
  <script>
    (function () {
      var data = ${payload};
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(data, window.location.origin);
        setTimeout(function () { window.close(); }, 300);
      } else {
        window.location.replace('/');
      }
    })();
  </script>
</body>
</html>`);
  });

  app.get('/api/spotify/devices', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const { devices, error } = await spotifyService.getDevices(session.roomId, session.slot);
    if (error) {
      res.status(error.status || 500).json({ error: error.message, code: error.code });
      return;
    }
    res.json({ devices });
  });

  app.post('/api/spotify/device', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = SpotifyDeviceSelectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid device selection' });
      return;
    }
    spotifyService.updateUserMeta(session.roomId, session.slot, {
      deviceId: parsed.data.deviceId,
      deviceName: parsed.data.deviceName || 'Spotify Device',
    });
    void syncServer.broadcastRoomState(session.roomId);
    res.json({ success: true });
  });

  app.get('/api/spotify/search', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 120) {
      res.status(400).json({ error: 'Missing or invalid search query' });
      return;
    }
    const tracks = await spotifyService.searchTracks(session.roomId, session.slot, q);
    res.json({ tracks });
  });

  app.post('/api/spotify/disconnect', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    storage.clearSpotifyUser(session.roomId, session.slot);
    void syncServer.broadcastRoomState(session.roomId);
    res.json({ success: true });
  });

  app.post('/api/source/switch', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = SourceSwitchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid source type' });
      return;
    }
    if (parsed.data.sourceType === 'test') {
      syncServer.switchRoomToTestSource(session.roomId);
    }
    res.json({ success: true });
  });

  // Generic API error handler (never leaks stack traces)
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    safeLog('error', 'Unhandled API error', {
      error: err instanceof Error ? err.message : 'internal error',
    });
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  // ========================
  // VITE / STATIC CLIENT
  // ========================

  if (cfg.nodeEnv !== 'production' && cfg.nodeEnv !== 'test') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (cfg.nodeEnv === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return { app, httpServer, syncServer };
}

export async function startServer() {
  const cfg = loadServerConfig();
  const { httpServer } = await createAppServer();

  httpServer.listen(cfg.port, '0.0.0.0', () => {
    safeLog('info', `SyncTwo server listening on http://0.0.0.0:${cfg.port}`, {
      env: cfg.nodeEnv,
      roomCreationMode: cfg.roomCreationMode,
      storageDriver: cfg.storageDriver,
    });
  });

  return httpServer;
}
