/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express, { Request, Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { WebSocketServer } from 'ws';
import { appStorage } from './storage.js';
import { syncServer } from './sync-server.js';
import { getCalibratedTestToneWav } from './test-tone-generator.js';
import { spotifyService } from './spotify-client.js';
import { DEFAULT_TEST_TRACK, UserIdentity } from '../lib/session-state.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json());

// Serve downloaded audio tracks with HTTP Range support for Safari and Chrome
app.use(
  '/tracks',
  express.static(path.resolve(rootDir, 'public/tracks'), {
    acceptRanges: true,
    maxAge: '7d',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.mp4')) {
        res.setHeader('Content-Type', 'audio/mp4');
      }
    },
  })
);

// In-memory PKCE verifiers storage for OAuth callback
const pkceStore = new Map<string, { verifier: string; identity: UserIdentity; timestamp: number }>();

// Clean up stale PKCE verifiers every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [state, entry] of pkceStore.entries()) {
    if (now - entry.timestamp > 10 * 60 * 1000) {
      pkceStore.delete(state);
    }
  }
}, 5 * 60 * 1000);

// --- REST Endpoints ---

// 1. Health check & Server clock
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    ok: true,
    serverNow: Date.now(),
    uptime: process.uptime(),
    spotifyConfigured: spotifyService.isConfigured(),
  });
});

