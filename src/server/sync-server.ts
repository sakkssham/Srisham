/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'node:http';
import {
  UserIdentity,
  SessionState,
  PlaybackMutation,
  applyPlaybackMutation,
  updateChoice,
  DEFAULT_TEST_TRACK,
} from '../lib/session-state.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import { appStorage } from './storage.js';
import { spotifyService } from './spotify-client.js';

interface AuthenticatedClient {
  ws: WebSocket;
  identity: UserIdentity;
  lastMessageTime: number;
  lastHeartbeat: number;
  messageCountWindow: number;
}

export class SyncServer {
  private wss: WebSocketServer | null = null;
  private clients: Map<UserIdentity, AuthenticatedClient> = new Map();
  private pollingTimer: NodeJS.Timeout | null = null;
  private livenessTimer: NodeJS.Timeout | null = null;
  private lastFollowerDriftCheckTime: number = 0;
  private lastSpotifyCommandRtt: number = 120;

  constructor() {}

  public init(wss: WebSocketServer): void {
    this.wss = wss;
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws, req);
    });

    // Start server-side Spotify polling loop (every 4 seconds)
    this.startSpotifyPollingLoop();

    // Start aggressive liveness monitor (every 2.5 seconds) to guarantee real-time online/offline accuracy
    this.startLivenessMonitor();

    // Start server-authoritative autoplay monitor to auto-advance tracks when completed
    this.startPlaybackAutoplayMonitor();
  }

  private startLivenessMonitor(): void {
    if (this.livenessTimer) clearInterval(this.livenessTimer);
    this.livenessTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;

      for (const [id, client] of this.clients.entries()) {
        const isClosed = client.ws.readyState !== WebSocket.OPEN;
        const isTimedOut = now - client.lastHeartbeat > 9000; // 3 missed pings (pings occur every 3s)

        if (isClosed || isTimedOut) {
          try {
            client.ws.terminate();
          } catch {}
          this.clients.delete(id);
          changed = true;
        }
      }

      if (changed) {
        this.broadcastState();
      }
    }, 2500);
  }

  private startPlaybackAutoplayMonitor(): void {
    setInterval(() => {
      const state = appStorage.getSessionState();
      if (!state.playing || state.track.sourceType === 'spotify') return;

      const now = Date.now();
      const elapsed = Math.max(0, now - state.serverTime);
      const currentPos = state.positionMs + elapsed;

      // When track reaches the end of its full duration, advance to next track
      if (state.track.durationMs > 0 && currentPos >= state.track.durationMs) {
        const currentIdx = ROMANTIC_55_PLAYLIST.findIndex((t) => t.id === state.track.id);
        const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % ROMANTIC_55_PLAYLIST.length;
        const nextTrack = ROMANTIC_55_PLAYLIST[nextIdx];

        const newState: SessionState = {
          ...state,
          track: nextTrack,
          positionMs: 0,
          serverTime: now,
          playing: true,
          rev: state.rev + 1,
        };

        appStorage.setSessionState(newState);
        this.broadcastState();
      }
    }, 1000);
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    let clientIdentity: UserIdentity | null = null;

    ws.on('message', async (raw: Buffer) => {
      // 1. Message size limit (32 KB)
      if (raw.length > 32 * 1024) {
        ws.send(JSON.stringify({ type: 'error', message: 'Message payload too large' }));
        return;
      }

      let data: any;
      try {
        data = JSON.parse(raw.toString('utf-8'));
      } catch {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON payload' }));
        return;
      }

      // 2. Authentication handshake
      if (data.type === 'auth') {
        const identity = data.identity as UserIdentity;
        const secret = String(data.pairingSecret || '');

        if (identity !== 'SAKSHAM' && identity !== 'HER') {
          ws.send(JSON.stringify({ type: 'auth_result', success: false, error: 'Unknown identity' }));
          ws.close(4001, 'Unauthorized identity');
          return;
        }

        if (!appStorage.verifyPairingSecret(secret)) {
          ws.send(JSON.stringify({ type: 'auth_result', success: false, error: 'Invalid pairing secret' }));
          ws.close(4002, 'Invalid pairing secret');
          return;
        }

        clientIdentity = identity;
        const existing = this.clients.get(identity);
        if (existing && existing.ws !== ws) {
          try {
            existing.ws.close(4000, 'Replaced by newer session');
          } catch {}
        }

        this.clients.set(identity, {
          ws,
          identity,
          lastMessageTime: Date.now(),
          lastHeartbeat: Date.now(),
          messageCountWindow: 0,
        });

        ws.send(JSON.stringify({
          type: 'auth_result',
          success: true,
          identity,
        }));

        // Send full session state upon successful authentication
        this.broadcastState();
        return;
      }

      // Ensure client is authenticated
      if (!clientIdentity) {
        ws.send(JSON.stringify({ type: 'error', message: 'Not authenticated' }));
        return;
      }

      const client = this.clients.get(clientIdentity);
      if (!client) return;

      const now = Date.now();
      client.lastHeartbeat = now;

      // 3. Rate limiting (max 30 messages per second)
      if (now - client.lastMessageTime > 1000) {
        client.lastMessageTime = now;
        client.messageCountWindow = 0;
      }
      client.messageCountWindow++;
      if (client.messageCountWindow > 30) {
        ws.send(JSON.stringify({ type: 'error', message: 'Rate limit exceeded (too many messages)' }));
        return;
      }

      // 4. Handle Clock Sync Ping
      if (data.type === 'ping') {
        client.lastHeartbeat = Date.now();
        ws.send(JSON.stringify({
          type: 'pong',
          t0: data.t0,
          serverNow: Date.now(),
        }));
        return;
      }

      // 5. Handle Controller / Player Change
      if (data.type === 'set_choice' || data.type === 'set_player') {
        const choice = (data.player || data.choice) as UserIdentity;
        if (choice !== 'SAKSHAM' && choice !== 'HER') return;

        const currentState = appStorage.getSessionState();
        const newState = updateChoice(currentState, clientIdentity, choice, Date.now());
        appStorage.setSessionState(newState);

        this.broadcastState();
        return;
      }

      // 6. Handle Playback Mutation (Play, Pause, Seek, Change Track)
      if (data.type === 'mutate_playback') {
        const mutation = data.mutation as PlaybackMutation;
        // Canonicalize track from ROMANTIC_55_PLAYLIST to guarantee full length
        if (mutation.type === 'change_track' && mutation.track) {
          const canonical = ROMANTIC_55_PLAYLIST.find((t) => t.id === mutation.track?.id);
          if (canonical) {
            mutation.track = {
              ...canonical,
              durationMs: canonical.durationMs,
              audioUrl: canonical.audioUrl,
            };
          }
        }
        const currentState = appStorage.getSessionState();

        const result = applyPlaybackMutation(currentState, mutation, clientIdentity, Date.now());
        if (!result.success) {
          ws.send(JSON.stringify({
            type: 'mutation_rejected',
            error: result.error,
          }));
          return;
        }

        appStorage.setSessionState(result.newState);
        this.broadcastState();

        // If in Spotify mode, dispatch to Spotify devices!
        if (result.newState.track.sourceType === 'spotify') {
          this.dispatchSpotifyMutation(result.newState, mutation);
        }
        return;
      }

      // 7. Handle Battery State Update
      if (data.type === 'update_battery' && data.battery) {
        const rawBat = data.battery;
        const level = Math.max(0, Math.min(100, Math.round(Number(rawBat.level) || 0)));
        const charging = Boolean(rawBat.charging);
        const isLowPowerMode = Boolean(rawBat.isLowPowerMode);
        const isManual = Boolean(rawBat.isManual);

        appStorage.updateUser(clientIdentity, {
          battery: {
            level,
            charging,
            isLowPowerMode,
            isManual,
            updatedAt: Date.now(),
          },
        });
        this.broadcastState();
        return;
      }
    });

    ws.on('close', () => {
      if (clientIdentity && this.clients.get(clientIdentity)?.ws === ws) {
        this.clients.delete(clientIdentity);
        this.broadcastState();
      }
    });

    ws.on('error', (err) => {
      console.warn(`WebSocket error on client [${clientIdentity}]:`, err);
    });
  }

  public broadcastState(extraNotice?: { message: string; level: 'info' | 'warning' | 'error' }): void {
    const sessionState = appStorage.getSessionState();
    const now = Date.now();
    const sakshamClient = this.clients.get('SAKSHAM');
    const herClient = this.clients.get('HER');

    const partnerConnected = {
      SAKSHAM: Boolean(
        sakshamClient &&
        sakshamClient.ws.readyState === WebSocket.OPEN &&
        now - sakshamClient.lastHeartbeat < 10000
      ),
      HER: Boolean(
        herClient &&
        herClient.ws.readyState === WebSocket.OPEN &&
        now - herClient.lastHeartbeat < 10000
      ),
    };

    const isSlowMode = spotifyService.getRateLimitSlowMode();
    const notice = extraNotice || (isSlowMode ? { message: 'Sync slowed (rate limit)', level: 'warning' } : undefined);

    const payload = JSON.stringify({
      type: 'sync_state',
      sessionState,
      partners: partnerConnected,
      batteries: {
        SAKSHAM: appStorage.getUser('SAKSHAM').battery || null,
        HER: appStorage.getUser('HER').battery || null,
      },
      notice,
      users: {
        SAKSHAM: {
          spotifyConnected: Boolean(appStorage.getUser('SAKSHAM').spotifyAccessToken),
          spotifyDisplayName: appStorage.getUser('SAKSHAM').spotifyDisplayName,
          spotifyIsPremium: appStorage.getUser('SAKSHAM').spotifyIsPremium,
          deviceName: appStorage.getUser('SAKSHAM').deviceName,
        },
        HER: {
          spotifyConnected: Boolean(appStorage.getUser('HER').spotifyAccessToken),
          spotifyDisplayName: appStorage.getUser('HER').spotifyDisplayName,
          spotifyIsPremium: appStorage.getUser('HER').spotifyIsPremium,
          deviceName: appStorage.getUser('HER').deviceName,
        },
      },
    });

    for (const [_, client] of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(payload);
        } catch {}
      }
    }
  }

  /**
   * Dispatches Spotify playback changes to devices for both accounts.
   * Since iOS suspends background web tabs, the server dispatches directly via Spotify Connect!
   */
  private async dispatchSpotifyMutation(state: SessionState, mutation: PlaybackMutation): Promise<void> {
    if (!state.controller) return;

    const controller = state.controller;
    const follower: UserIdentity = controller === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
    const trackUri = state.track.spotifyUri;

    const tStart = Date.now();

    try {
      if (mutation.type === 'play') {
        // Send play to both accounts (or follower)
        const playPromises = [
          spotifyService.play(controller, {
            spotifyUri: trackUri,
            positionMs: state.positionMs,
            measuredRttMs: this.lastSpotifyCommandRtt,
          }),
          spotifyService.play(follower, {
            spotifyUri: trackUri,
            positionMs: state.positionMs,
            measuredRttMs: this.lastSpotifyCommandRtt,
          }),
        ];

        const [ctrlRes, fllwRes] = await Promise.all(playPromises);
        this.lastSpotifyCommandRtt = Math.max(50, Date.now() - tStart);

        // Check if track unavailable on either account
        if (ctrlRes.error?.code === 'UNAVAILABLE' || fllwRes.error?.code === 'UNAVAILABLE') {
          const failedUser = ctrlRes.error?.code === 'UNAVAILABLE' ? controller : follower;
          // Pause both and broadcast failure
          await Promise.all([
            spotifyService.pause(controller),
            spotifyService.pause(follower),
          ]);
          this.broadcastState({
            message: `Track unavailable on ${failedUser}'s Spotify account. Playback stopped.`,
            level: 'error',
          });
        }
      } else if (mutation.type === 'pause') {
        await Promise.all([
          spotifyService.pause(controller),
          spotifyService.pause(follower),
        ]);
      } else if (mutation.type === 'seek') {
        const targetPos = mutation.positionMs || 0;
        await Promise.all([
          spotifyService.seek(controller, targetPos),
          spotifyService.seek(follower, targetPos),
        ]);
      } else if (mutation.type === 'change_track') {
        if (trackUri) {
          await Promise.all([
            spotifyService.play(controller, { spotifyUri: trackUri, positionMs: 0 }),
            spotifyService.play(follower, { spotifyUri: trackUri, positionMs: 0 }),
          ]);
        }
      }
    } catch (err) {
      console.error('Error dispatching Spotify mutation:', err);
    }
  }

  /**
   * Background polling loop:
   * Polls controller's Spotify player state every 4 seconds to detect manual in-app Spotify changes.
   * Performs follower drift check at most once per 10 seconds.
   */
  private startSpotifyPollingLoop(): void {
    if (this.pollingTimer) clearInterval(this.pollingTimer);

    this.pollingTimer = setInterval(async () => {
      const state = appStorage.getSessionState();
      if (!state.controller || state.track.sourceType !== 'spotify') {
        return;
      }

      const controller = state.controller;
      const follower: UserIdentity = controller === 'SAKSHAM' ? 'HER' : 'SAKSHAM';

      // 1. Poll controller's player state
      const { state: ctrlSpotifyState, error } = await spotifyService.getPlaybackState(controller);

      if (error?.status === 429) {
        this.broadcastState({
          message: 'Sync slowed (rate limit)',
          level: 'warning',
        });
        return;
      }

      if (ctrlSpotifyState) {
        let stateChanged = false;
        const now = Date.now();

        // Detect play/pause change from Spotify app
        if (ctrlSpotifyState.is_playing !== state.playing) {
          state.playing = ctrlSpotifyState.is_playing;
          state.positionMs = ctrlSpotifyState.progress_ms;
          state.serverTime = now;
          state.rev++;
          stateChanged = true;

          // Propagate to follower
          if (state.playing) {
            spotifyService.play(follower, {
              spotifyUri: state.track.spotifyUri,
              positionMs: state.positionMs,
              measuredRttMs: this.lastSpotifyCommandRtt,
            });
          } else {
            spotifyService.pause(follower);
          }
        } else if (state.playing) {
          // Detect manual seek jump (> 3000ms jump)
          const expectedPos = state.positionMs + (now - state.serverTime);
          const diff = Math.abs(ctrlSpotifyState.progress_ms - expectedPos);
          if (diff > 3000) {
            state.positionMs = ctrlSpotifyState.progress_ms;
            state.serverTime = now;
            state.rev++;
            stateChanged = true;

            // Propagate seek to follower
            spotifyService.seek(follower, state.positionMs);
          }
        }

        // Detect track change in Spotify app
        if (
          ctrlSpotifyState.item &&
          ctrlSpotifyState.item.uri &&
          ctrlSpotifyState.item.uri !== state.track.spotifyUri
        ) {
          const item = ctrlSpotifyState.item;
          state.track = {
            id: item.id,
            title: item.name,
            artist: item.artists.map((a) => a.name).join(', '),
            durationMs: item.duration_ms,
            albumArtUrl: item.album?.images?.[0]?.url,
            sourceType: 'spotify',
            spotifyUri: item.uri,
          };
          state.positionMs = ctrlSpotifyState.progress_ms;
          state.serverTime = now;
          state.rev++;
          stateChanged = true;

          // Play on follower
          spotifyService.play(follower, {
            spotifyUri: item.uri,
            positionMs: state.positionMs,
            measuredRttMs: this.lastSpotifyCommandRtt,
          });
        }

        if (stateChanged) {
          appStorage.setSessionState(state);
          this.broadcastState();
        }
      }

      // 2. Follower drift check: performed NO MORE than once per 10 seconds!
      const now = Date.now();
      if (state.playing && now - this.lastFollowerDriftCheckTime >= 10000) {
        this.lastFollowerDriftCheckTime = now;
        const { state: followerSpotifyState } = await spotifyService.getPlaybackState(follower);

        if (followerSpotifyState && followerSpotifyState.is_playing) {
          const targetFollowerPos = state.positionMs + (now - state.serverTime);
          const followerDrift = followerSpotifyState.progress_ms - targetFollowerPos;

          // If follower has drifted more than 1500ms, nudge / seek to correct
          if (Math.abs(followerDrift) > 1500) {
            spotifyService.seek(follower, targetFollowerPos);
          }
        }
      }
    }, 4000);
  }
}

export const syncServer = new SyncServer();
