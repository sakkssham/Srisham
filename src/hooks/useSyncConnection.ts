/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import {
  UserIdentity,
  SessionState,
  PlaybackMutation,
  INITIAL_SESSION_STATE,
} from '../lib/session-state.js';
import { ClockSync } from '../lib/sync-clock.js';

import { DeviceBatteryInfo } from '../lib/battery.js';
import { DrawingStroke, LiveCursor, ActiveStrokeUpdate } from '../lib/drawing-types.js';
import { SharedNote, MAX_SESSION_NOTES, validateSharedNote } from '../lib/shared-notes.js';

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

export function useSyncConnection(
  identity: UserIdentity | null,
  pairingSecret: string | null
) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [sessionState, setSessionState] = useState<SessionState>(INITIAL_SESSION_STATE);
  const [partners, setPartners] = useState<PartnerStatus>({ SAKSHAM: false, HER: false });
  const [lastActive, setLastActive] = useState<Record<UserIdentity, number | null>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('synctwo_last_active_timestamps');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') {
            return {
              SAKSHAM: parsed.SAKSHAM || null,
              HER: parsed.HER || null,
            };
          }
        }
      } catch {}
    }
    return {
      SAKSHAM: null,
      HER: null,
    };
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
  const [incomingHeart, setIncomingHeart] = useState<{ id: string; sender: UserIdentity; timestamp: number; count?: number } | null>(null);
  const [partnerHeartbeat, setPartnerHeartbeat] = useState<{ active: boolean; sender: UserIdentity | null; bpm: number; timestamp: number }>({
    active: false,
    sender: null,
    bpm: 72,
    timestamp: 0,
  });
  const [sharedNotes, setSharedNotes] = useState<SharedNote[]>([]);
  const [listenerNames, setListenerNames] = useState<{ SAKSHAM: string; HER: string }>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('synctwo_listener_names');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && (parsed.SAKSHAM || parsed.HER)) {
            return {
              SAKSHAM: parsed.SAKSHAM || 'Him',
              HER: parsed.HER || 'Her',
            };
          }
        }
      } catch {}
    }
    return { SAKSHAM: 'Him', HER: 'Her' };
  });

  const wsRef = useRef<WebSocket | null>(null);
  const clockSyncRef = useRef<ClockSync>(new ClockSync(8));
  const reconnectAttemptsRef = useRef<number>(0);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const connect = useCallback(() => {
    if (!identity || !pairingSecret) return;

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
      // 1. Send authentication handshake immediately
      ws.send(JSON.stringify({
        type: 'auth',
        identity,
        pairingSecret,
      }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === 'auth_result') {
          if (msg.success) {
            setConnectionState('connected');
            reconnectAttemptsRef.current = 0;

            // Start clock sync ping every 3 seconds
            if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
            pingIntervalRef.current = setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                  type: 'ping',
                  t0: Date.now(),
                }));
              }
            }, 3000);

            // Immediately send battery report
            if ('getBattery' in navigator && typeof (navigator as any).getBattery === 'function') {
              (navigator as any).getBattery().then((b: any) => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({
                    type: 'update_battery',
                    battery: {
                      level: Math.round(b.level * 100),
                      charging: b.charging,
                      isManual: false,
                    },
                  }));
                }
              }).catch(() => {});
            } else {
              const saved = localStorage.getItem('synctwo_battery_manual');
              if (saved && ws.readyState === WebSocket.OPEN) {
                try {
                  const parsed = JSON.parse(saved);
                  ws.send(JSON.stringify({
                    type: 'update_battery',
                    battery: parsed,
                  }));
                } catch {}
              }
            }
          } else {
            setConnectionState('error');
            setNotice({ message: msg.error || 'Authentication rejected', level: 'error' });
          }
        } else if (msg.type === 'pong') {
          const t1 = Date.now();
          clockSyncRef.current.recordPong(msg.t0, msg.serverNow, t1);
          setRtt(clockSyncRef.current.getLatestRtt());
          setOffset(clockSyncRef.current.getEstimatedOffset());
        } else if (msg.type === 'sync_state') {
          setSessionState(msg.sessionState);
          if (msg.partners) {
            setPartners(msg.partners);
          }
          if (msg.listenerNames) {
            setListenerNames(msg.listenerNames);
            try {
              localStorage.setItem('synctwo_listener_names', JSON.stringify(msg.listenerNames));
            } catch {}
          }
          if (msg.lastActive) {
            setLastActive((prev) => {
              const now = Date.now();
              const updated = {
                SAKSHAM: msg.partners?.SAKSHAM ? now : (msg.lastActive.SAKSHAM ?? prev.SAKSHAM),
                HER: msg.partners?.HER ? now : (msg.lastActive.HER ?? prev.HER),
              };
              try {
                localStorage.setItem('synctwo_last_active_timestamps', JSON.stringify(updated));
              } catch {}
              return updated;
            });
          }
          if (msg.batteries) {
            setBatteries(msg.batteries);
          }
          if (msg.users) {
            setSpotifyUsers(msg.users);
          }
          if (msg.notice) {
            setNotice(msg.notice);
          }
          if (Array.isArray(msg.drawingStrokes)) {
            setDrawingStrokes(msg.drawingStrokes);
          }
          if (Array.isArray(msg.sharedNotes)) {
            setSharedNotes(msg.sharedNotes);
          }
        } else if (msg.type === 'draw_active_stroke' && msg.stroke) {
          if (msg.stroke.isEnd) {
            setPartnerActiveStroke(null);
            if (msg.stroke.points && msg.stroke.points.length > 0) {
              setDrawingStrokes((prev) => {
                if (prev.some((s) => s.id === msg.stroke.id)) return prev;
                return [...prev, {
                  id: msg.stroke.id,
                  points: msg.stroke.points,
                  color: msg.stroke.color,
                  width: msg.stroke.width,
                  author: msg.stroke.author,
                  timestamp: Date.now(),
                }];
              });
            }
          } else {
            setPartnerActiveStroke(msg.stroke);
            if (msg.stroke.points && msg.stroke.points.length > 0) {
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
            const existingIdx = prev.findIndex((n) => n.id === msg.note.id);
            if (existingIdx !== -1) {
              const updated = [...prev];
              updated[existingIdx] = msg.note;
              return updated;
            }
            const next = [...prev, msg.note];
            return next.length > MAX_SESSION_NOTES ? next.slice(-MAX_SESSION_NOTES) : next;
          });
        } else if (msg.type === 'note_deleted' && typeof msg.id === 'string') {
          setSharedNotes((prev) => prev.filter((n) => n.id !== msg.id));
        } else if (msg.type === 'note_cleared') {
          setSharedNotes([]);
        } else if (msg.type === 'mutation_rejected') {
          setNotice({ message: msg.error || 'Playback mutation rejected by server', level: 'warning' });
        }
      } catch (err) {
        console.warn('Error parsing incoming WebSocket message:', err);
      }
    };

    ws.onclose = (event) => {
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }

      // If closed because of explicit auth rejection, do not loop reconnecting
      if (event.code === 4001 || event.code === 4002) {
        setConnectionState('error');
        return;
      }

      setConnectionState('reconnecting');
      // Exponential backoff reconnect: 1s, 2s, 4s, up to 10s
      const delay = Math.min(1000 * Math.pow(1.5, reconnectAttemptsRef.current), 10000);
      reconnectAttemptsRef.current++;

      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = setTimeout(() => {
        connect();
      }, delay);
    };

    ws.onerror = (err) => {
      console.warn('WebSocket connection error:', err);
    };
  }, [identity, pairingSecret]);

  useEffect(() => {
    connect();

    // Auto-reconnect on window focus / visibility change / online event
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          connect();
        } else {
          try {
            wsRef.current.send(JSON.stringify({ type: 'ping', t0: Date.now() }));
          } catch {}
        }
      }
    };

    const handleOnline = () => {
      connect();
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
    };
  }, [connect]);

  const sendChoice = useCallback((choice: UserIdentity) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'set_choice',
        choice,
      }));
    }
  }, []);

  const sendPlaybackMutation = useCallback((mutation: PlaybackMutation) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'mutate_playback',
        mutation,
      }));
    }
  }, []);

  const sendBatteryUpdate = useCallback((bat: Partial<DeviceBatteryInfo>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'update_battery',
        battery: bat,
      }));
    }
  }, []);

  const sendDrawingStroke = useCallback((stroke: DrawingStroke) => {
    // Optimistic local update
    setDrawingStrokes((prev) => {
      if (prev.some((s) => s.id === stroke.id)) return prev;
      return [...prev, stroke];
    });
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'draw_stroke',
        stroke,
      }));
    }
  }, []);

  const sendActiveStroke = useCallback((stroke: ActiveStrokeUpdate) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'draw_active_stroke',
        stroke,
      }));
    }
  }, []);

  const sendDrawingCursor = useCallback((cursor: { x: number; y: number; isDrawing: boolean; color?: string }) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'draw_cursor',
        cursor,
      }));
    }
  }, []);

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
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'draw_undo',
      }));
    }
  }, [identity]);

  const sendDrawingClear = useCallback(() => {
    setDrawingStrokes([]);
    setPartnerCursor(null);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'draw_clear',
      }));
    }
  }, []);

  const sendHeart = useCallback((count?: number) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'send_heart',
        count: count || 1,
      }));
    }
  }, []);

  const sendHeartbeatStart = useCallback((bpm: number = 72) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'heartbeat_start',
        bpm,
      }));
    }
  }, []);

  const sendHeartbeatStop = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'heartbeat_stop',
      }));
    }
  }, []);

  const sendUpdateListenerNames = useCallback((names: Partial<{ SAKSHAM: string; HER: string }>) => {
    setListenerNames((prev) => {
      const updated = {
        SAKSHAM: names.SAKSHAM?.trim() || prev.SAKSHAM,
        HER: names.HER?.trim() || prev.HER,
      };
      try {
        localStorage.setItem('synctwo_listener_names', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'update_listener_names',
        names,
      }));
    }
  }, []);

  const sendResetListenerNames = useCallback(() => {
    const defaults = { SAKSHAM: 'Him', HER: 'Her' };
    setListenerNames(defaults);
    try {
      localStorage.setItem('synctwo_listener_names', JSON.stringify(defaults));
    } catch {}

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'reset_listener_names',
      }));
    }
  }, []);

  const sendSharedNote = useCallback((rawText: string, dedicateToCurrentTrack: boolean) => {
    const validation = validateSharedNote(rawText);
    if (!validation.valid) {
      setNotice({ message: validation.error || 'Invalid note', level: 'warning' });
      return;
    }

    const noteId = `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Optimistic local append with identical ID so server broadcast reconciles cleanly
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

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'note_create',
        id: noteId,
        text: validation.sanitized,
        dedicateToCurrentTrack,
      }));
    }
  }, [identity, sessionState.track]);

  const deleteSharedNote = useCallback((id: string) => {
    setSharedNotes((prev) => prev.filter((n) => n.id !== id));
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'note_delete',
        id,
      }));
    }
  }, []);

  const clearSharedNotes = useCallback(() => {
    setSharedNotes([]);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'note_clear',
      }));
    }
  }, []);

  // Monitor local device battery if Battery Status API is supported (e.g. Android Chrome)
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

    if ('getBattery' in navigator && typeof (navigator as any).getBattery === 'function') {
      (navigator as any)
        .getBattery()
        .then((b: any) => {
          batteryManager = b;
          reportBattery(b);
          b.addEventListener('levelchange', () => reportBattery(b));
          b.addEventListener('chargingchange', () => reportBattery(b));
        })
        .catch(() => {});
    } else {
      // Fallback: check if manual battery info exists in localStorage
      const saved = localStorage.getItem('synctwo_battery_manual');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          sendBatteryUpdate(parsed);
        } catch {}
      }
    }

    return () => {
      if (batteryManager) {
        batteryManager.removeEventListener?.('levelchange', () => {});
        batteryManager.removeEventListener?.('chargingchange', () => {});
      }
    };
  }, [connectionState, sendBatteryUpdate]);

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  return {
    connectionState,
    sessionState,
    partners,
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
    sendChoice,
    sendPlaybackMutation,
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
