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
          if (msg.batteries) {
            setBatteries(msg.batteries);
          }
          if (msg.users) {
            setSpotifyUsers(msg.users);
          }
          if (msg.notice) {
            setNotice(msg.notice);
          }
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
    batteries,
    spotifyUsers,
    notice,
    clearNotice,
    rtt,
    offset,
    clockSync: clockSyncRef.current,
    sendChoice,
    sendPlaybackMutation,
    sendBatteryUpdate,
    reconnect: connect,
  };
}
