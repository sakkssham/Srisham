/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  UserIdentity,
  SessionState,
  PlaybackMutation,
  TrackMetadata,
} from '../lib/session-state.js';
import { DriftEvaluation } from '../lib/sync-clock.js';
import { ConnectionState, PartnerStatus, SyncNotice } from '../hooks/useSyncConnection.js';
import { Play, Pause, RotateCcw, RotateCw, Heart, AlertCircle } from 'lucide-react';

import { DeviceBatteryInfo } from '../lib/battery.js';
import { AppTheme, VisualizerStyle, AudioEqPreset, CustomizationModal } from './CustomizationModal.js';
import { DrawingBoard } from './DrawingBoard.js';
import { TrackProgressBar } from './player/TrackProgressBar.js';
import { AlbumArtworkStage } from './player/AlbumArtworkStage.js';
import { AmbientArtBackdrop } from './player/AmbientArtBackdrop.js';
import { PresenceHeader } from './player/PresenceHeader.js';
import { VolumePillControl } from './player/VolumePillControl.js';
import { OverflowMarqueeText } from './player/OverflowMarqueeText.js';
import { LaunchOverlay } from './player/LaunchOverlay.js';
import { TogetherStatusView } from './player/TogetherStatusView.js';
import { MiniPlayerBar } from './player/MiniPlayerBar.js';
import { ListenerNamesModal } from './ListenerNamesModal.js';
import { FloatingLiquidDock, DockActionId } from './FloatingLiquidDock.js';
import { SharedNotesDrawer } from './SharedNotesDrawer.js';
import { MusicBrowserModal } from './MusicBrowserModal.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';
import { DrawingStroke, LiveCursor, ActiveStrokeUpdate } from '../lib/drawing-types.js';
import type { SharedNote } from '../lib/shared-notes.js';
import { FloatingHearts } from './FloatingHearts.js';
import { LiquidGlassMood } from '../lib/mood-theme.js';
import { deriveTrackMood } from '../lib/track-mood.js';
import { MOOD_ATMOSPHERE_MODULATION } from '../lib/album-art-backdrop.js';
import { useAlbumArtBackdrop } from '../hooks/useAlbumArtBackdrop.js';
import { useLiquidGlassCapabilities } from '../hooks/useLiquidGlassCapabilities.js';
import {
  triggerHeartbeatHaptic,
  startHeartbeatHapticStream,
  stopHeartbeatHapticStream,
  getOrCreateAudioContext,
} from '../lib/haptic-heartbeat.js';
import { formatTimeAgoCompact } from '../lib/time-ago.js';

