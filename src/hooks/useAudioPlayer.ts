/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { SessionState, TrackMetadata, PlaybackMutation } from '../lib/session-state.js';
import {
  ClockSync,
  calculateTargetPosition,
  evaluateDriftAction,
  DriftEvaluation,
} from '../lib/sync-clock.js';
import { getOrCreateAudioContext } from '../lib/haptic-heartbeat.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import { resolveVoiceNoteAudioUrl } from '../lib/firestore-rooms.js';

export interface BackgroundPlaybackDiagnostics {
  isIos: boolean;
  isStandalonePwa: boolean;
  isAudioUnlocked: boolean;
  mediaSessionSupported: boolean;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  keepScreenOn: boolean;
  visualEffectsFull: boolean;
  wasInterrupted: boolean;
  sourceMode: 'spotify' | 'web_audio';
  lockScreenReliability: 'Plays even when locked' | 'Best effort when locked';
}

interface UseAudioPlayerProps {
  sessionState: SessionState;
  clockSync: ClockSync;
  delayTrimMs: number;
  isController: boolean;
  nextTrackPreview?: TrackMetadata | null;
  playlist?: TrackMetadata[];
  keepScreenOn?: boolean;
  visualEffectsFull?: boolean;
  onControllerMutation?: (mutation: PlaybackMutation) => void;
  onTrackPlaybackFailed?: (trackId: string, trackKey?: string, reason?: string) => void;
}

function detectIsIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function detectStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    Boolean((navigator as any).standalone)
  );
}

/**
 * Lock-screen-hardened audio engine:
 * - Single persistent DOM `<audio playsInline preload="auto">` element reused across tracks.
 * - Zero Web Audio graph attached by default on iOS (preserves iOS lock-screen audio).
 * - Full Media Session API metadata + action handlers + position state.
 * - Immediate full resync on visibilitychange / pageshow / focus / online.
 * - Prefetches server pre-resolved nextTrack bytes at ~85% and advances without gesture on `ended`.
 * - Interruption detection: OS pause does NOT broadcast host pause; surfaces "Tap to resume".
 * - Automatic error/403/404 recovery asking server to re-resolve once or skip.
 * - Optional Screen Wake Lock when enabled by user.
 */