// 2. Calibrated Test Tone WAV stream with Range request support (Audio scrubbing & seeking in Safari/Chrome)
app.get('/api/test-tone.wav', (req: Request, res: Response) => {
  const wavBuffer = getCalibratedTestToneWav();
  const totalLength = wavBuffer.length;
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const parts = rangeHeader.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : totalLength - 1;

    if (start >= totalLength || end >= totalLength) {
      res.status(416).set('Content-Range', `bytes */${totalLength}`).end();
      return;
    }

    const chunk = wavBuffer.subarray(start, end + 1);
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${totalLength}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunk.length,
      'Content-Type': 'audio/wav',
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(chunk);
  } else {
    res.writeHead(200, {
      'Content-Length': totalLength,
      'Accept-Ranges': 'bytes',
      'Content-Type': 'audio/wav',
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(wavBuffer);
  }
});

// 3. Pairing secret verification & setup
app.post('/api/auth/pair', (req: Request, res: Response) => {
  const { pairingSecret, identity } = req.body;
  if (!pairingSecret || typeof pairingSecret !== 'string') {
    res.status(400).json({ success: false, error: 'Pairing secret required' });
    return;
  }

  if (pairingSecret.length < 16) {
    res.status(400).json({
      success: false,
      error: 'Pairing secret must be at least 16 characters long for security',
    });
    return;
  }

  const isValid = appStorage.verifyPairingSecret(pairingSecret);
  if (!isValid) {
    res.status(401).json({
      success: false,
      error: 'Incorrect pairing secret. Please check the secret on your partner’s device.',
    });
    return;
  }

  res.json({
    success: true,
    identity,
    message: 'Pairing verified successfully',
  });
});

// 4. Spotify Status & PKCE generation
app.get('/api/spotify/status', (req: Request, res: Response) => {
  res.json({
    configured: spotifyService.isConfigured(),
    clientId: spotifyService.getClientId(),
    users: {
      SAKSHAM: {
        connected: Boolean(appStorage.getUser('SAKSHAM').spotifyAccessToken),
        displayName: appStorage.getUser('SAKSHAM').spotifyDisplayName,
        isPremium: appStorage.getUser('SAKSHAM').spotifyIsPremium,
        deviceId: appStorage.getUser('SAKSHAM').deviceId,
        deviceName: appStorage.getUser('SAKSHAM').deviceName,
      },
      HER: {
        connected: Boolean(appStorage.getUser('HER').spotifyAccessToken),
        displayName: appStorage.getUser('HER').spotifyDisplayName,
        isPremium: appStorage.getUser('HER').spotifyIsPremium,
        deviceId: appStorage.getUser('HER').deviceId,
        deviceName: appStorage.getUser('HER').deviceName,
      },
    },
  });
});

// 5. Dynamic Spotify Credentials Config
app.post('/api/spotify/config', (req: Request, res: Response) => {
  const { clientId, clientSecret } = req.body;
  if (!clientId || typeof clientId !== 'string') {
    res.status(400).json({ error: 'Valid clientId is required' });
    return;
  }
  spotifyService.setCredentials(clientId, clientSecret);
  res.json({ success: true, clientId: spotifyService.getClientId(), configured: spotifyService.isConfigured() });
});

// 5b. Store PKCE state
app.post('/api/spotify/pkce/register', (req: Request, res: Response) => {
  const { state, verifier, identity } = req.body;
  if (!state || !verifier || !identity) {
    res.status(400).json({ error: 'Missing parameters' });
    return;
  }
  pkceStore.set(state, { verifier, identity, timestamp: Date.now() });
  res.json({ success: true });
});

// 5c. Spotify OAuth Popup Callback Handler (Skill: oauth-integration)
app.get(['/auth/spotify/callback', '/auth/spotify/callback/'], (req: Request, res: Response) => {
  const code = (req.query.code as string) || '';
  const state = (req.query.state as string) || '';
  const error = (req.query.error as string) || '';

  res.send(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Spotify Sync Authorization</title>
        <style>
          body {
            background-color: #0a0a0a;
            color: #ffffff;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100vh;
            margin: 0;
            padding: 16px;
            box-sizing: border-box;
          }
          .card {
            background: #171717;
            border: 1px solid #262626;
            border-radius: 20px;
            padding: 32px 24px;
            text-align: center;
            max-width: 360px;
            width: 100%;
            box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5);
          }
          .icon {
            width: 52px;
            height: 52px;
            border-radius: 50%;
            background: ${error ? '#450a0a' : '#052e16'};
            color: ${error ? '#ef4444' : '#10b981'};
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 26px;
            margin: 0 auto 16px;
            border: 1px solid ${error ? '#7f1d1d' : '#14532d'};
          }
          h2 { margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #fff; }
          p { margin: 0; font-size: 13px; color: #a3a3a3; line-height: 1.5; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="icon">${error ? '✕' : '✓'}</div>
          <h2>${error ? 'Authentication Cancelled' : 'Spotify Connected!'}</h2>
          <p>${error ? error : 'Synchronizing your account with SyncTwo... This window will close automatically.'}</p>
        </div>
        <script>
          (function() {
            var payload = {
              type: 'SPOTIFY_AUTH_CALLBACK',
              code: ${JSON.stringify(code)},
              state: ${JSON.stringify(state)},
              error: ${JSON.stringify(error)}
            };
            if (window.opener) {
              window.opener.postMessage(payload, '*');
              setTimeout(function() {
                window.close();
              }, 800);
            } else {
              setTimeout(function() {
                window.location.href = '/';
              }, 1200);
            }
          })();
        </script>
      </body>
    </html>
  `);
});

// 6. Spotify OAuth Callback token exchange
app.post('/api/spotify/callback', async (req: Request, res: Response) => {
  const { code, state, redirectUri } = req.body;
  if (!code || !state) {
    res.status(400).json({ error: 'Missing code or state' });
    return;
  }

  const pkceEntry = pkceStore.get(state);
  if (!pkceEntry) {
    res.status(400).json({ error: 'Invalid or expired PKCE state. Please try connecting again.' });
    return;
  }
  pkceStore.delete(state);

  const { verifier, identity } = pkceEntry;
  const clientId = spotifyService.getClientId();

  try {
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
    });

    const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      res.status(tokenRes.status).json({ error: `Token exchange failed: ${errText}` });
      return;
    }

    const tokenData = await tokenRes.json();
    appStorage.storeSpotifyTokens(
      identity,
      tokenData.access_token,
      tokenData.refresh_token,
      tokenData.expires_in || 3600
    );

    // Fetch user profile to check Premium status
    const profile = await spotifyService.getProfile(identity);

    syncServer.broadcastState();

    res.json({
      success: true,
      identity,
      displayName: profile?.displayName || identity,
      isPremium: profile?.isPremium ?? false,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed exchanging Spotify token' });
  }
});

// 7. Get Spotify Connect Devices
app.get('/api/spotify/devices', async (req: Request, res: Response) => {
  const identity = req.query.identity as UserIdentity;
  if (identity !== 'SAKSHAM' && identity !== 'HER') {
    res.status(400).json({ error: 'Valid identity required' });
    return;
  }

  const { devices, error } = await spotifyService.getDevices(identity);
  if (error) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
    return;
  }
  res.json({ devices });
});

// 8. Select Spotify Active Device
app.post('/api/spotify/device', (req: Request, res: Response) => {
  const { identity, deviceId, deviceName } = req.body;
  if ((identity !== 'SAKSHAM' && identity !== 'HER') || !deviceId) {
    res.status(400).json({ error: 'Valid identity and deviceId required' });
    return;
  }

  appStorage.updateUser(identity, { deviceId, deviceName: deviceName || 'Spotify Phone' });
  syncServer.broadcastState();
  res.json({ success: true, deviceId, deviceName });
});

// 9. Spotify Track Search
app.get('/api/spotify/search', async (req: Request, res: Response) => {
  const identity = (req.query.identity as UserIdentity) || 'SAKSHAM';
  const q = String(req.query.q || '');

  if (!q.trim()) {
    res.json({ tracks: [] });
    return;
  }

  try {
    const tracks = await spotifyService.searchTracks(identity, q);
    res.json({ tracks });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Search failed' });
  }
});

// 10. Disconnect Spotify
app.post('/api/spotify/disconnect', (req: Request, res: Response) => {
  const { identity } = req.body;
  if (identity === 'SAKSHAM' || identity === 'HER') {
    appStorage.disconnectSpotify(identity);
    syncServer.broadcastState();
    res.json({ success: true });
  } else {
    res.status(400).json({ error: 'Invalid identity' });
  }
});

// 11. Switch Source Mode (Test Source vs Spotify)
app.post('/api/source/switch', (req: Request, res: Response) => {
  const { sourceType } = req.body;
  const currentState = appStorage.getSessionState();

  if (sourceType === 'test') {
    const newState = {
      ...currentState,
      track: DEFAULT_TEST_TRACK,
      positionMs: 0,
      playing: false,
      serverTime: Date.now(),
      rev: currentState.rev + 1,
    };
    appStorage.setSessionState(newState);
    syncServer.broadcastState();
    res.json({ success: true, track: DEFAULT_TEST_TRACK });
  } else {
    res.json({ success: true });
  }
});

// --- WebSocket Initialization ---
const wss = new WebSocketServer({ noServer: true });
syncServer.init(wss);

server.on('upgrade', (request, socket, head) => {
  const pathname = new URL(request.url || '', `http://${request.headers.host}`).pathname;
  if (pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

// --- Vite / Static Files Integration ---
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(rootDir, 'dist');
  const hasDist = fs.existsSync(path.resolve(distPath, 'index.html'));

  if (isProd && hasDist) {
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Srisham server running on http://0.0.0.0:${PORT} [${isProd ? 'production' : 'development'}]`);
  });
}

startServer();