interface PlayerViewProps {
  myIdentity: UserIdentity;
  pairingSecret: string;
  connectionState: ConnectionState;
  sessionState: SessionState;
  partners: PartnerStatus;
  lastActive?: Record<UserIdentity, number | null>;
  batteries: Record<UserIdentity, DeviceBatteryInfo | null>;
  partnerBattery: DeviceBatteryInfo | null;
  myBattery: DeviceBatteryInfo | null;
  listenerNames?: {
    SAKSHAM: string;
    HER: string;
  };
  onUpdateListenerNames?: (names: { SAKSHAM: string; HER: string }) => void;
  onResetListenerNames?: () => void;
  currentPositionMs: number;
  driftInfo: DriftEvaluation;
  rtt: number;
  offset: number;
  delayTrimMs: number;
  volume: number;
  isAudioUnlocked: boolean;
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  glassMood?: LiquidGlassMood;
  onChangeMood: (mood: LiquidGlassMood) => void;
  ambientAtmosphere?: boolean;
  onToggleAmbientAtmosphere: (val: boolean) => void;
  visualizer: VisualizerStyle;
  onChangeVisualizer: (style: VisualizerStyle) => void;
  eq: AudioEqPreset;
  onChangeEq: (eq: AudioEqPreset) => void;
  showLyrics: boolean;
  onToggleLyrics: (val: boolean) => void;
  isController: boolean;
  isSettingsOpen: boolean;
  notice: SyncNotice | null;
  drawingStrokes: DrawingStroke[];
  partnerActiveStroke: ActiveStrokeUpdate | null;
  partnerCursor: LiveCursor | null;
  onClearNotice: () => void;
  onSelectChoice: (choice: UserIdentity) => void;
  onSelectTrack: (track: TrackMetadata) => void;
  onMutation: (mutation: PlaybackMutation) => void;
  onDelayTrimChange: (val: number) => void;
  onVolumeChange: (val: number) => void;
  onUnlockAudio: () => void;
  onUpdateMyBattery: (battery: Partial<DeviceBatteryInfo>) => void;
  onOpenSpotifyManager: () => void;
  onOpenSettings: () => void;
  onSendDrawingStroke: (stroke: DrawingStroke) => void;
  onSendActiveStroke: (stroke: ActiveStrokeUpdate) => void;
  onSendDrawingCursor: (cursor: { x: number; y: number; isDrawing: boolean; color?: string }) => void;
  onDrawingUndo: () => void;
  onDrawingClear: () => void;
  incomingHeart: { id: string; sender: UserIdentity; timestamp: number; count?: number } | null;
  onSendHeart: () => void;
  partnerHeartbeat: { active: boolean; sender: UserIdentity | null; bpm: number; timestamp: number };
  onSendHeartbeatStart: (bpm?: number) => void;
  onSendHeartbeatStop: () => void;
  sharedNotes: SharedNote[];
  onSendSharedNote: (text: string, dedicateToCurrentTrack: boolean) => void;
  onDeleteSharedNote: (id: string) => void;
  onClearSharedNotes: () => void;
}

type ActivePageId = DockActionId | 'together';

const VALID_PAGES: ReadonlySet<string> = new Set<ActivePageId>([
  'player',
  'library',
  'canvas',
  'notes',
  'mood',
  'names',
  'together',
]);