export function useAudioPlayer({
  sessionState,
  clockSync,
  delayTrimMs,
  nextTrackPreview,
  playlist,
  keepScreenOn = false,
  visualEffectsFull = false,
  onControllerMutation,
  onTrackPlaybackFailed,
}: UseAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const prefetchLinkRef = useRef<string | null>(null);
  const intentionalPauseRef = useRef<boolean>(false);
  const failedRevRef = useRef<number>(-1);
  const wakeLockRef = useRef<any>(null);

  const [currentPositionMs, setCurrentPositionMs] = useState<number>(0);
  const [wasInterrupted, setWasInterrupted] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [driftInfo, setDriftInfo] = useState<DriftEvaluation>({
    driftMs: 0,
    action: 'none',
    suggestedPlaybackRate: 1.0,
  });
  const [isAudioUnlocked, setIsAudioUnlocked] = useState<boolean>(false);
  const [volume, setVolumeState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('synctwo_volume');
      return saved ? parseFloat(saved) : 0.8;
    } catch {
      return 0.8;
    }
  });

  const sessionStateRef = useRef(sessionState);
  sessionStateRef.current = sessionState;
  const clockSyncRef = useRef(clockSync);
  clockSyncRef.current = clockSync;
  const delayTrimRef = useRef(delayTrimMs);
  delayTrimRef.current = delayTrimMs;
  const nextTrackPreviewRef = useRef(nextTrackPreview);
  nextTrackPreviewRef.current = nextTrackPreview;
  const playlistRef = useRef(playlist && playlist.length > 0 ? playlist : ROMANTIC_55_PLAYLIST);
  playlistRef.current = playlist && playlist.length > 0 ? playlist : ROMANTIC_55_PLAYLIST;
  const onControllerMutationRef = useRef(onControllerMutation);
  onControllerMutationRef.current = onControllerMutation;
  const onTrackFailedRef = useRef(onTrackPlaybackFailed);
  onTrackFailedRef.current = onTrackPlaybackFailed;

  const setVolume = useCallback((newVolume: number) => {
    const clamped = Math.max(0, Math.min(1, newVolume));
    setVolumeState(clamped);
    try {
      localStorage.setItem('synctwo_volume', clamped.toString());
    } catch {}
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const syncAudioImmediately = useCallback(() => {
    const audio = audioRef.current;
    const state = sessionStateRef.current;
    if (!audio || state.track.sourceType === 'spotify') return;

    const estimatedServerNow = clockSyncRef.current.getEstimatedServerNow();
    const targetPosMs = calculateTargetPosition(
      state.positionMs,
      state.playing,
      state.serverTime,
      estimatedServerNow,
      delayTrimRef.current,
      state.track.durationMs
    );
    const targetSec = Math.max(0, targetPosMs / 1000);

    if (state.playing) {
      if (Math.abs(audio.currentTime - targetSec) > 0.35 && Number.isFinite(targetSec)) {
        try {
          audio.currentTime = targetSec;
        } catch {}
      }
      audio.playbackRate = 1.0;
      if (audio.paused) {
        audio
          .play()
          .then(() => {
            setIsAudioUnlocked(true);
            setWasInterrupted(false);
          })
          .catch(() => {
            setWasInterrupted(true);
          });
      }
    } else {
      intentionalPauseRef.current = true;
      if (!audio.paused) audio.pause();
      if (Math.abs(audio.currentTime - targetSec) > 0.08 && Number.isFinite(targetSec)) {
        try {
          audio.currentTime = targetSec;
        } catch {}
      }
    }
  }, []);

  // Initialize a SINGLE persistent DOM <audio> element once and keep it mounted
  useEffect(() => {
    const audio = document.createElement('audio');
    audio.id = 'synctwo-persistent-audio';
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    audio.setAttribute('webkit-playsinline', '');
    audio.style.display = 'none';
    audio.volume = volume;
    document.body.appendChild(audio);
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      setCurrentPositionMs(Math.round(audio.currentTime * 1000));
    };

    const handlePlaying = () => {
      setIsAudioUnlocked(true);
      setWasInterrupted(false);
    };

    const handlePause = () => {
      if (intentionalPauseRef.current) {
        intentionalPauseRef.current = false;
        return;
      }
      // Uncommanded pause (iOS/Android audio interruption, headphone unplug, phone call)
      // Do NOT broadcast host pause — only show "Tap to resume" locally.
      if (sessionStateRef.current.playing && !audio.ended) {
        setWasInterrupted(true);
      }
    };

    const handleEnded = () => {
      const state = sessionStateRef.current;
      const preResolved = nextTrackPreviewRef.current;
      const list = playlistRef.current;
      const currentIdx = list.findIndex((t) => t.id === state.track.id || t.trackKey === state.track.trackKey);
      const fallbackNext =
        currentIdx !== -1 ? list[(currentIdx + 1) % list.length] : list[0];
      const nextTrack = preResolved || fallbackNext;

      // Immediately load and start pre-resolved track on the SAME <audio> element
      // to keep iOS/Android background playback alive without needing a new gesture.
      if (nextTrack && nextTrack.sourceType !== 'spotify' && nextTrack.audioUrl) {
        audio.src = nextTrack.audioUrl;
        audio.currentTime = 0;
        audio.play().catch(() => {});
      }

      if (nextTrack && onControllerMutationRef.current) {
        onControllerMutationRef.current({
          type: 'change_track',
          trackKey: nextTrack.trackKey || nextTrack.id,
          track: nextTrack,
          positionMs: 0,
        });
      }
    };

    const handleError = () => {
      const state = sessionStateRef.current;
      if (state.track.sourceType === 'spotify') return;
      if (failedRevRef.current === state.rev) return;
      failedRevRef.current = state.rev;
      onTrackFailedRef.current?.(
        state.track.id,
        state.track.trackKey,
        audio.error?.message || `MediaError(${audio.error?.code || 'unknown'})`
      );
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      intentionalPauseRef.current = true;
      audio.pause();
      audio.remove();
      audioRef.current = null;
    };
  }, []);

  // Prefetch next track bytes quietly when server pre-resolves at ~85%
  useEffect(() => {
    const url = nextTrackPreview?.audioUrl;
    if (!url || nextTrackPreview.sourceType === 'spotify') return;
    if (prefetchLinkRef.current === url) return;
    prefetchLinkRef.current = url;

    // Gentle range warm-up (first 256 KB for same-origin voice notes; preload hint for external streams)
    if (url.startsWith('/api/media/')) {
      fetch(url, {
        credentials: 'include',
        headers: { Range: 'bytes=0-262143' },
      }).catch(() => {});
    }
  }, [nextTrackPreview]);

  // Immediate resync on visibilitychange / pageshow / focus / online (crucial after screen unlock)
  useEffect(() => {
    const onWake = () => {
      if (document.visibilityState === 'hidden') return;
      syncAudioImmediately();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('pageshow', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('pageshow', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [syncAudioImmediately]);

  // Optional Screen Wake Lock ("Keep screen on while playing", default OFF)
  useEffect(() => {
    let cancelled = false;

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {}
        wakeLockRef.current = null;
        if (!cancelled) setWakeLockActive(false);
      }
    };

    const requestWakeLock = async () => {
      if (!keepScreenOn || !sessionState.playing || document.visibilityState !== 'visible') {
        await releaseWakeLock();
        return;
      }
      if ('wakeLock' in navigator && typeof (navigator as any).wakeLock?.request === 'function') {
        try {
          wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
          if (!cancelled) setWakeLockActive(true);
          wakeLockRef.current.addEventListener?.('release', () => {
            if (!cancelled) setWakeLockActive(false);
          });
        } catch {
          if (!cancelled) setWakeLockActive(false);
        }
      }
    };

    void requestWakeLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void releaseWakeLock();
    };
  }, [keepScreenOn, sessionState.playing]);

  // Mobile audio unlocking & interruption resume helper
  const unlockAudio = useCallback(async () => {
    // Only prime AudioContext for haptics when NOT restricted by iOS lock-screen policy
    if (!detectIsIos() || visualEffectsFull) {
      getOrCreateAudioContext();
    }
    const audio = audioRef.current;
    if (!audio) return;
    try {
      await audio.play();
      if (!sessionStateRef.current.playing) {
        intentionalPauseRef.current = true;
        audio.pause();
      }
      setIsAudioUnlocked(true);
      setWasInterrupted(false);
    } catch {
      // Awaits next user gesture
    }
  }, [visualEffectsFull]);

  // Track source switching effect (supports permanent firestore-voice:// voice notes)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (sessionState.track.sourceType === 'spotify') {
      intentionalPauseRef.current = true;
      audio.pause();
      setWasInterrupted(false);
      return;
    }

    let cancelled = false;
    const rawTargetUrl = sessionState.track.audioUrl || '/api/test-tone.wav';
    const currentResolvedSrc = audio.getAttribute('data-synctwo-src') || '';

    const applySource = (playableUrl: string, logicalKey: string) => {
      if (cancelled) return;
      if (audio.getAttribute('data-synctwo-src') !== logicalKey) {
        audio.setAttribute('data-synctwo-src', logicalKey);
        if (playableUrl.startsWith('/')) {
          audio.crossOrigin = 'use-credentials';
        } else {
          audio.removeAttribute('crossorigin');
        }
        audio.src = playableUrl;
        audio.load();
      }
      syncAudioImmediately();
    };

    if (rawTargetUrl.startsWith('firestore-voice://')) {
      const rest = rawTargetUrl.slice('firestore-voice://'.length);
      const slashIdx = rest.indexOf('/');
      if (slashIdx > 0) {
        const vnRoomId = rest.slice(0, slashIdx);
        const vnId = rest.slice(slashIdx + 1);
        if (currentResolvedSrc === rawTargetUrl) {
          syncAudioImmediately();
        } else {
          resolveVoiceNoteAudioUrl(vnRoomId, vnId)
            .then((blobUrl) => {
              if (blobUrl) {
                applySource(blobUrl, rawTargetUrl);
              }
            })
            .catch((err) => console.warn('Could not load cloud voice note audio:', err));
        }
      }
      return () => {
        cancelled = true;
      };
    }

    applySource(rawTargetUrl, rawTargetUrl);
    return () => {
      cancelled = true;
    };
  }, [
    sessionState.track.id,
    sessionState.track.audioUrl,
    sessionState.track.sourceType,
    sessionState.playing,
    sessionState.rev,
    syncAudioImmediately,
  ]);

  // Drift correction loop (runs gently at 350ms while visible; skips unnecessary work when hidden)
  useEffect(() => {
    if (sessionState.track.sourceType === 'spotify') {
      if (audioRef.current && !audioRef.current.paused) {
        intentionalPauseRef.current = true;
        audioRef.current.pause();
      }
      return;
    }

    const interval = setInterval(() => {
      const audio = audioRef.current;
      if (!audio) return;

      const estimatedServerNow = clockSync.getEstimatedServerNow();
      const targetPosMs = calculateTargetPosition(
        sessionState.positionMs,
        sessionState.playing,
        sessionState.serverTime,
        estimatedServerNow,
        delayTrimMs,
        sessionState.track.durationMs
      );

      const localPosMs = Math.round(audio.currentTime * 1000);
      if (document.visibilityState !== 'hidden') {
        setCurrentPositionMs(localPosMs);
      }

      if (sessionState.playing) {
        const evalResult = evaluateDriftAction(localPosMs, targetPosMs);
        if (document.visibilityState !== 'hidden') {
          setDriftInfo(evalResult);
        }

        if (evalResult.action === 'hard-seek' && Number.isFinite(targetPosMs)) {
          try {
            audio.currentTime = targetPosMs / 1000;
          } catch {}
          audio.playbackRate = 1.0;
        } else if (evalResult.action === 'nudge') {
          audio.playbackRate = evalResult.suggestedPlaybackRate;
        } else {
          audio.playbackRate = 1.0;
        }

        if (audio.paused && isAudioUnlocked && !wasInterrupted) {
          audio.play().catch(() => setWasInterrupted(true));
        }
      } else {
        if (document.visibilityState !== 'hidden') {
          setDriftInfo({ driftMs: 0, action: 'none', suggestedPlaybackRate: 1.0 });
        }
        audio.playbackRate = 1.0;
        if (!audio.paused) {
          intentionalPauseRef.current = true;
          audio.pause();
        }
        const targetSec = Math.max(0, targetPosMs / 1000);
        if (Math.abs(audio.currentTime - targetSec) > 0.08 && Number.isFinite(targetSec)) {
          try {
            audio.currentTime = targetSec;
          } catch {}
        }
      }
    }, 350);

    return () => clearInterval(interval);
  }, [sessionState, clockSync, delayTrimMs, isAudioUnlocked, wasInterrupted]);

  // Full Media Session API for iOS/Android lock screen controls & artwork
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    const art = sessionState.track.albumArtUrl;
    const artwork = art
      ? [
          { src: art, sizes: '96x96', type: 'image/jpeg' },
          { src: art, sizes: '256x256', type: 'image/jpeg' },
          { src: art, sizes: '512x512', type: 'image/jpeg' },
        ]
      : [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ];

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: sessionState.track.title,
        artist: sessionState.track.artist,
        album: sessionState.track.isVoiceNote ? 'SyncTwo · Voice Note' : 'SyncTwo',
        artwork,
      });
      navigator.mediaSession.playbackState = sessionState.playing ? 'playing' : 'paused';
    } catch {}

    if ('setPositionState' in navigator.mediaSession && sessionState.track.durationMs > 0) {
      try {
        const durSec = sessionState.track.durationMs / 1000;
        const posSec = Math.min(durSec, Math.max(0, currentPositionMs / 1000));
        navigator.mediaSession.setPositionState({
          duration: durSec,
          playbackRate: 1.0,
          position: posSec,
        });
      } catch {}
    }

    const safeSetHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {}
    };

    if (onControllerMutation) {
      safeSetHandler('play', () => {
        setWasInterrupted(false);
        onControllerMutation({ type: 'play' });
      });
      safeSetHandler('pause', () => {
        intentionalPauseRef.current = true;
        onControllerMutation({ type: 'pause' });
      });
      safeSetHandler('seekto', (details) => {
        if (details.seekTime !== undefined) {
          onControllerMutation({ type: 'seek', positionMs: Math.round(details.seekTime * 1000) });
        }
      });
      safeSetHandler('seekbackward', (details) => {
        const offsetSec = details.seekOffset || 10;
        const newPos = Math.max(0, currentPositionMs - offsetSec * 1000);
        onControllerMutation({ type: 'seek', positionMs: newPos });
      });
      safeSetHandler('seekforward', (details) => {
        const offsetSec = details.seekOffset || 10;
        const newPos = Math.min(sessionState.track.durationMs, currentPositionMs + offsetSec * 1000);
        onControllerMutation({ type: 'seek', positionMs: newPos });
      });
      safeSetHandler('previoustrack', () => {
        const list = playlistRef.current;
        const idx = list.findIndex((t) => t.id === sessionState.track.id || t.trackKey === sessionState.track.trackKey);
        const prev = idx <= 0 ? list[list.length - 1] : list[idx - 1];
        onControllerMutation({
          type: 'change_track',
          trackKey: prev.trackKey || prev.id,
          track: prev,
          positionMs: 0,
        });
      });
      safeSetHandler('nexttrack', () => {
        const list = playlistRef.current;
        const idx = list.findIndex((t) => t.id === sessionState.track.id || t.trackKey === sessionState.track.trackKey);
        const next = nextTrackPreviewRef.current || (idx === -1 ? list[0] : list[(idx + 1) % list.length]);
        onControllerMutation({
          type: 'change_track',
          trackKey: next.trackKey || next.id,
          track: next,
          positionMs: 0,
        });
      });
    }
  }, [sessionState.track, sessionState.playing, currentPositionMs, onControllerMutation]);

  const isIos = detectIsIos();
  const diagnostics: BackgroundPlaybackDiagnostics = {
    isIos,
    isStandalonePwa: detectStandalonePwa(),
    isAudioUnlocked,
    mediaSessionSupported: typeof navigator !== 'undefined' && 'mediaSession' in navigator,
    wakeLockSupported: typeof navigator !== 'undefined' && 'wakeLock' in navigator,
    wakeLockActive,
    keepScreenOn,
    visualEffectsFull,
    wasInterrupted,
    sourceMode: sessionState.track.sourceType === 'spotify' ? 'spotify' : 'web_audio',
    lockScreenReliability:
      sessionState.track.sourceType === 'spotify'
        ? 'Plays even when locked'
        : 'Best effort when locked',
  };

  return {
    currentPositionMs,
    driftInfo,
    volume,
    setVolume,
    unlockAudio,
    isAudioUnlocked,
    wasInterrupted,
    resumeInterrupted: unlockAudio,
    diagnostics,
  };
}
