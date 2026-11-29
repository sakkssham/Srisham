/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { SessionState } from '../lib/session-state.js';
import {
  ClockSync,
  calculateTargetPosition,
  evaluateDriftAction,
  DriftEvaluation,
} from '../lib/sync-clock.js';
import { getOrCreateAudioContext } from '../lib/haptic-heartbeat.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';

interface UseAudioPlayerProps {
  sessionState: SessionState;
  clockSync: ClockSync;
  delayTrimMs: number;
  isController: boolean;
  onControllerMutation?: (mutation: any) => void;
}

export function useAudioPlayer({
  sessionState,
  clockSync,
  delayTrimMs,
  isController,
  onControllerMutation,
}: UseAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentPositionMs, setCurrentPositionMs] = useState<number>(0);
  const [driftInfo, setDriftInfo] = useState<DriftEvaluation>({
    driftMs: 0,
    action: 'none',
    suggestedPlaybackRate: 1.0,
  });
  const [isAudioUnlocked, setIsAudioUnlocked] = useState<boolean>(false);
  const [volume, setVolumeState] = useState<number>(() => {
    const saved = localStorage.getItem('synctwo_volume');
    return saved ? parseFloat(saved) : 0.8;
  });

  // Local volume update - strictly local, never synced!
  const setVolume = useCallback((newVolume: number) => {
    const clamped = Math.max(0, Math.min(1, newVolume));
    setVolumeState(clamped);
    localStorage.setItem('synctwo_volume', clamped.toString());
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const currentTrackIdRef = useRef(sessionState.track.id);
  currentTrackIdRef.current = sessionState.track.id;
  const onControllerMutationRef = useRef(onControllerMutation);
  onControllerMutationRef.current = onControllerMutation;

  // Initialize persistent Audio element once
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = volume;
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      setCurrentPositionMs(Math.round(audio.currentTime * 1000));
    };

    const handleEnded = () => {
      const mutator = onControllerMutationRef.current;
      if (mutator) {
        const currentId = currentTrackIdRef.current;
        const currentIdx = ROMANTIC_55_PLAYLIST.findIndex((t) => t.id === currentId);
        const nextTrack =
          currentIdx !== -1
            ? ROMANTIC_55_PLAYLIST[(currentIdx + 1) % ROMANTIC_55_PLAYLIST.length]
            : ROMANTIC_55_PLAYLIST[0];
        mutator({
          type: 'change_track',
          track: nextTrack,
          positionMs: 0,
        });
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.pause();
      audioRef.current = null;
    };
  }, []);

  // Mobile audio unlocking helper for iOS Safari / Android Chrome
  const unlockAudio = useCallback(async () => {
    // Prime Web Audio context synchronously within the user gesture
    getOrCreateAudioContext();
    if (!audioRef.current) return;
    try {
      await audioRef.current.play();
      if (!sessionState.playing) {
        audioRef.current.pause();
      }
      setIsAudioUnlocked(true);
    } catch (e) {
      console.warn('Audio unlock awaited user interaction:', e);
    }
  }, [sessionState.playing]);

  // Track source switching effect
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (sessionState.track.sourceType === 'spotify') {
      audio.pause();
      return;
    }

    const targetUrl = sessionState.track.audioUrl || '/tracks/track-01.mp3';
    // Only change src if different to prevent reloading
    if (!audio.src.endsWith(targetUrl) && audio.src !== targetUrl) {
      audio.src = targetUrl;
      audio.load();
    }

    if (sessionState.playing) {
      const estimatedServerNow = clockSync.getEstimatedServerNow();
      const elapsed = Math.max(0, estimatedServerNow - sessionState.serverTime);
      const targetSec = Math.max(0, (sessionState.positionMs + elapsed) / 1000);
      if (Math.abs(audio.currentTime - targetSec) > 0.2) {
        audio.currentTime = targetSec;
      }
      audio.play().catch(() => {});
    } else {
      if (!audio.paused) {
        audio.pause();
      }
    }
  }, [sessionState.track.id, sessionState.track.audioUrl, sessionState.track.sourceType, sessionState.playing]);

  // Sync Loop: runs every 250ms when track is test tone or stream
  useEffect(() => {
    if (sessionState.track.sourceType === 'spotify') {
      if (audioRef.current && !audioRef.current.paused) {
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
      setCurrentPositionMs(localPosMs);

      if (sessionState.playing) {
        // Evaluate drift
        const evalResult = evaluateDriftAction(localPosMs, targetPosMs);
        setDriftInfo(evalResult);

        // Apply action
        if (evalResult.action === 'hard-seek') {
          audio.currentTime = targetPosMs / 1000;
          audio.playbackRate = 1.0;
        } else if (evalResult.action === 'nudge') {
          audio.playbackRate = evalResult.suggestedPlaybackRate;
        } else {
          audio.playbackRate = 1.0;
        }

        if (audio.paused && isAudioUnlocked) {
          audio.play().catch(() => {});
        }
      } else {
        // Paused state
        setDriftInfo({ driftMs: 0, action: 'none', suggestedPlaybackRate: 1.0 });
        audio.playbackRate = 1.0;
        if (!audio.paused) {
          audio.pause();
        }
        const targetSec = Math.max(0, targetPosMs / 1000);
        if (Math.abs(audio.currentTime - targetSec) > 0.05) {
          audio.currentTime = targetSec;
        }
      }
    }, 250);

    return () => clearInterval(interval);
  }, [sessionState, clockSync, delayTrimMs, isAudioUnlocked]);

  // Media Session API for lock screen metadata
  useEffect(() => {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: sessionState.track.title,
        artist: sessionState.track.artist,
        album: 'SyncTwo • Private Music Sync',
        artwork: [
          { src: sessionState.track.albumArtUrl || '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: sessionState.track.albumArtUrl || '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });

      navigator.mediaSession.playbackState = sessionState.playing ? 'playing' : 'paused';

      // Update native lock screen timeline position
      if ('setPositionState' in navigator.mediaSession && sessionState.track.durationMs > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: sessionState.track.durationMs / 1000,
            playbackRate: 1.0,
            position: Math.min(
              sessionState.track.durationMs / 1000,
              Math.max(0, currentPositionMs / 1000)
            ),
          });
        } catch {}
      }

      if (onControllerMutation) {
        navigator.mediaSession.setActionHandler('play', () => {
          onControllerMutation({ type: 'play' });
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          onControllerMutation({ type: 'pause' });
        });
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (details.seekTime !== undefined) {
            onControllerMutation({ type: 'seek', positionMs: Math.round(details.seekTime * 1000) });
          }
        });
        navigator.mediaSession.setActionHandler('seekbackward', () => {
          const newPos = Math.max(0, currentPositionMs - 10000);
          onControllerMutation({ type: 'seek', positionMs: newPos });
        });
        navigator.mediaSession.setActionHandler('seekforward', () => {
          const newPos = Math.min(sessionState.track.durationMs, currentPositionMs + 10000);
          onControllerMutation({ type: 'seek', positionMs: newPos });
        });
        navigator.mediaSession.setActionHandler('previoustrack', () => {
          const currentIdx = ROMANTIC_55_PLAYLIST.findIndex((t) => t.id === sessionState.track.id);
          const prevIdx = currentIdx <= 0 ? ROMANTIC_55_PLAYLIST.length - 1 : currentIdx - 1;
          onControllerMutation({
            type: 'change_track',
            track: ROMANTIC_55_PLAYLIST[prevIdx],
            positionMs: 0,
          });
        });
        navigator.mediaSession.setActionHandler('nexttrack', () => {
          const currentIdx = ROMANTIC_55_PLAYLIST.findIndex((t) => t.id === sessionState.track.id);
          const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % ROMANTIC_55_PLAYLIST.length;
          onControllerMutation({
            type: 'change_track',
            track: ROMANTIC_55_PLAYLIST[nextIdx],
            positionMs: 0,
          });
        });
      }
    }
  }, [sessionState.track, sessionState.playing, currentPositionMs, onControllerMutation]);

  return {
    currentPositionMs,
    driftInfo,
    volume,
    setVolume,
    unlockAudio,
    isAudioUnlocked,
  };
}