function readPageFromHash(): ActivePageId {
  if (typeof window === 'undefined') return 'player';
  const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  return VALID_PAGES.has(raw) ? (raw as ActivePageId) : 'player';
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  myIdentity,
  pairingSecret,
  sessionState,
  partners,
  lastActive,
  batteries,
  partnerBattery,
  myBattery,
  listenerNames = { SAKSHAM: 'Him', HER: 'Her' },
  onUpdateListenerNames,
  onResetListenerNames,
  currentPositionMs,
  rtt,
  offset,
  delayTrimMs,
  volume,
  isAudioUnlocked,
  theme,
  onChangeTheme,
  glassMood = 'auto',
  onChangeMood,
  ambientAtmosphere = true,
  onToggleAmbientAtmosphere,
  visualizer = 'cover',
  onChangeVisualizer,
  eq,
  onChangeEq,
  showLyrics,
  onToggleLyrics,
  isController,
  isSettingsOpen,
  notice,
  drawingStrokes,
  partnerActiveStroke,
  partnerCursor,
  onClearNotice,
  onSelectChoice,
  onSelectTrack,
  onMutation,
  onDelayTrimChange,
  onVolumeChange,
  onUnlockAudio,
  onUpdateMyBattery,
  onOpenSpotifyManager,
  onOpenSettings,
  onSendDrawingStroke,
  onSendActiveStroke,
  onSendDrawingCursor,
  onDrawingUndo,
  onDrawingClear,
  incomingHeart,
  onSendHeart,
  partnerHeartbeat,
  onSendHeartbeatStart,
  onSendHeartbeatStop,
  sharedNotes,
  onSendSharedNote,
  onDeleteSharedNote,
  onClearSharedNotes,
}) => {
  // Detect SVG refraction support & auto-protect 60fps on mid-range phones
  useLiquidGlassCapabilities();

  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerIsConnected = Boolean(partners[partnerIdentity]);

  const sakshamDisplayName = listenerNames?.SAKSHAM || 'Him';
  const herDisplayName = listenerNames?.HER || 'Her';
  const partnerDisplayName = partnerIdentity === 'HER' ? herDisplayName : sakshamDisplayName;
  const partnerPronoun = partnerIdentity === 'HER' ? 'She' : 'He';

  // Dedicated full-screen page state synced to URL hash (#/player, #/library, #/canvas, #/notes, #/mood, #/names, #/together)
  const [activePage, setActivePage] = useState<ActivePageId>(() => readPageFromHash());

  const navigateToPage = useCallback((page: ActivePageId) => {
    setIsFocusMode(false);
    setActivePage(page);
    if (typeof window !== 'undefined') {
      const targetHash = `#/${page}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${targetHash}`);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromHash = () => {
      setActivePage(readPageFromHash());
    };
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, []);

  const [seenNoteIds, setSeenNoteIds] = useState<Set<string>>(() => new Set());
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [isFavorite, setIsFavorite] = useState<boolean>(false);
  const [localHeartReaction, setLocalHeartReaction] = useState<{
    id: string;
    sender: UserIdentity;
    timestamp: number;
    count?: number;
  } | null>(null);
  const [isHoldingHeartbeat, setIsHoldingHeartbeat] = useState<boolean>(false);
  const [heartbeatBeatVisual, setHeartbeatBeatVisual] = useState<boolean>(false);
  const [isHeartBeating, setIsHeartBeating] = useState<boolean>(false);
  const [partnerHeartPulse, setPartnerHeartPulse] = useState<boolean>(false);

  // Warm personal partner toast ("He pressed play", auto-dismisses after 2.5s)
  const [partnerToast, setPartnerToast] = useState<string | null>(null);
  const partnerToastTimerRef = useRef<number | null>(null);
  const lastLocalMutationAtRef = useRef<number>(0);
  const prevSessionRef = useRef<{ playing: boolean; trackId: string; rev: number } | null>(null);

  // Touch-point liquid ripple on primary Play/Pause lens
  const [playRipple, setPlayRipple] = useState<{ id: number; x: number; y: number } | null>(null);

  const showToast = useCallback((message: string) => {
    setPartnerToast(message);
    if (partnerToastTimerRef.current) window.clearTimeout(partnerToastTimerRef.current);
    partnerToastTimerRef.current = window.setTimeout(() => {
      setPartnerToast(null);
    }, 2500);
  }, []);

  // Detect partner play/pause/track changes purely from synced sessionState (zero sync changes)
  useEffect(() => {
    const prev = prevSessionRef.current;
    prevSessionRef.current = {
      playing: sessionState.playing,
      trackId: sessionState.track.id,
      rev: sessionState.rev,
    };

    if (!prev || prev.rev === sessionState.rev) return;
    if (Date.now() - lastLocalMutationAtRef.current < 1300) return;

    if (sessionState.track.id !== prev.trackId) {
      showToast(`${partnerPronoun} put on ${sessionState.track.title}`);
    } else if (sessionState.playing !== prev.playing) {
      showToast(sessionState.playing ? `${partnerPronoun} pressed play` : `${partnerPronoun} paused`);
    }
  }, [sessionState.playing, sessionState.track.id, sessionState.track.title, sessionState.rev, partnerPronoun, showToast]);

  // Mark notes seen whenever on the dedicated Notes page
  const isNotesVisible = activePage === 'notes';

  useEffect(() => {
    if (!isNotesVisible || sharedNotes.length === 0) return;
    setSeenNoteIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const note of sharedNotes) {
        if (!next.has(note.id)) {
          next.add(note.id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [isNotesVisible, sharedNotes]);

  const unreadNotesCount = useMemo(() => {
    if (isNotesVisible) return 0;
    return sharedNotes.filter((n) => n.author !== myIdentity && !seenNoteIds.has(n.id)).length;
  }, [isNotesVisible, sharedNotes, myIdentity, seenNoteIds]);

  // Escape exits focus mode or returns from sub-pages to player
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isFocusMode) {
        setIsFocusMode(false);
      } else if (activePage !== 'player' && !isSettingsOpen) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea') {
          navigateToPage('player');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFocusMode, activePage, isSettingsOpen, navigateToPage]);

  const holdTimerRef = useRef<number | null>(null);
  const heartBeatTimeoutRef = useRef<number | null>(null);
  const lastHeartReactionTimeRef = useRef<number>(0);

  const [, setTicker] = useState<number>(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTicker((t) => t + 1), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const track = sessionState.track;
  const isPlaying = sessionState.playing;
  const durationMs = track.durationMs || 308000;

  // Dynamic album art color extraction & WCAG-safe CSS tokens (--accent, --accent-soft, --glow)
  const albumBackdrop = useAlbumArtBackdrop(track, ambientAtmosphere);
  const activeAtmosphereProfileLabel =
    MOOD_ATMOSPHERE_MODULATION[deriveTrackMood(track).id]?.label;

  // Find latest shared note dedicated to the current song (if enabled)
  const dedicatedNote = useMemo(() => {
    if (!showLyrics) return null;
    for (let i = sharedNotes.length - 1; i >= 0; i--) {
      const n = sharedNotes[i];
      if (n.dedicatedTrack?.id === track.id) return n;
    }
    return null;
  }, [sharedNotes, track.id, showLyrics]);

  const dedicatedAuthorName = dedicatedNote
    ? dedicatedNote.author === myIdentity
      ? 'You'
      : listenerNames[dedicatedNote.author] || (dedicatedNote.author === 'HER' ? 'Her' : 'Him')
    : undefined;

  // Partner live heartbeat receiver
  useEffect(() => {
    if (partnerHeartbeat.active) {
      const stopStream = startHeartbeatHapticStream({
        bpm: partnerHeartbeat.bpm || 72,
        strength: 'normal',
        pattern: 'physiological',
      });
      setHeartbeatBeatVisual(true);

      const visualBpmInterval = window.setInterval(() => {
        setHeartbeatBeatVisual(true);
        window.setTimeout(() => setHeartbeatBeatVisual(false), 240);
      }, Math.round(60000 / (partnerHeartbeat.bpm || 72)));

      return () => {
        window.clearInterval(visualBpmInterval);
        stopStream();
        setHeartbeatBeatVisual(false);
      };
    } else {
      stopHeartbeatHapticStream();
      setHeartbeatBeatVisual(false);
    }
  }, [partnerHeartbeat.active, partnerHeartbeat.bpm]);

  // Partner heart reaction: subtle haptic + pulse around partner's presence dot + quiet toast
  useEffect(() => {
    if (incomingHeart && incomingHeart.sender !== myIdentity) {
      triggerHeartbeatHaptic({ pattern: 'physiological', strength: 'normal' });
      setIsHeartBeating(true);
      setPartnerHeartPulse(true);
      showToast(`${partnerDisplayName} loved this`);

      if (heartBeatTimeoutRef.current) window.clearTimeout(heartBeatTimeoutRef.current);
      heartBeatTimeoutRef.current = window.setTimeout(() => setIsHeartBeating(false), 450);

      const pulseTimer = window.setTimeout(() => setPartnerHeartPulse(false), 1200);
      return () => window.clearTimeout(pulseTimer);
    }
  }, [incomingHeart, myIdentity, partnerDisplayName, showToast]);

  const handleHeartReaction = () => {
    const now = Date.now();
    if (now - lastHeartReactionTimeRef.current < 420) return;
    lastHeartReactionTimeRef.current = now;

    setIsFavorite(true);
    triggerHeartbeatHaptic({ pattern: 'physiological', strength: 'gentle' });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(14);
      } catch {}
    }

    setIsHeartBeating(true);
    if (heartBeatTimeoutRef.current) window.clearTimeout(heartBeatTimeoutRef.current);
    heartBeatTimeoutRef.current = window.setTimeout(() => setIsHeartBeating(false), 450);

    onSendHeart();
    setLocalHeartReaction({
      id: `local-heart-${now}`,
      sender: myIdentity,
      timestamp: now,
      count: 7,
    });
  };

  const handlePointerDownHeart = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}
    getOrCreateAudioContext();

    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      setIsHoldingHeartbeat(true);
      onSendHeartbeatStart(72);
      startHeartbeatHapticStream({ bpm: 72, strength: 'gentle', pattern: 'physiological' });
    }, 340);
  };

  const handlePointerUpOrCancelHeart = (e?: React.PointerEvent<HTMLButtonElement>) => {
    if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    if (isHoldingHeartbeat) {
      setIsHoldingHeartbeat(false);
      onSendHeartbeatStop();
      stopHeartbeatHapticStream();
    } else {
      handleHeartReaction();
    }
  };

  const handlePlayPause = (e?: React.MouseEvent<HTMLButtonElement>) => {
    lastLocalMutationAtRef.current = Date.now();

    if (e && activePage === 'player') {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
      const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
      setPlayRipple({ id: Date.now(), x, y });
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {}
    }

    if (!isAudioUnlocked) {
      onUnlockAudio();
    }
    if (isPlaying) {
      onMutation({ type: 'pause', positionMs: currentPositionMs });
    } else {
      onMutation({ type: 'play', positionMs: currentPositionMs });
    }
  };

  const handleSeekRelative = (deltaSeconds: number) => {
    lastLocalMutationAtRef.current = Date.now();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(8);
      } catch {}
    }
    const newPos = Math.max(0, Math.min(durationMs, currentPositionMs + deltaSeconds * 1000));
    onMutation({ type: 'seek', positionMs: newPos });
  };

  const handleSeekTo = useCallback(
    (targetMs: number) => {
      lastLocalMutationAtRef.current = Date.now();
      const clamped = Math.max(0, Math.min(durationMs, Math.round(targetMs)));
      onMutation({ type: 'seek', positionMs: clamped });
    },
    [durationMs, onMutation]
  );

  const handleSelectTrackWrapped = useCallback(
    (nextTrack: TrackMetadata) => {
      lastLocalMutationAtRef.current = Date.now();
      onSelectTrack(nextTrack);
    },
    [onSelectTrack]
  );

  const handlePressPresence = () => {
    if (activePage === 'together') {
      navigateToPage('player');
    } else {
      navigateToPage('together');
    }
  };

  const activeDockPage: DockActionId | null = activePage === 'together' ? null : activePage;
  const partnerLastActiveLabel = formatTimeAgoCompact(lastActive?.[partnerIdentity], false);

  const renderFeaturePage = () => {
    switch (activePage) {
      case 'library':
        return (
          <MusicBrowserModal
            isOpen={true}
            onClose={() => navigateToPage('player')}
            currentTrackId={track.id}
            isController={isController}
            onSelectTrack={handleSelectTrackWrapped}
            onOpenSpotifyConnect={onOpenSpotifyManager}
            variant="page"
          />
        );
      case 'canvas':
        return (
          <LiquidGlassPage
            title="Canvas"
            subtitle={partnerIsConnected ? 'Live on both phones' : 'Draws together when connected'}
            fullBleedBody={true}
          >
            <DrawingBoard
              myIdentity={myIdentity}
              partnerConnected={partnerIsConnected}
              partnerName={partnerDisplayName}
              strokes={drawingStrokes}
              partnerActiveStroke={partnerActiveStroke}
              partnerCursor={partnerCursor}
              onSendStroke={onSendDrawingStroke}
              onSendActiveStroke={onSendActiveStroke}
              onSendCursor={onSendDrawingCursor}
              onUndo={onDrawingUndo}
              onClear={onDrawingClear}
            />
          </LiquidGlassPage>
        );
      case 'notes':
        return (
          <SharedNotesDrawer
            isOpen={true}
            onClose={() => navigateToPage('player')}
            notes={sharedNotes}
            myIdentity={myIdentity}
            listenerNames={listenerNames}
            currentTrack={track}
            onSendNote={onSendSharedNote}
            onDeleteNote={onDeleteSharedNote}
            onClearNotes={onClearSharedNotes}
            variant="page"
          />
        );
      case 'mood':
        return (
          <CustomizationModal
            isOpen={true}
            onClose={() => navigateToPage('player')}
            currentMood={glassMood}
            onChangeMood={onChangeMood}
            ambientAtmosphere={ambientAtmosphere}
            onToggleAmbientAtmosphere={onToggleAmbientAtmosphere}
            activeAtmosphereProfileLabel={activeAtmosphereProfileLabel}
            currentTheme={theme}
            onChangeTheme={onChangeTheme}
            currentVisualizer={visualizer}
            onChangeVisualizer={onChangeVisualizer}
            currentEq={eq}
            onChangeEq={onChangeEq}
            showLyrics={showLyrics}
            onToggleLyrics={onToggleLyrics}
            variant="page"
          />
        );
      case 'names':
        return (
          <ListenerNamesModal
            isOpen={true}
            onClose={() => navigateToPage('player')}
            myIdentity={myIdentity}
            currentNames={listenerNames}
            onSaveNames={(names) => onUpdateListenerNames?.(names)}
            onResetNames={() => onResetListenerNames?.()}
            variant="page"
          />
        );
      case 'together':
        return (
          <TogetherStatusView
            isOpen={true}
            onClose={() => navigateToPage('player')}
            variant="page"
            myIdentity={myIdentity}
            pairingSecret={pairingSecret}
            sessionState={sessionState}
            partners={partners}
            lastActive={lastActive}
            batteries={batteries}
            partnerBattery={partnerBattery}
            myBattery={myBattery}
            listenerNames={listenerNames}
            rtt={rtt}
            offset={offset}
            delayTrimMs={delayTrimMs}
            onDelayTrimChange={onDelayTrimChange}
            onUpdateMyBattery={onUpdateMyBattery}
            onSelectChoice={onSelectChoice}
            onOpenNames={() => navigateToPage('names')}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div
      onClick={!isAudioUnlocked ? onUnlockAudio : undefined}
      className="relative min-h-[100dvh] h-[100dvh] w-full overflow-hidden select-none text-white/92"
    >
      {/* Full-Bleed Crossfading Atmospheric Album Art Backdrop */}
      <AmbientArtBackdrop
        trackId={track.id}
        albumArtUrl={track.albumArtUrl}
        backdrop={albumBackdrop}
        ambientAtmosphere={ambientAtmosphere}
        isPlaying={isPlaying}
      />

      {/* Once-per-session quiet <1.2s launch moment */}
      <LaunchOverlay />

      {/* Subtle floating hearts */}
      <FloatingHearts incomingHeart={incomingHeart || localHeartReaction} />

      {/* Live Tactile Heartbeat Overlay when partner holds Heart */}
      {partnerHeartbeat.active && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/68 animate-in fade-in duration-300">
          <div className="liquid-glass-sheet flex flex-col items-center gap-4 px-8 py-7 rounded-[32px]">
            <Heart
              className={`w-11 h-11 stroke-[1.5] transition-transform duration-200 ${
                heartbeatBeatVisual ? 'scale-125' : 'scale-100'
              }`}
              style={{ color: 'var(--accent)', fill: 'var(--accent)' }}
            />
            <div className="text-center">
              <div className="type-title text-[18px]">
                {partnerHeartbeat.sender === 'HER' ? `${herDisplayName}’s` : `${sakshamDisplayName}’s`} pulse
              </div>
              <p className="type-caption mt-1">Hold close to feel the beat</p>
            </div>
          </div>
        </div>
      )}

      {/* Sender Heartbeat Indicator */}
      {isHoldingHeartbeat && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none liquid-glass rounded-full px-4 py-2 text-[12px] font-medium text-white/92">
          Sending pulse to {partnerDisplayName}
        </div>
      )}

      {/* Persistent App Shell: Top Presence Bar -> Dedicated Active Page -> Optional Mini-Player -> Floating Liquid Dock */}
      <div className="relative z-10 h-full w-full max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 pt-safe pb-safe flex flex-col">
        {/* 1. Persistent Liquid Glass Presence Header */}
        <div className="w-full max-w-[820px] mx-auto shrink-0 pt-1 pb-2 enter-quiet">
          <PresenceHeader
            partnerIsConnected={partnerIsConnected}
            partnerDisplayName={partnerDisplayName}
            partnerLastActiveLabel={partnerLastActiveLabel}
            partnerHeartPulse={partnerHeartPulse}
            partnerToast={partnerToast}
            showBackButton={activePage !== 'player'}
            isFocusMode={activePage === 'player' && isFocusMode}
            onBack={() => navigateToPage('player')}
            onPressPresence={handlePressPresence}
            onOpenSettings={onOpenSettings}
          />
        </div>

        {/* Quiet Server Notice or Mobile Audio Unlock */}
        {(notice || !isAudioUnlocked) && (
          <div className="w-full max-w-[440px] mx-auto space-y-2 pb-2 shrink-0">
            {notice && (
              <button
                type="button"
                role="alert"
                onClick={onClearNotice}
                className="w-full px-4 py-2.5 rounded-full liquid-glass liquid-glass-refract text-[12px] text-white/86 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 stroke-[1.75] shrink-0" />
                  <span className="truncate">{notice.message}</span>
                </span>
                <span className="text-[11px] text-white/50 shrink-0">Dismiss</span>
              </button>
            )}

            {!isAudioUnlocked && (
              <button
                type="button"
                onClick={onUnlockAudio}
                className="glass-press w-full py-2.5 px-4 rounded-full liquid-glass liquid-glass-refract text-[12px] font-medium text-white/92 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" style={{ color: 'var(--accent)' }} />
                <span>Tap anywhere to enable synced audio</span>
              </button>
            )}
          </div>
        )}

        {/* 2. Dedicated Page Viewport (Now Playing OR Separate Feature Page) */}
        {activePage === 'player' ? (
          <main
            key="page-player"
            onClick={isFocusMode ? () => setIsFocusMode(false) : undefined}
            className="page-transition-in flex-1 min-h-0 w-full max-w-[412px] mx-auto flex flex-col justify-center items-center py-2"
          >
            {/* Album Art */}
            <div className="w-full">
              <AlbumArtworkStage
                trackId={track.id}
                albumArtUrl={track.albumArtUrl}
                title={track.title}
                artist={track.artist}
                isPlaying={isPlaying}
                visualizer={visualizer}
                isFocusMode={isFocusMode}
                onToggleFocusMode={() => setIsFocusMode((prev) => !prev)}
                dedicatedNote={dedicatedNote}
                dedicatedAuthorName={dedicatedAuthorName}
              />
            </div>

            {/* Editorial Title, Artist & Heart */}
            <div
              key={track.id}
              className="w-full mt-7 sm:mt-8 flex items-center justify-between gap-4 title-choreo-in"
            >
              <div className="min-w-0 flex-1 text-left">
                <OverflowMarqueeText
                  as="h1"
                  text={track.title}
                  className="type-display text-[28px] sm:text-[32px]"
                />
                <div className="mt-1.5">
                  <OverflowMarqueeText
                    as="p"
                    text={track.artist}
                    className="text-[13px] font-medium tracking-[0.01em]"
                    style={{ color: 'var(--text-secondary)' }}
                  />
                </div>
              </div>

              <button
                type="button"
                onPointerDown={handlePointerDownHeart}
                onPointerUp={handlePointerUpOrCancelHeart}
                onPointerCancel={handlePointerUpOrCancelHeart}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  return false;
                }}
                style={{
                  WebkitTouchCallout: 'none',
                  WebkitUserSelect: 'none',
                  userSelect: 'none',
                  touchAction: 'none',
                }}
                aria-label="Tap to love song, hold to share live heartbeat"
                className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full liquid-glass liquid-glass-refract flex items-center justify-center shrink-0 glass-press cursor-pointer transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isFocusMode ? 'opacity-10 pointer-events-none' : 'opacity-100'
                } ${isHeartBeating ? 'animate-heartbeat-double' : ''}`}
              >
                <Heart
                  className="w-[19px] h-[19px] stroke-[1.75] transition-colors duration-200"
                  style={{
                    color:
                      isHoldingHeartbeat || isHeartBeating || isFavorite
                        ? 'var(--accent)'
                        : 'var(--text-secondary)',
                    fill:
                      isHoldingHeartbeat || isHeartBeating || isFavorite
                        ? 'var(--accent)'
                        : 'transparent',
                  }}
                />
              </button>
            </div>

            {/* Hairline Progress Bar */}
            <div
              className={`w-full mt-5 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                isFocusMode
                  ? 'opacity-10 scale-[0.98] pointer-events-none'
                  : 'opacity-100 scale-100'
              }`}
            >
              <TrackProgressBar
                currentPositionMs={currentPositionMs}
                durationMs={durationMs}
                onSeek={handleSeekTo}
              />
            </div>

            {/* Primary Apple Liquid Glass Playback Lenses + Tap-to-Expand Volume */}
            <div
              className={`w-full mt-5 flex flex-col items-center gap-3 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                isFocusMode
                  ? 'opacity-10 scale-[0.98] pointer-events-none'
                  : 'opacity-100 scale-100'
              }`}
            >
              <div className="flex items-center justify-center gap-8">
                <button
                  type="button"
                  onClick={() => handleSeekRelative(-10)}
                  aria-label="Seek back 10 seconds"
                  className="w-12 h-12 min-w-[44px] min-h-[44px] rounded-full liquid-glass liquid-glass-refract glass-press flex items-center justify-center text-white/80 hover:text-white/95 cursor-pointer"
                >
                  <RotateCcw className="w-[20px] h-[20px] stroke-[1.75]" />
                </button>

                <button
                  type="button"
                  onClick={handlePlayPause}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-[70px] h-[70px] min-w-[70px] min-h-[70px] rounded-full liquid-play-lens liquid-glass-refract glass-press flex items-center justify-center text-white/94 cursor-pointer"
                >
                  {playRipple && (
                    <span
                      key={playRipple.id}
                      aria-hidden="true"
                      className="liquid-tap-ripple"
                      style={{ left: `${playRipple.x}px`, top: `${playRipple.y}px` }}
                    />
                  )}
                  <span className="relative z-10 w-6 h-6 flex items-center justify-center">
                    <Pause
                      className={`absolute w-[24px] h-[24px] stroke-[1.75] fill-current transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                        isPlaying ? 'opacity-100 scale-100 rotate-0' : 'opacity-0 scale-75 -rotate-12'
                      }`}
                    />
                    <Play
                      className={`absolute w-[24px] h-[24px] stroke-[1.75] fill-current translate-x-[2px] transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                        isPlaying ? 'opacity-0 scale-75 rotate-12' : 'opacity-100 scale-100 rotate-0'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSeekRelative(10)}
                  aria-label="Seek forward 10 seconds"
                  className="w-12 h-12 min-w-[44px] min-h-[44px] rounded-full liquid-glass liquid-glass-refract glass-press flex items-center justify-center text-white/80 hover:text-white/95 cursor-pointer"
                >
                  <RotateCw className="w-[20px] h-[20px] stroke-[1.75]" />
                </button>
              </div>

              <VolumePillControl
                volume={volume}
                onChange={onVolumeChange}
                dimmed={isFocusMode}
              />
            </div>
          </main>
        ) : (
          <main
            key={`page-${activePage}`}
            className="flex-1 min-h-0 w-full flex flex-col py-1"
          >
            {renderFeaturePage()}
          </main>
        )}

        {/* 3. Persistent Floating Liquid Glass Mini-Player when on any separate feature page */}
        {activePage !== 'player' && (
          <MiniPlayerBar
            title={track.title}
            artist={track.artist}
            albumArtUrl={track.albumArtUrl}
            isPlaying={isPlaying}
            positionMs={currentPositionMs}
            durationMs={durationMs}
            onPlayPause={handlePlayPause}
            onOpenPlayer={() => navigateToPage('player')}
          />
        )}

        {/* 4. Persistent Apple Liquid Glass Floating Navigation Dock */}
        <FloatingLiquidDock
          activePage={activeDockPage}
          hidden={isSettingsOpen}
          unreadNotesCount={unreadNotesCount}
          dimmed={activePage === 'player' && isFocusMode}
          onSelectPage={(page) => navigateToPage(page)}
        />
      </div>
    </div>
  );
};
