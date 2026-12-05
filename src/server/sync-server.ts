/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Server as HttpServer, IncomingMessage } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import {
  UserIdentity,
  SessionState,
  TrackMetadata,
  applyPlaybackMutation,
  updateChoice,
  DEFAULT_TEST_TRACK,
} from '../lib/session-state.js';
import { DeviceBatteryInfo } from '../lib/battery.js';
import { DrawingStroke } from '../lib/drawing-types.js';
import { MAX_SESSION_NOTES, validateSharedNote } from '../lib/shared-notes.js';
import { spotifyService } from './spotify-client.js';
import { getStorage, Storage } from './storage/index.js';
import { verifySessionToken } from './security/crypto.js';
import { extractRawSessionToken } from './security/middleware.js';
import { safeLog } from './security/env.js';
import { wsClientLimiter, wsRoomLimiter } from './security/rate-limit.js';
import { WsClientMessageSchema } from './security/schemas.js';
import {
  computeTrackKey,
  pickNextTrackInRoom,
  resolveTrackByKey,
} from './providers/track-resolver.js';
import { validateAndResolveExternalUrl, validateExternalMediaUrl } from './security/ssrf.js';

interface AuthenticatedClient {
  ws: WebSocket;
  roomId: string;
  slot: UserIdentity;
  deviceId: string;
  lastPingAt: number;
  lastRttMs: number;
  authenticated: boolean;
}

interface RoomRuntime {
  roomId: string;
  clients: Map<UserIdentity, AuthenticatedClient>;
  batteries: Record<UserIdentity, DeviceBatteryInfo | null>;
  sessionState: SessionState;
  playbackMode: { shuffle: boolean; repeat: 'off' | 'all' | 'one' };
  preResolvedForRev: number;
  nextTrackPreview: TrackMetadata | null;
  lastEmptyAt: number | null;
  lastSpotifyPollAt: number;
  slotOfflineSince: Record<UserIdentity, number | null>;
}

const ROOM_IDLE_EVICT_MS = 15 * 60 * 1000; // 15 minutes
const HOST_TAKEOVER_OFFLINE_MS = 30 * 1000; // 30 seconds

/**
 * Multi-room real-time synchronization WebSocket server.
 * Enforces strict room isolation, session-token auth, zod validation,
 * rate limiting, server-side trackKey resolution, and pre-resolved nextTrack handoff.
 */
export class SyncServer {
  private wss: WebSocketServer;
  private rooms = new Map<string, RoomRuntime>();
  private tickInterval: NodeJS.Timeout | null = null;

