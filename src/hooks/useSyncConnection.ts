/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import {
  UserIdentity,
  SessionState,
  PlaybackMutation,
  TrackMetadata,
  INITIAL_SESSION_STATE,
} from '../lib/session-state.js';
import { ClockSync } from '../lib/sync-clock.js';
import { DeviceBatteryInfo } from '../lib/battery.js';
import { DrawingStroke, LiveCursor, ActiveStrokeUpdate } from '../lib/drawing-types.js';
import { SharedNote, MAX_SESSION_NOTES, validateSharedNote } from '../lib/shared-notes.js';
import { getInMemorySessionToken } from '../lib/api-client.js';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface PartnerStatus {
  SAKSHAM: boolean;
  HER: boolean;
}

export interface UserSpotifyStatus {
  spotifyConnected: boolean;
  spotifyDisplayName?: string;
  spotifyIsPremium?: boolean;
  deviceName?: string;
}

export interface SyncNotice {
  message: string;
  level: 'info' | 'warning' | 'error';
}

export interface PlaybackMode {
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
}

export interface VoiceNoteEvent {
  action: 'added' | 'deleted';
  voiceNote?: {
    id: string;
    trackKey: string;
    title: string;
    credit: string;
    uploadedBy: UserIdentity;
    durationMs: number;
    createdAt: number;
    audioUrl?: string;
    albumArtUrl?: string;
    track: TrackMetadata;
  };
  voiceNoteId?: string;
  timestamp: number;
}