  constructor(httpServer: HttpServer) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 128 * 1024 });
    this.setupWebSocketServer();
  }

  private get storage(): Storage {
    return getStorage();
  }

  private ensureTickLoop(): void {
    if (this.tickInterval) return;
    this.tickInterval = setInterval(() => {
      void this.runRoomTicks();
    }, 1000);
  }

  private maybeStopTickLoop(): void {
    if (this.rooms.size === 0 && this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  private getOrLoadRoom(roomId: string): RoomRuntime | null {
    const existing = this.rooms.get(roomId);
    if (existing) {
      existing.lastEmptyAt = null;
      return existing;
    }
    const record = this.storage.getRoomById(roomId);
    if (!record) return null;

    const runtime: RoomRuntime = {
      roomId,
      clients: new Map(),
      batteries: { SAKSHAM: null, HER: null },
      sessionState: {
        ...record.sessionState,
        serverTime: Date.now(),
      },
      playbackMode: record.playbackMode || { shuffle: false, repeat: 'off' },
      preResolvedForRev: -1,
      nextTrackPreview: null,
      lastEmptyAt: null,
      lastSpotifyPollAt: 0,
      slotOfflineSince: {
        SAKSHAM: record.lastActive.SAKSHAM || Date.now() - HOST_TAKEOVER_OFFLINE_MS,
        HER: record.lastActive.HER || Date.now() - HOST_TAKEOVER_OFFLINE_MS,
      },
    };
    this.rooms.set(roomId, runtime);
    this.ensureTickLoop();
    return runtime;
  }

  private setupWebSocketServer(): void {
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      let client: AuthenticatedClient | null = null;

      // Authenticate immediately from HttpOnly cookie / Authorization header if present
      const cookieToken = extractRawSessionToken(req);

      const completeAuth = (rawToken: string | null) => {
        if (!rawToken) {
          this.send(ws, { type: 'auth_result', success: false, error: 'Authentication required' });
          ws.close(4001, 'Authentication required');
          return;
        }

        const claims = verifySessionToken(rawToken);
        if (!claims) {
          this.send(ws, { type: 'auth_result', success: false, error: 'Session expired or invalid' });
          ws.close(4001, 'Invalid session');
          return;
        }

        const device = this.storage.getDevice(claims.roomId, claims.deviceId);
        if (!device || device.slot !== claims.slot) {
          this.send(ws, { type: 'auth_result', success: false, error: 'Device not authorized in room' });
          ws.close(4001, 'Device revoked');
          return;
        }

        const room = this.getOrLoadRoom(claims.roomId);
        if (!room) {
          this.send(ws, { type: 'auth_result', success: false, error: 'Room not found' });
          ws.close(4001, 'Room not found');
          return;
        }

        // Replace existing socket in same slot for this room cleanly
        const existingInSlot = room.clients.get(claims.slot);
        if (existingInSlot && existingInSlot.ws !== ws) {
          try {
            existingInSlot.ws.close(4000, 'Replaced by newer connection');
          } catch {}
        }

        const now = Date.now();
        client = {
          ws,
          roomId: claims.roomId,
          slot: claims.slot,
          deviceId: claims.deviceId,
          lastPingAt: now,
          lastRttMs: 0,
          authenticated: true,
        };

        room.clients.set(claims.slot, client);
        room.slotOfflineSince[claims.slot] = null;
        room.lastEmptyAt = null;
        this.storage.updateLastActive(room.roomId, claims.slot, now);
        this.storage.touchDevice(room.roomId, claims.deviceId, now);

        this.send(ws, {
          type: 'auth_result',
          success: true,
          roomId: room.roomId,
          identity: claims.slot,
          deviceId: claims.deviceId,
          serverNow: now,
        });

        void this.broadcastRoomState(room);
      };

      let authTimeout: ReturnType<typeof setTimeout> | null = null;
      if (cookieToken) {
        completeAuth(cookieToken);
      } else {
        authTimeout = setTimeout(() => {
          if (!client || !client.authenticated) {
            ws.close(4002, 'Authentication timeout');
          }
        }, 8000);
        authTimeout.unref?.();
      }

      ws.on('close', () => {
        if (authTimeout) {
          clearTimeout(authTimeout);
          authTimeout = null;
        }
      });

      ws.on('message', (rawData) => {
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(rawData.toString());
        } catch {
          return;
        }

        const validated = WsClientMessageSchema.safeParse(parsedJson);
        if (!validated.success) {
          this.send(ws, { type: 'mutation_rejected', error: 'Invalid message payload' });
          return;
        }

        const msg = validated.data;

        if (msg.type === 'auth') {
          if (authTimeout) {
            clearTimeout(authTimeout);
            authTimeout = null;
          }
          if (client?.authenticated) return;
          completeAuth(msg.token || cookieToken);
          return;
        }

        if (!client || !client.authenticated) {
          // If client immediately sent messages while having a valid cookie, auto-auth once
          if (cookieToken) {
            if (authTimeout) {
              clearTimeout(authTimeout);
              authTimeout = null;
            }
            completeAuth(cookieToken);
          }
          if (!client || !client.authenticated) {
            this.send(ws, { type: 'mutation_rejected', error: 'Not authenticated' });
            return;
          }
        }

        // Per-client & per-room WS rate limiting (exempt high-frequency ping)
        if (msg.type !== 'ping') {
          const clientLimit = wsClientLimiter.consume(`${client.roomId}:${client.deviceId}`);
          const roomLimit = wsRoomLimiter.consume(client.roomId);
          if (!clientLimit.allowed || !roomLimit.allowed) {
            return;
          }
        }

        const room = this.rooms.get(client.roomId);
        if (!room) return;

        void this.handleAuthenticatedMessage(room, client, msg);
      });

      ws.on('close', () => {
        if (authTimeout) {
          clearTimeout(authTimeout);
          authTimeout = null;
        }
        if (!client) return;
        const room = this.rooms.get(client.roomId);
        if (!room) return;

        if (room.clients.get(client.slot)?.ws === ws) {
          room.clients.delete(client.slot);
          const now = Date.now();
          room.slotOfflineSince[client.slot] = now;
          this.storage.updateLastActive(room.roomId, client.slot, now);

          if (room.clients.size === 0) {
            room.lastEmptyAt = now;
          } else {
            void this.broadcastRoomState(room);
          }
        }
      });

      ws.on('error', () => {
        // Handled on close
      });
    });
  }

  private async handleAuthenticatedMessage(
    room: RoomRuntime,
    client: AuthenticatedClient,
    msg: ReturnType<typeof WsClientMessageSchema.parse>
  ): Promise<void> {
    const now = Date.now();

    switch (msg.type) {
      case 'ping': {
        client.lastPingAt = now;
        this.send(client.ws, { type: 'pong', t0: msg.t0, serverNow: now });
        return;
      }

      case 'update_battery': {
        const prevBattery = room.batteries[client.slot];
        room.batteries[client.slot] = {
          level:
            typeof msg.battery.level === 'number'
              ? msg.battery.level
              : prevBattery?.level ?? 100,
          charging:
            typeof msg.battery.charging === 'boolean'
              ? msg.battery.charging
              : prevBattery?.charging ?? false,
          isManual: Boolean(msg.battery.isManual),
          updatedAt: now,
        };
        await this.broadcastRoomState(room);
        return;
      }

      case 'set_choice': {
        room.sessionState = updateChoice(room.sessionState, client.slot, msg.choice, now);
        this.storage.saveSessionState(room.roomId, room.sessionState);
        await this.broadcastRoomState(room);
        return;
      }

      case 'takeover_host': {
        const currentHost = room.sessionState.controller;
        const partnerSlot: UserIdentity = client.slot === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
        const hostOfflineSince = currentHost && currentHost !== client.slot
          ? room.slotOfflineSince[currentHost]
          : null;
        const canTakeover =
          !currentHost ||
          currentHost === client.slot ||
          (!room.clients.has(partnerSlot) &&
            hostOfflineSince !== null &&
            now - hostOfflineSince >= HOST_TAKEOVER_OFFLINE_MS);

        if (!canTakeover) {
          this.send(client.ws, {
            type: 'mutation_rejected',
            error: 'Partner is still online. Agree on host together or wait 30s if offline.',
          });
          return;
        }

        room.sessionState = {
          ...room.sessionState,
          choice: { SAKSHAM: client.slot, HER: client.slot },
          controller: client.slot,
          serverTime: now,
          rev: room.sessionState.rev + 1,
        };
        this.storage.saveSessionState(room.roomId, room.sessionState);
        await this.broadcastRoomState(room, {
          message: 'Host handoff complete',
          level: 'info',
        });
        return;
      }

      case 'set_playback_mode': {
        room.playbackMode = {
          shuffle: msg.shuffle !== undefined ? msg.shuffle : room.playbackMode.shuffle,
          repeat: msg.repeat !== undefined ? msg.repeat : room.playbackMode.repeat,
        };
        this.storage.updatePlaybackMode(room.roomId, room.playbackMode);
        room.preResolvedForRev = -1;
        await this.broadcastRoomState(room);
        return;
      }

      case 'mutate_playback': {
        const mut = msg.mutation;
        let resolvedTrack: TrackMetadata | undefined;

        if (mut.type === 'change_track') {
          const requestedKey =
            mut.trackKey ||
            (mut.track
              ? computeTrackKey({
                  id: mut.track.id,
                  sourceType: mut.track.sourceType,
                  spotifyUri: mut.track.spotifyUri,
                })
              : '');

          if (!requestedKey) {
            this.send(client.ws, { type: 'mutation_rejected', error: 'Missing trackKey' });
            return;
          }

          if (requestedKey.startsWith('spotify:')) {
            const spotifyUri = requestedKey.slice('spotify:'.length);
            const roomRecord = this.storage.getRoomById(room.roomId);
            if (!roomRecord?.spotifyEnabled) {
              this.send(client.ws, {
                type: 'mutation_rejected',
                error: 'Spotify is disabled for this room',
              });
              return;
            }
            const resolvedSpotify = await spotifyService.resolveTrackByUri(
              room.roomId,
              client.slot,
              spotifyUri
            );
            if (!resolvedSpotify) {
              this.send(client.ws, {
                type: 'mutation_rejected',
                error: 'Could not verify Spotify track',
              });
              return;
            }
            resolvedTrack = {
              id: resolvedSpotify.id,
              trackKey: requestedKey,
              title: resolvedSpotify.title,
              artist: resolvedSpotify.artist,
              durationMs: resolvedSpotify.durationMs,
              albumArtUrl: resolvedSpotify.albumArtUrl,
              sourceType: 'spotify',
              spotifyUri: resolvedSpotify.spotifyUri,
            };
          } else {
            const found = await resolveTrackByKey(this.storage, room.roomId, requestedKey, {
              allowHeal: false,
            });
            if (found) {
              resolvedTrack = found;
            } else if (requestedKey.startsWith('voice:') && mut.track?.sourceType === 'voice') {
              // Cloud Firestore voice note: server constructs strictly room-scoped URI (never trusts client URL)
              const rawVoiceId = requestedKey.slice('voice:'.length);
              if (!/^[A-Za-z0-9_-]{4,120}$/.test(rawVoiceId)) {
                this.send(client.ws, {
                  type: 'mutation_rejected',
                  error: 'Invalid voice note identifier',
                });
                return;
              }
              const durationMs = Math.min(310_000, Math.max(500, mut.track.durationMs || 5000));
              resolvedTrack = {
                id: requestedKey,
                trackKey: requestedKey,
                title: mut.track.title || 'Voice Note',
                artist: mut.track.artist || 'Voice Note',
                durationMs,
                albumArtUrl: '',
                sourceType: 'voice',
                audioUrl: `firestore-voice://${room.roomId}/${rawVoiceId}`,
                genre: 'Voice Note',
                isVoiceNote: true,
                voiceNoteId: rawVoiceId,
              };
            } else if (
              requestedKey.startsWith('url:') &&
              mut.track?.sourceType === 'stream' &&
              mut.track.audioUrl
            ) {
              // Cloud Firestore added direct stream track after ephemeral container restart: enforce strict SSRF check
              const urlCheck = await validateAndResolveExternalUrl(mut.track.audioUrl);
              if (!urlCheck.valid || !urlCheck.normalized) {
                this.send(client.ws, {
                  type: 'mutation_rejected',
                  error: 'Stream URL is not allowed',
                });
                return;
              }
              let safeArtUrl = '';
              if (mut.track.albumArtUrl) {
                const artCheck = validateExternalMediaUrl(mut.track.albumArtUrl);
                if (artCheck.valid && artCheck.normalized) {
                  safeArtUrl = artCheck.normalized;
                }
              }
              const durationMs = Math.min(3_600_000, Math.max(500, mut.track.durationMs || 180_000));
              const safeTitle = mut.track.title || 'Shared Stream';
              const safeArtist = mut.track.artist || 'Direct Link';
              this.storage.addLibraryTrack({
                id: requestedKey,
                roomId: room.roomId,
                trackKey: requestedKey,
                provider: 'url',
                externalId: null,
                title: safeTitle,
                artist: safeArtist,
                durationMs,
                albumArtUrl: safeArtUrl,
                audioUrl: urlCheck.normalized,
                genre: 'Added',
                addedBy: client.slot,
                addedAt: now,
              });
              resolvedTrack = {
                id: requestedKey,
                trackKey: requestedKey,
                title: safeTitle,
                artist: safeArtist,
                durationMs,
                albumArtUrl: safeArtUrl,
                sourceType: 'stream',
                audioUrl: urlCheck.normalized,
                genre: 'Added',
                isAdded: true,
              };
            } else {
              this.send(client.ws, {
                type: 'mutation_rejected',
                error: 'Track is not available in this room',
              });
              return;
            }
          }
        }

        const result = applyPlaybackMutation(
          room.sessionState,
          {
            type: mut.type,
            positionMs: mut.positionMs,
            trackKey: resolvedTrack?.trackKey,
            track: resolvedTrack,
          },
          client.slot,
          now
        );

        if (!result.success) {
          this.send(client.ws, { type: 'mutation_rejected', error: result.error });
          return;
        }

        room.sessionState = result.newState;
        room.preResolvedForRev = -1;
        this.storage.saveSessionState(room.roomId, room.sessionState);
        await this.broadcastRoomState(room);

        if (room.sessionState.track.sourceType === 'spotify') {
          await this.dispatchSpotifyAction(room, mut.type, room.sessionState, client.lastRttMs);
        }
        return;
      }

      case 'resolve_track': {
        const refreshed = await resolveTrackByKey(this.storage, room.roomId, msg.trackKey, {
          forceRefresh: Boolean(msg.forceRefresh),
          allowHeal: true,
        });
        this.send(client.ws, {
          type: 'track_resolved',
          trackKey: msg.trackKey,
          track: refreshed,
        });
        return;
      }

      case 'track_playback_failed': {
        const current = room.sessionState.track;
        if (current.id !== msg.trackId && current.trackKey !== msg.trackKey) return;
        const key = computeTrackKey(current);

        // Attempt to re-resolve / heal once
        const healed = await resolveTrackByKey(this.storage, room.roomId, key, {
          forceRefresh: true,
          allowHeal: true,
        });

        if (healed && healed.audioUrl && healed.audioUrl !== current.audioUrl) {
          room.sessionState = {
            ...room.sessionState,
            track: healed,
            serverTime: now,
            rev: room.sessionState.rev + 1,
          };
          this.storage.saveSessionState(room.roomId, room.sessionState);
          await this.broadcastRoomState(room, {
            message: `Refreshed stream for ${current.title}`,
            level: 'info',
          });
          return;
        }

        // Skip to next track & notify both phones
        const skippedTitle = current.title;
        const nextTrack = pickNextTrackInRoom(
          this.storage,
          room.roomId,
          current.id,
          room.playbackMode,
          1
        );
        const resolvedNext =
          (await resolveTrackByKey(this.storage, room.roomId, computeTrackKey(nextTrack))) ||
          nextTrack;
        room.sessionState = {
          ...room.sessionState,
          track: resolvedNext,
          positionMs: 0,
          playing: true,
          serverTime: now,
          rev: room.sessionState.rev + 1,
        };
        room.preResolvedForRev = -1;
        this.storage.saveSessionState(room.roomId, room.sessionState);
        await this.broadcastRoomState(room, {
          message: `Couldn't play ${skippedTitle}, skipped`,
          level: 'warning',
        });
        return;
      }

      case 'draw_active_stroke': {
        this.broadcastToPartner(room, client.slot, {
          type: 'draw_active_stroke',
          stroke: {
            ...msg.stroke,
            author: client.slot,
          },
        });
        return;
      }

      case 'draw_stroke': {
        const stroke: DrawingStroke = {
          id: msg.stroke.id,
          points: msg.stroke.points,
          color: msg.stroke.color,
          width: msg.stroke.width,
          author: client.slot,
          timestamp: now,
        };
        this.storage.addStroke(room.roomId, stroke);
        this.broadcastToPartner(room, client.slot, { type: 'draw_stroke', stroke });
        return;
      }

      case 'draw_cursor': {
        this.broadcastToPartner(room, client.slot, {
          type: 'draw_cursor',
          cursor: {
            ...msg.cursor,
            author: client.slot,
            timestamp: now,
          },
        });
        return;
      }

      case 'draw_undo': {
        const remaining = this.storage.undoLastStrokeByAuthor(room.roomId, client.slot);
        this.broadcastToRoom(room.roomId, { type: 'draw_sync', strokes: remaining });
        return;
      }

      case 'draw_clear': {
        this.storage.clearStrokes(room.roomId);
        this.broadcastToRoom(room.roomId, { type: 'draw_clear' });
        return;
      }

      case 'send_heart': {
        this.broadcastToPartner(room, client.slot, {
          type: 'receive_heart',
          heart: {
            id: `heart-${now}-${Math.random().toString(36).slice(2, 7)}`,
            sender: client.slot,
            timestamp: now,
            count: msg.count || 1,
          },
        });
        return;
      }

      case 'heartbeat_start': {
        this.broadcastToPartner(room, client.slot, {
          type: 'heartbeat_start',
          sender: client.slot,
          bpm: msg.bpm || 72,
          timestamp: now,
        });
        return;
      }

      case 'heartbeat_stop': {
        this.broadcastToPartner(room, client.slot, {
          type: 'heartbeat_stop',
          sender: client.slot,
          timestamp: now,
        });
        return;
      }

      case 'update_listener_names': {
        const roomRec = this.storage.getRoomById(room.roomId);
        if (!roomRec) return;
        const updated = {
          SAKSHAM: msg.names.SAKSHAM?.trim().slice(0, 24) || roomRec.listenerNames.SAKSHAM,
          HER: msg.names.HER?.trim().slice(0, 24) || roomRec.listenerNames.HER,
        };
        this.storage.updateListenerNames(room.roomId, updated);
        await this.broadcastRoomState(room);
        return;
      }

      case 'reset_listener_names': {
        this.storage.updateListenerNames(room.roomId, { SAKSHAM: 'Him', HER: 'Her' });
        await this.broadcastRoomState(room);
        return;
      }

      case 'note_create': {
        const validation = validateSharedNote(msg.text);
        if (!validation.valid) {
          this.send(client.ws, { type: 'mutation_rejected', error: validation.error });
          return;
        }
        const currentTrack = room.sessionState.track;
        const note = {
          id: msg.id || `note-${now}-${Math.random().toString(36).slice(2, 8)}`,
          author: client.slot,
          text: validation.sanitized,
          wordCount: validation.wordCount,
          createdAt: now,
          dedicatedTrack: msg.dedicateToCurrentTrack
            ? {
                id: currentTrack.id,
                title: currentTrack.title,
                artist: currentTrack.artist,
              }
            : undefined,
        };
        this.storage.addNote(room.roomId, note, MAX_SESSION_NOTES);
        this.broadcastToRoom(room.roomId, { type: 'note_added', note });
        return;
      }

      case 'note_delete': {
        const deleted = this.storage.deleteNote(room.roomId, msg.id, client.slot);
        if (deleted) {
          this.broadcastToRoom(room.roomId, { type: 'note_deleted', id: msg.id });
        }
        return;
      }

      case 'note_clear': {
        this.storage.clearNotes(room.roomId);
        this.broadcastToRoom(room.roomId, { type: 'note_cleared' });
        return;
      }
    }
  }

  private async runRoomTicks(): Promise<void> {
    const now = Date.now();

    for (const [roomId, room] of this.rooms.entries()) {
      // 1. Evict idle rooms with no clients after 15 minutes
      if (room.clients.size === 0) {
        if (room.lastEmptyAt && now - room.lastEmptyAt >= ROOM_IDLE_EVICT_MS) {
          this.rooms.delete(roomId);
        }
        continue;
      }

      // 2. Check client liveness (drop stale sockets silent > 45s)
      let disconnectedAny = false;
      for (const [slot, client] of room.clients.entries()) {
        if (now - client.lastPingAt > 45_000) {
          try {
            client.ws.terminate();
          } catch {}
          room.clients.delete(slot);
          room.slotOfflineSince[slot] = now;
          this.storage.updateLastActive(roomId, slot, now);
          disconnectedAny = true;
        }
      }
      if (disconnectedAny) {
        if (room.clients.size === 0) {
          room.lastEmptyAt = now;
        } else {
          await this.broadcastRoomState(room);
        }
        continue;
      }

      // 3. Autoplay & 85% next-track pre-resolution for non-Spotify tracks
      const state = room.sessionState;
      if (state.playing && state.track.sourceType !== 'spotify' && state.track.durationMs > 0) {
        const elapsed = Math.max(0, now - state.serverTime);
        const currentPos = state.positionMs + elapsed;

        // Pre-resolve nextTrack at ~85% so clients can prefetch bytes & transition cleanly even while locked
        if (currentPos >= state.track.durationMs * 0.85 && room.preResolvedForRev !== state.rev) {
          room.preResolvedForRev = state.rev;
          const candidate = pickNextTrackInRoom(
            this.storage,
            roomId,
            state.track.id,
            room.playbackMode,
            1
          );
          const resolved =
            (await resolveTrackByKey(this.storage, roomId, computeTrackKey(candidate))) || candidate;
          room.nextTrackPreview = resolved;
          this.broadcastToRoom(roomId, {
            type: 'next_track_ready',
            forRev: state.rev,
            nextTrack: resolved,
          });
        }

        // Advance track automatically at end (+500ms cushion)
        if (currentPos >= state.track.durationMs + 500) {
          const next =
            room.nextTrackPreview ||
            pickNextTrackInRoom(this.storage, roomId, state.track.id, room.playbackMode, 1);
          const resolved =
            (await resolveTrackByKey(this.storage, roomId, computeTrackKey(next))) || next;
          room.nextTrackPreview = null;
          room.preResolvedForRev = -1;
          room.sessionState = {
            ...state,
            track: resolved,
            positionMs: 0,
            playing: true,
            serverTime: now,
            rev: state.rev + 1,
          };
          this.storage.saveSessionState(roomId, room.sessionState);
          await this.broadcastRoomState(room);
        }
      }

      // 4. Spotify polling (every 4s, or 8s in slow mode)
      const pollInterval = spotifyService.getRateLimitSlowMode() ? 8000 : 4000;
      if (
        state.track.sourceType === 'spotify' &&
        state.controller &&
        !spotifyService.isRateLimited() &&
        now - room.lastSpotifyPollAt >= pollInterval
      ) {
        room.lastSpotifyPollAt = now;
        spotifyService.clearRateLimitSlowMode();
        const controller = state.controller;
        const { state: spState, error } = await spotifyService.getPlaybackState(roomId, controller);
        if (error?.code === 'RATE_LIMITED') {
          await this.broadcastRoomState(room, {
            message: `Sync slowed (Spotify rate limit). Retrying in ${error.retryAfterSeconds}s.`,
            level: 'warning',
          });
        } else if (spState?.item) {
          const trackChanged = spState.item.uri !== state.track.spotifyUri;
          const playChanged = spState.is_playing !== state.playing;
          const expectedPos = state.playing ? state.positionMs + (now - state.serverTime) : state.positionMs;
          const drift = Math.abs(spState.progress_ms - expectedPos);
          if (trackChanged || playChanged || drift > 2500) {
            room.sessionState = {
              ...state,
              track: {
                id: spState.item.id,
                trackKey: `spotify:${spState.item.uri}`,
                title: spState.item.name,
                artist: spState.item.artists.map((a) => a.name).join(', '),
                durationMs: spState.item.duration_ms,
                albumArtUrl: spState.item.album?.images?.[0]?.url || '',
                sourceType: 'spotify',
                spotifyUri: spState.item.uri,
              },
              playing: spState.is_playing,
              positionMs: spState.progress_ms,
              serverTime: now,
              rev: state.rev + 1,
            };
            this.storage.saveSessionState(roomId, room.sessionState);
            await this.broadcastRoomState(room);
            const follower: UserIdentity = controller === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
            if (spState.is_playing) {
              await spotifyService.play(roomId, follower, {
                spotifyUri: spState.item.uri,
                positionMs: spState.progress_ms,
              });
            } else {
              await spotifyService.pause(roomId, follower);
            }
          }
        }
      }
    }

    this.maybeStopTickLoop();
  }

  private async dispatchSpotifyAction(
    room: RoomRuntime,
    actionType: string,
    state: SessionState,
    rttMs: number
  ): Promise<void> {
    const targets: UserIdentity[] = ['SAKSHAM', 'HER'];
    const warnings: string[] = [];

    await Promise.all(
      targets.map(async (slot) => {
        const user = this.storage.getSpotifyUser(room.roomId, slot);
        if (!user?.refreshTokenEncrypted && !user?.accessTokenEncrypted) return;

        let res: { success: boolean; error?: { message: string } };
        if (actionType === 'pause') {
          res = await spotifyService.pause(room.roomId, slot);
        } else if (actionType === 'seek') {
          res = await spotifyService.seek(room.roomId, slot, state.positionMs);
        } else {
          res = await spotifyService.play(room.roomId, slot, {
            spotifyUri: state.track.spotifyUri,
            positionMs: state.positionMs,
            measuredRttMs: rttMs,
          });
        }
        if (!res.success && res.error) {
          warnings.push(`${slot}: ${res.error.message}`);
        }
      })
    );

    if (warnings.length > 0) {
      await this.broadcastRoomState(room, { message: warnings.join(' · '), level: 'warning' });
    }
  }

  public async broadcastRoomState(
    roomOrId: RoomRuntime | string,
    notice?: { message: string; level: 'info' | 'warning' | 'error' }
  ): Promise<void> {
    const room = typeof roomOrId === 'string' ? this.rooms.get(roomOrId) : roomOrId;
    if (!room) return;
    const rec = this.storage.getRoomById(room.roomId);
    if (!rec) return;

    // Refresh voice note signed URLs if current track is a voice note
    let sessionStateToSend = room.sessionState;
    if (sessionStateToSend.track.sourceType === 'voice' && sessionStateToSend.track.trackKey) {
      const refreshed = await resolveTrackByKey(
        this.storage,
        room.roomId,
        sessionStateToSend.track.trackKey
      );
      if (refreshed) {
        sessionStateToSend = { ...sessionStateToSend, track: refreshed };
        room.sessionState = sessionStateToSend;
      }
    }

    const payload = {
      type: 'sync_state',
      roomId: room.roomId,
      sessionState: sessionStateToSend,
      playbackMode: room.playbackMode,
      spotifyEnabled: rec.spotifyEnabled,
      partners: {
        SAKSHAM: room.clients.has('SAKSHAM'),
        HER: room.clients.has('HER'),
      },
      slotOfflineSince: room.slotOfflineSince,
      lastActive: rec.lastActive,
      listenerNames: rec.listenerNames,
      batteries: room.batteries,
      users: spotifyService.getRoomUsersPublicStatus(room.roomId),
      drawingStrokes: this.storage.listStrokes(room.roomId),
      sharedNotes: this.storage.listNotes(room.roomId),
      notice,
    };

    this.broadcastToRoom(room.roomId, payload);
  }

  public broadcastToRoom(roomId: string, payload: unknown): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const raw = JSON.stringify(payload);
    for (const client of room.clients.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(raw);
      }
    }
  }

  private broadcastToPartner(room: RoomRuntime, senderSlot: UserIdentity, payload: unknown): void {
    const partnerSlot: UserIdentity = senderSlot === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
    const partner = room.clients.get(partnerSlot);
    if (partner && partner.ws.readyState === WebSocket.OPEN) {
      partner.ws.send(JSON.stringify(payload));
    }
  }

  public switchRoomToTestSource(roomId: string): void {
    const room = this.getOrLoadRoom(roomId);
    if (!room) return;
    room.sessionState = {
      ...room.sessionState,
      track: { ...DEFAULT_TEST_TRACK, trackKey: `builtin:${DEFAULT_TEST_TRACK.id}` },
      playing: false,
      positionMs: 0,
      serverTime: Date.now(),
      rev: room.sessionState.rev + 1,
    };
    this.storage.saveSessionState(roomId, room.sessionState);
    void this.broadcastRoomState(room, { message: 'Switched back to built-in Web Audio', level: 'info' });
  }

  public disconnectDevice(roomId: string, deviceId: string, reason = 'Signed out'): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    for (const [slot, client] of room.clients.entries()) {
      if (client.deviceId === deviceId) {
        try {
          client.ws.close(4001, reason);
        } catch {}
        room.clients.delete(slot);
      }
    }
  }

  public disconnectRoom(roomId: string, reason = 'Room deleted'): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    for (const client of room.clients.values()) {
      try {
        client.ws.close(4001, reason);
      } catch {}
    }
    room.clients.clear();
    this.rooms.delete(roomId);
    this.maybeStopTickLoop();
  }

  public getActiveRoomCount(): number {
    return this.rooms.size;
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  public shutdown(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    try {
      for (const clientWs of this.wss.clients) {
        clientWs.terminate();
      }
      this.wss.close();
    } catch {}
    safeLog('info', 'SyncServer shut down cleanly');
  }
}