export function useSyncConnection(
  roomId: string | null,
  identity: UserIdentity | null,
  onSessionRevoked?: () => void
) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [sessionState, setSessionState] = useState<SessionState>(INITIAL_SESSION_STATE);
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>({ shuffle: false, repeat: 'off' });
  const [spotifyEnabled, setSpotifyEnabled] = useState<boolean>(true);
  const [nextTrackPreview, setNextTrackPreview] = useState<TrackMetadata | null>(null);
  const [partners, setPartners] = useState<PartnerStatus>({ SAKSHAM: false, HER: false });
  const [slotOfflineSince, setSlotOfflineSince] = useState<Record<UserIdentity, number | null>>({
    SAKSHAM: null,
    HER: null,
  });
  const [lastActive, setLastActive] = useState<Record<UserIdentity, number | null>>({
    SAKSHAM: null,
    HER: null,
  });
  const [batteries, setBatteries] = useState<Record<UserIdentity, DeviceBatteryInfo | null>>({
    SAKSHAM: null,
    HER: null,
  });
  const [spotifyUsers, setSpotifyUsers] = useState<Record<UserIdentity, UserSpotifyStatus>>({
    SAKSHAM: { spotifyConnected: false },
    HER: { spotifyConnected: false },
  });
  const [notice, setNotice] = useState<SyncNotice | null>(null);
  const [rtt, setRtt] = useState<number>(0);
  const [offset, setOffset] = useState<number>(0);
  const [drawingStrokes, setDrawingStrokes] = useState<DrawingStroke[]>([]);
  const [partnerActiveStroke, setPartnerActiveStroke] = useState<ActiveStrokeUpdate | null>(null);
  const [partnerCursor, setPartnerCursor] = useState<LiveCursor | null>(null);
  const [incomingHeart, setIncomingHeart] = useState<{
    id: string;
    sender: UserIdentity;
    timestamp: number;
    count?: number;
  } | null>(null);
  const [partnerHeartbeat, setPartnerHeartbeat] = useState<{
    active: boolean;
    sender: UserIdentity | null;
    bpm: number;
    timestamp: number;
  }>({
    active: false,
    sender: null,
    bpm: 72,
    timestamp: 0,
  });
  const [sharedNotes, setSharedNotes] = useState<SharedNote[]>([]);
  const [listenerNames, setListenerNames] = useState<{ SAKSHAM: string; HER: string }>({
    SAKSHAM: 'Him',
    HER: 'Her',
  });
  const [libraryVersion, setLibraryVersion] = useState<number>(0);
  const [likesVersion, setLikesVersion] = useState<number>(0);
  const [voiceNotesVersion, setVoiceNotesVersion] = useState<number>(0);
  const [lastVoiceNoteEvent, setLastVoiceNoteEvent] = useState<VoiceNoteEvent | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const clockSyncRef = useRef<ClockSync>(new ClockSync(8));
  const reconnectAttemptsRef = useRef<number>(0);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onSessionRevokedRef = useRef(onSessionRevoked);
  onSessionRevokedRef.current = onSessionRevoked;

  const connect = useCallback(() => {
    if (!roomId || !identity) return;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
    }

    setConnectionState((prev) => (prev === 'connected' ? 'reconnecting' : 'connecting'));

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      const memToken = getInMemorySessionToken();
      ws.send(
        JSON.stringify({
          type: 'auth',
          ...(memToken ? { token: memToken } : {}),
        })
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === 'auth_result') {
          if (msg.success) {
            setConnectionState('connected');
            reconnectAttemptsRef.current = 0;

            // Immediate clock ping + 3s cadence
            ws.send(JSON.stringify({ type: 'ping', t0: Date.now() }));
            if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
            pingIntervalRef.current = setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'ping', t0: Date.now() }));
              }
            }, 3000);

            if ('getBattery' in navigator && typeof (navigator as any).getBattery === 'function') {
              (navigator as any)
                .getBattery()
                .then((b: any) => {
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(
                      JSON.stringify({
                        type: 'update_battery',
                        battery: {
                          level: Math.round(b.level * 100),
                          charging: b.charging,
                          isManual: false,
                        },
                      })
                    );
                  }
                })
                .catch(() => {});
            } else {
              const saved = localStorage.getItem('synctwo_battery_manual');
              if (saved && ws.readyState === WebSocket.OPEN) {
                try {
                  ws.send(JSON.stringify({ type: 'update_battery', battery: JSON.parse(saved) }));
                } catch {}
              }
            }
          } else {
            setConnectionState('error');
            setNotice({ message: msg.error || 'Session expired. Rejoin your room.', level: 'error' });
            onSessionRevokedRef.current?.();
          }
        } else if (msg.type === 'pong') {
          const t1 = Date.now();
          clockSyncRef.current.recordPong(msg.t0, msg.serverNow, t1);
          setRtt(clockSyncRef.current.getLatestRtt());
          setOffset(clockSyncRef.current.getEstimatedOffset());
        } else if (msg.type === 'sync_state') {
          setSessionState(msg.sessionState);
          if (msg.playbackMode) setPlaybackMode(msg.playbackMode);
          if (typeof msg.spotifyEnabled === 'boolean') setSpotifyEnabled(msg.spotifyEnabled);
          if (msg.partners) setPartners(msg.partners);
          if (msg.slotOfflineSince) setSlotOfflineSince(msg.slotOfflineSince);
          if (msg.listenerNames) setListenerNames(msg.listenerNames);
          if (msg.lastActive) {
            setLastActive((prev) => {
              const now = Date.now();
              return {
                SAKSHAM: msg.partners?.SAKSHAM ? now : (msg.lastActive.SAKSHAM ?? prev.SAKSHAM),
                HER: msg.partners?.HER ? now : (msg.lastActive.HER ?? prev.HER),
              };
            });
          }
          if (msg.batteries) setBatteries(msg.batteries);
          if (msg.users) setSpotifyUsers(msg.users);
          if (msg.notice) setNotice(msg.notice);
          if (Array.isArray(msg.drawingStrokes)) setDrawingStrokes(msg.drawingStrokes);
          if (Array.isArray(msg.sharedNotes)) setSharedNotes(msg.sharedNotes);
        } else if (msg.type === 'next_track_ready' && msg.nextTrack) {
          setNextTrackPreview(msg.nextTrack);
        } else if (msg.type === 'library_updated') {
          setLibraryVersion((v) => v + 1);
        } else if (msg.type === 'likes_updated') {
          setLikesVersion((v) => v + 1);
        } else if (msg.type === 'voice_notes_updated') {
          setVoiceNotesVersion((v) => v + 1);
          setLastVoiceNoteEvent({
            action: msg.action,
            voiceNote: msg.voiceNote,
            voiceNoteId: msg.voiceNoteId,
            timestamp: Date.now(),
          });
        } else if (msg.type === 'draw_active_stroke' && msg.stroke) {
          if (msg.stroke.isEnd) {
            setPartnerActiveStroke(null);
            if (msg.stroke.points?.length > 0) {
              setDrawingStrokes((prev) => {
                if (prev.some((s) => s.id === msg.stroke.id)) return prev;
                return [
                  ...prev,
                  {
                    id: msg.stroke.id,
                    points: msg.stroke.points,
                    color: msg.stroke.color,
                    width: msg.stroke.width,
                    author: msg.stroke.author,
                    timestamp: Date.now(),
                  },
                ];
              });
            }
          } else {
            setPartnerActiveStroke(msg.stroke);
            if (msg.stroke.points?.length > 0) {
              const lastPt = msg.stroke.points[msg.stroke.points.length - 1];
              setPartnerCursor({
                x: lastPt.x,
                y: lastPt.y,
                author: msg.stroke.author,
                isDrawing: true,
                color: msg.stroke.color,
                timestamp: Date.now(),
              });
            }
          }
        } else if (msg.type === 'draw_stroke' && msg.stroke) {
          setDrawingStrokes((prev) => {
            if (prev.some((s) => s.id === msg.stroke.id)) return prev;
            return [...prev, msg.stroke];
          });
        } else if (msg.type === 'draw_cursor' && msg.cursor) {
          setPartnerCursor(msg.cursor);
        } else if (msg.type === 'draw_sync' && Array.isArray(msg.strokes)) {
          setDrawingStrokes(msg.strokes);
        } else if (msg.type === 'draw_clear') {
          setDrawingStrokes([]);
          setPartnerActiveStroke(null);
          setPartnerCursor(null);
        } else if (msg.type === 'receive_heart' && msg.heart) {
          setIncomingHeart(msg.heart);
        } else if (msg.type === 'heartbeat_start') {
          setPartnerHeartbeat({
            active: true,
            sender: msg.sender,
            bpm: msg.bpm || 72,
            timestamp: Date.now(),
          });
        } else if (msg.type === 'heartbeat_stop') {
          setPartnerHeartbeat({
            active: false,
            sender: null,
            bpm: 72,
            timestamp: Date.now(),
          });
        } else if (msg.type === 'note_added' && msg.note) {
          setSharedNotes((prev) => {
            const idx = prev.findIndex((n) => n.id === msg.note.id);
            if (idx !== -1) {
              const copy = [...prev];
              copy[idx] = msg.note;
              return copy;
            }
            const next = [...prev, msg.note];
            return next.length > MAX_SESSION_NOTES ? next.slice(-MAX_SESSION_NOTES) : next;
          });
        } else if (msg.type === 'note_deleted' && typeof msg.id === 'string') {
          setSharedNotes((prev) => prev.filter((n) => n.id !== msg.id));
        } else if (msg.type === 'note_cleared') {
          setSharedNotes([]);
        } else if (msg.type === 'mutation_rejected') {
          setNotice({ message: msg.error || 'Action could not be applied', level: 'warning' });
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = (event) => {
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }

      if (event.code === 4001 || event.code === 4002) {
        setConnectionState('error');
        onSessionRevokedRef.current?.();
        return;
      }

      if (event.code === 4000) {
        // Replaced by a newer tab/connection
        setConnectionState('disconnected');
        return;
      }

      setConnectionState('reconnecting');
      const delay = Math.min(1000 * Math.pow(1.5, reconnectAttemptsRef.current), 10000);
      reconnectAttemptsRef.current++;

      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = setTimeout(() => {
        connect();
      }, delay);
    };

    ws.onerror = () => {
      // Handled via onclose reconnect
    };
  }, [roomId, identity]);

  useEffect(() => {
    if (!roomId || !identity) {
      setConnectionState('disconnected');
      return;
    }

    connect();

    const triggerResync = () => {
      if (document.visibilityState === 'hidden') return;
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        reconnectAttemptsRef.current = 0;
        connect();
      } else {
        try {
          wsRef.current.send(JSON.stringify({ type: 'ping', t0: Date.now() }));
        } catch {}
      }
    };

    const handleOnline = () => {
      reconnectAttemptsRef.current = 0;
      connect();
    };

    document.addEventListener('visibilitychange', triggerResync);
    window.addEventListener('focus', triggerResync);
    window.addEventListener('pageshow', triggerResync);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', triggerResync);
      window.removeEventListener('focus', triggerResync);
      window.removeEventListener('pageshow', triggerResync);
      window.removeEventListener('online', handleOnline);
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
    };
  }, [connect, roomId, identity]);

  const sendRaw = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const sendChoice = useCallback((choice: UserIdentity) => {
    sendRaw({ type: 'set_choice', choice });
  }, [sendRaw]);

  const sendTakeoverHost = useCallback(() => {
    sendRaw({ type: 'takeover_host' });
  }, [sendRaw]);

  const sendSetPlaybackMode = useCallback((patch: Partial<PlaybackMode>) => {
    setPlaybackMode((prev) => ({ ...prev, ...patch }));
    sendRaw({ type: 'set_playback_mode', ...patch });
  }, [sendRaw]);

  const sendPlaybackMutation = useCallback(
    (mutation: PlaybackMutation) => {
      if (mutation.type === 'change_track') {
        const trackKey =
          mutation.trackKey ||
          mutation.track?.trackKey ||
          (mutation.track?.sourceType === 'spotify' && mutation.track.spotifyUri
            ? `spotify:${mutation.track.spotifyUri}`
            : mutation.track?.id?.includes(':')
            ? mutation.track.id
            : mutation.track?.id
            ? `builtin:${mutation.track.id}`
            : undefined);

        const isCloudVoice = mutation.track?.sourceType === 'voice';
        const isUrlTrack = Boolean(trackKey?.startsWith('url:'));
        const safePublicArt =
          mutation.track?.albumArtUrl && mutation.track.albumArtUrl.startsWith('https://')
            ? mutation.track.albumArtUrl.slice(0, 1024)
            : undefined;

        sendRaw({
          type: 'mutate_playback',
          mutation: {
            type: 'change_track',
            positionMs: mutation.positionMs,
            trackKey,
            track: mutation.track
              ? {
                  id: mutation.track.id,
                  sourceType: mutation.track.sourceType,
                  spotifyUri: mutation.track.spotifyUri,
                  ...(isCloudVoice || isUrlTrack
                    ? {
                        title: mutation.track.title?.slice(0, 160),
                        artist: mutation.track.artist?.slice(0, 160),
                        durationMs: Math.max(500, Math.round(mutation.track.durationMs || 5000)),
                        voiceNoteId: mutation.track.voiceNoteId,
                      }
                    : {}),
                  ...(isUrlTrack && mutation.track.audioUrl?.startsWith('http')
                    ? {
                        audioUrl: mutation.track.audioUrl.slice(0, 1024),
                        albumArtUrl: safePublicArt,
                      }
                    : {}),
                }
              : undefined,
          },
        });
        return;
      }

      sendRaw({
        type: 'mutate_playback',
        mutation: {
          type: mutation.type,
          positionMs: mutation.positionMs,
        },
      });
    },
    [sendRaw]
  );

  const sendTrackPlaybackFailed = useCallback(
    (trackId: string, trackKey?: string, reason?: string) => {
      sendRaw({ type: 'track_playback_failed', trackId, trackKey, reason });
    },
    [sendRaw]
  );

  const sendBatteryUpdate = useCallback(
    (bat: Partial<DeviceBatteryInfo>) => {
      sendRaw({ type: 'update_battery', battery: bat });
    },
    [sendRaw]
  );

  const sendDrawingStroke = useCallback(
    (stroke: DrawingStroke) => {
      setDrawingStrokes((prev) => {
        if (prev.some((s) => s.id === stroke.id)) return prev;
        return [...prev, stroke];
      });
      sendRaw({
        type: 'draw_stroke',
        stroke: {
          id: stroke.id,
          points: stroke.points,
          color: stroke.color,
          width: stroke.width,
          timestamp: stroke.timestamp,
        },
      });
    },
    [sendRaw]
  );

  const sendActiveStroke = useCallback(
    (stroke: ActiveStrokeUpdate) => {
      sendRaw({
        type: 'draw_active_stroke',
        stroke: {
          id: stroke.id,
          points: stroke.points,
          color: stroke.color,
          width: stroke.width,
          isEnd: stroke.isEnd,
        },
      });
    },
    [sendRaw]
  );

  const sendDrawingCursor = useCallback(
    (cursor: { x: number; y: number; isDrawing: boolean; color?: string }) => {
      sendRaw({ type: 'draw_cursor', cursor });
    },
    [sendRaw]
  );

  const sendDrawingUndo = useCallback(() => {
    if (identity) {
      setDrawingStrokes((prev) => {
        const copy = [...prev];
        for (let i = copy.length - 1; i >= 0; i--) {
          if (copy[i].author === identity) {
            copy.splice(i, 1);
            break;
          }
        }
        return copy;
      });
    }
    sendRaw({ type: 'draw_undo' });
  }, [identity, sendRaw]);

  const sendDrawingClear = useCallback(() => {
    setDrawingStrokes([]);
    setPartnerCursor(null);
    sendRaw({ type: 'draw_clear' });
  }, [sendRaw]);

  const sendHeart = useCallback(
    (count?: number) => {
      sendRaw({ type: 'send_heart', count: count || 1 });
    },
    [sendRaw]
  );

  const sendHeartbeatStart = useCallback(
    (bpm = 72) => {
      sendRaw({ type: 'heartbeat_start', bpm });
    },
    [sendRaw]
  );

  const sendHeartbeatStop = useCallback(() => {
    sendRaw({ type: 'heartbeat_stop' });
  }, [sendRaw]);

  const sendUpdateListenerNames = useCallback(
    (names: Partial<{ SAKSHAM: string; HER: string }>) => {
      setListenerNames((prev) => ({
        SAKSHAM: names.SAKSHAM?.trim() || prev.SAKSHAM,
        HER: names.HER?.trim() || prev.HER,
      }));
      sendRaw({ type: 'update_listener_names', names });
    },
    [sendRaw]
  );

  const sendResetListenerNames = useCallback(() => {
    setListenerNames({ SAKSHAM: 'Him', HER: 'Her' });
    sendRaw({ type: 'reset_listener_names' });
  }, [sendRaw]);

  const sendSharedNote = useCallback(
    (rawText: string, dedicateToCurrentTrack: boolean) => {
      const validation = validateSharedNote(rawText);
      if (!validation.valid) {
        setNotice({ message: validation.error || 'Invalid note', level: 'warning' });
        return;
      }

      const noteId = `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      if (identity) {
        const currentTrack = sessionState.track;
        const optimisticNote: SharedNote = {
          id: noteId,
          author: identity,
          text: validation.sanitized,
          wordCount: validation.wordCount,
          createdAt: Date.now(),
          dedicatedTrack: dedicateToCurrentTrack
            ? {
                id: currentTrack.id,
                title: currentTrack.title,
                artist: currentTrack.artist,
              }
            : undefined,
        };
        setSharedNotes((prev) => {
          if (prev.some((n) => n.id === noteId)) return prev;
          const next = [...prev, optimisticNote];
          return next.length > MAX_SESSION_NOTES ? next.slice(-MAX_SESSION_NOTES) : next;
        });
      }

      sendRaw({
        type: 'note_create',
        id: noteId,
        text: validation.sanitized,
        dedicateToCurrentTrack,
      });
    },
    [identity, sessionState.track, sendRaw]
  );

  const deleteSharedNote = useCallback(
    (id: string) => {
      setSharedNotes((prev) => prev.filter((n) => n.id !== id));
      sendRaw({ type: 'note_delete', id });
    },
    [sendRaw]
  );

  const clearSharedNotes = useCallback(() => {
    setSharedNotes([]);
    sendRaw({ type: 'note_clear' });
  }, [sendRaw]);

  useEffect(() => {
    if (connectionState !== 'connected') return;
    let batteryManager: any = null;
    const reportBattery = (b: any) => {
      sendBatteryUpdate({
        level: Math.round(b.level * 100),
        charging: b.charging,
        isManual: false,
      });
    };
    const onLevel = () => batteryManager && reportBattery(batteryManager);
    const onCharging = () => batteryManager && reportBattery(batteryManager);

    if ('getBattery' in navigator && typeof (navigator as any).getBattery === 'function') {
      (navigator as any)
        .getBattery()
        .then((b: any) => {
          batteryManager = b;
          reportBattery(b);
          b.addEventListener('levelchange', onLevel);
          b.addEventListener('chargingchange', onCharging);
        })
        .catch(() => {});
    }

    return () => {
      if (batteryManager) {
        batteryManager.removeEventListener?.('levelchange', onLevel);
        batteryManager.removeEventListener?.('chargingchange', onCharging);
      }
    };
  }, [connectionState, sendBatteryUpdate]);

  const clearNotice = useCallback(() => setNotice(null), []);

  return {
    connectionState,
    sessionState,
    playbackMode,
    spotifyEnabled,
    nextTrackPreview,
    partners,
    slotOfflineSince,
    lastActive,
    batteries,
    spotifyUsers,
    notice,
    clearNotice,
    rtt,
    offset,
    clockSync: clockSyncRef.current,
    drawingStrokes,
    partnerActiveStroke,
    partnerCursor,
    incomingHeart,
    partnerHeartbeat,
    libraryVersion,
    likesVersion,
    voiceNotesVersion,
    lastVoiceNoteEvent,
    sendChoice,
    sendTakeoverHost,
    sendSetPlaybackMode,
    sendPlaybackMutation,
    sendTrackPlaybackFailed,
    sendBatteryUpdate,
    sendDrawingStroke,
    sendActiveStroke,
    sendDrawingCursor,
    sendDrawingUndo,
    sendDrawingClear,
    sendHeart,
    sendHeartbeatStart,
    sendHeartbeatStop,
    listenerNames,
    sendUpdateListenerNames,
    sendResetListenerNames,
    sharedNotes,
    sendSharedNote,
    deleteSharedNote,
    clearSharedNotes,
    reconnect: connect,
  };
}
