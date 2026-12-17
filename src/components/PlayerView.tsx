/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  lazy,
  Suspense,
} from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  UserIdentity,
  SessionState,
  PlaybackMutation,
  TrackMetadata,
} from '../lib/session-state.js';
import { DriftEvaluation } from '../lib/sync-clock.js';
import {
  ConnectionState,
  PartnerStatus,
  SyncNotice,
  PlaybackMode,
  VoiceNoteEvent,
} from '../hooks/useSyncConnection.js';
import type { BackgroundPlaybackDiagnostics } from '../hooks/useAudioPlayer.js';
import type {
  RoomAddedTrack,
  RoomLikesState,
  RoomVoiceNoteItem,
} from '../hooks/useRoomMediaData.js';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Heart,
  AlertCircle,
  Download,
  Check,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  ListMusic,
  WifiOff,
  Bookmark,
} from 'lucide-react';

import { DeviceBatteryInfo } from '../lib/battery.js';
import type { AppTheme, VisualizerStyle, AudioEqPreset } from './CustomizationModal.js';
import { TrackProgressBar } from './player/TrackProgressBar.js';
import { AlbumArtworkStage } from './player/AlbumArtworkStage.js';
import { AmbientArtBackdrop } from './player/AmbientArtBackdrop.js';
import { PresenceHeader } from './player/PresenceHeader.js';
import { VolumePillControl } from './player/VolumePillControl.js';
import { OverflowMarqueeText } from './player/OverflowMarqueeText.js';
import { LaunchOverlay } from './player/LaunchOverlay.js';
import { MiniPlayerBar } from './player/MiniPlayerBar.js';
import { UpNextQueueSheet } from './player/UpNextQueueSheet.js';
import { GestureHintsOverlay } from './player/GestureHintsOverlay.js';
import { FloatingLiquidDock, DockActionId } from './FloatingLiquidDock.js';
import { LiquidGlassPage } from './ui/LiquidGlassPage.js';
import { OriginPageTransition, SkeletonList } from './ui/MotionPrimitives.js';
import { DrawingStroke, LiveCursor, ActiveStrokeUpdate } from '../lib/drawing-types.js';
import type { SharedNote } from '../lib/shared-notes.js';
import { FloatingHearts } from './FloatingHearts.js';
import { LiquidGlassMood } from '../lib/mood-theme.js';
import { deriveTrackMood } from '../lib/track-mood.js';
import { MOOD_ATMOSPHERE_MODULATION } from '../lib/album-art-backdrop.js';
import { useAlbumArtBackdrop } from '../hooks/useAlbumArtBackdrop.js';
import { useLiquidGlassCapabilities } from '../hooks/useLiquidGlassCapabilities.js';
import { useGyroscopeGlassGlint } from '../hooks/useGyroscopeGlassGlint.js';
import { resolveAdjacentTracks } from '../lib/playlist-nav.js';
import {
  renderKeepsakePostcard,
  saveKeepsakeBlob,
  buildKeepsakeFilename,
} from '../lib/canvas-keepsake.js';
import {
  triggerHeartbeatHaptic,
  startHeartbeatHapticStream,
  stopHeartbeatHapticStream,
  getOrCreateAudioContext,
} from '../lib/haptic-heartbeat.js';
import { formatTimeAgoCompact } from '../lib/time-ago.js';

// Code-split secondary pages with React.lazy for fast initial Listen load
const LazyMusicBrowserModal = lazy(() =>
  import('./MusicBrowserModal.js').then((m) => ({ default: m.MusicBrowserModal }))
);
const LazyDrawingBoard = lazy(() =>
  import('./DrawingBoard.js').then((m) => ({ default: m.DrawingBoard }))
);
const LazySharedNotesDrawer = lazy(() =>
  import('./SharedNotesDrawer.js').then((m) => ({ default: m.SharedNotesDrawer }))
);
const LazyCustomizationModal = lazy(() =>
  import('./CustomizationModal.js').then((m) => ({ default: m.CustomizationModal }))
);
const LazyListenerNamesModal = lazy(() =>
  import('./ListenerNamesModal.js').then((m) => ({ default: m.ListenerNamesModal }))
);
const LazyTogetherStatusView = lazy(() =>
  import('./player/TogetherStatusView.js').then((m) => ({ default: m.TogetherStatusView }))
);

interface PlayerViewProps {
  roomId?: string | null;
  myIdentity: UserIdentity;
  connectionState: ConnectionState;
  sessionState: SessionState;
  playbackMode: PlaybackMode;
  spotifyEnabled: boolean;
  partners: PartnerStatus;
  slotOfflineSince: Record<UserIdentity, number | null>;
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
  wasInterrupted: boolean;
  onResumeInterrupted: () => void;
  playbackDiagnostics: BackgroundPlaybackDiagnostics;
  visualEffectsFull: boolean;
  fullPlaylist: TrackMetadata[];
  addedTracks: RoomAddedTrack[];
  addedTrackKeySet: Set<string>;
  likesState: RoomLikesState;
  voiceNotes: RoomVoiceNoteItem[];
  voiceStorageUsedBytes: number;
  voiceStorageLimitBytes: number;
  loadingVoiceNotes: boolean;
  lastVoiceNoteEvent: VoiceNoteEvent | null;
  isLikedByMe: (track: TrackMetadata) => boolean;
  isLikedByPartner: (track: TrackMetadata) => boolean;
  onToggleLike: (track: TrackMetadata) => Promise<boolean> | void;
  onRemoveAddedTrack: (trackKey: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteVoiceNote: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onRefreshLibrary: () => void;
  onRefreshVoiceNotes: () => void;
  onChangePlaybackMode: (mode: Partial<PlaybackMode>) => void;
  onTakeoverHost: () => void;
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

const PAGE_ORDER: Record<ActivePageId, number> = {
  player: 0,
  library: 1,
  canvas: 2,
  notes: 3,
  mood: 4,
  names: 5,
  together: 6,
};

const PageSkeleton: React.FC = () => (
  <div className="mx-auto flex w-full max-w-[780px] flex-1 flex-col gap-6 px-6 pt-7" aria-hidden="true">
    <div className="space-y-2">
      <div className="skeleton-shimmer h-9 w-40 rounded-[12px] bg-white/8" />
      <div className="skeleton-shimmer h-4 w-56 rounded-[12px] bg-white/5" />
    </div>
    <div className="h-[1px] w-full bg-white/8" />
    <SkeletonList rows={5} />
  </div>
);

export const PlayerView: React.FC<PlayerViewProps> = ({
  roomId,
  myIdentity,
  connectionState,
  sessionState,
  playbackMode,
  spotifyEnabled,
  partners,
  slotOfflineSince,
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
  wasInterrupted,
  onResumeInterrupted,
  playbackDiagnostics,
  visualEffectsFull,
  fullPlaylist,
  addedTracks,
  addedTrackKeySet,
  likesState,
  voiceNotes,
  voiceStorageUsedBytes,
  voiceStorageLimitBytes,
  loadingVoiceNotes,
  lastVoiceNoteEvent,
  isLikedByMe,
  isLikedByPartner,
  onToggleLike,
  onRemoveAddedTrack,
  onDeleteVoiceNote,
  onRefreshLibrary,
  onRefreshVoiceNotes,
  onChangePlaybackMode,
  onTakeoverHost,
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
  // Physical tilt-reactive Liquid Glass specular glint (Gyroscope on mobile, pointer on desktop)
  useGyroscopeGlassGlint();

  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerIsConnected = Boolean(partners[partnerIdentity]);

  const sakshamDisplayName = listenerNames?.SAKSHAM || 'Him';
  const herDisplayName = listenerNames?.HER || 'Her';
  const partnerDisplayName = partnerIdentity === 'HER' ? herDisplayName : sakshamDisplayName;
  const partnerPronoun = partnerIdentity === 'HER' ? 'She' : 'He';

  const [activePage, setActivePage] = useState<ActivePageId>(() => readPageFromHash());
  const [navDirection, setNavDirection] = useState<-1 | 0 | 1>(0);
  const [showQueueSheet, setShowQueueSheet] = useState<boolean>(false);
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const goOnline = () => setIsBrowserOnline(true);
    const goOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const [isDockMinimized, setIsDockMinimized] = useState<boolean>(false);
  const lastScrollTopRef = useRef<number>(0);

  const handlePageScrollCapture = useCallback((e: React.UIEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.scrollTop !== 'number') return;
    const top = target.scrollTop;
    const delta = top - lastScrollTopRef.current;
    lastScrollTopRef.current = top;

    if (top < 40) {
      setIsDockMinimized(false);
    } else if (delta > 6 && top > 80) {
      setIsDockMinimized(true);
    } else if (delta < -6) {
      setIsDockMinimized(false);
    }
  }, []);

  const navigateToPage = useCallback((page: ActivePageId) => {
    setIsFocusMode(false);
    setIsDockMinimized(false);
    lastScrollTopRef.current = 0;
    setActivePage((prev) => {
      if (prev === page) {
        setNavDirection(0);
      } else {
        setNavDirection(PAGE_ORDER[page] >= PAGE_ORDER[prev] ? 1 : -1);
      }
      return page;
    });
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
      setActivePage((prev) => {
        const next = readPageFromHash();
        setNavDirection(PAGE_ORDER[next] >= PAGE_ORDER[prev] ? 1 : -1);
        return next;
      });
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

  const [partnerToast, setPartnerToast] = useState<string | null>(null);
  const partnerToastTimerRef = useRef<number | null>(null);
  const lastLocalMutationAtRef = useRef<number>(0);
  const prevSessionRef = useRef<{ playing: boolean; trackId: string; rev: number } | null>(null);

  const showToast = useCallback((message: string) => {
    setPartnerToast(message);
    if (partnerToastTimerRef.current) window.clearTimeout(partnerToastTimerRef.current);
    partnerToastTimerRef.current = window.setTimeout(() => {
      setPartnerToast(null);
    }, 2800);
  }, []);

  // Partner voice note toast
  useEffect(() => {
    if (
      lastVoiceNoteEvent &&
      lastVoiceNoteEvent.action === 'added' &&
      lastVoiceNoteEvent.voiceNote &&
      lastVoiceNoteEvent.voiceNote.uploadedBy !== myIdentity
    ) {
      showToast(`${partnerDisplayName} shared a voice note: ${lastVoiceNoteEvent.voiceNote.title}`);
    }
  }, [lastVoiceNoteEvent, myIdentity, partnerDisplayName, showToast]);

  // Detect partner play/pause/track changes purely from synced sessionState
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showQueueSheet) {
        setShowQueueSheet(false);
      } else if (isFocusMode) {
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
  }, [showQueueSheet, isFocusMode, activePage, isSettingsOpen, navigateToPage]);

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
  const currentLikedByMe = isLikedByMe(track);
  const currentLikedByPartner = isLikedByPartner(track);

  const albumBackdrop = useAlbumArtBackdrop(track, ambientAtmosphere);
  const activeAtmosphereProfileLabel =
    MOOD_ATMOSPHERE_MODULATION[deriveTrackMood(track).id]?.label;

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

  const handlePlayPause = () => {
    lastLocalMutationAtRef.current = Date.now();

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

  const { prevTrack, nextTrack } = useMemo(
    () => resolveAdjacentTracks(track.trackKey || track.id, fullPlaylist),
    [track.id, track.trackKey, fullPlaylist]
  );

  const handleSwipeNextTrack = useCallback(() => {
    if (playbackMode.shuffle && fullPlaylist.length > 1) {
      const pool = fullPlaylist.filter((t) => t.id !== track.id);
      const randomPick = pool[Math.floor(Math.random() * pool.length)];
      if (randomPick) {
        handleSelectTrackWrapped(randomPick);
        return;
      }
    }
    handleSelectTrackWrapped(nextTrack);
  }, [handleSelectTrackWrapped, nextTrack, playbackMode.shuffle, fullPlaylist, track.id]);

  const handleSwipePrevTrack = useCallback(() => {
    handleSelectTrackWrapped(prevTrack);
  }, [handleSelectTrackWrapped, prevTrack]);

  const cycleRepeatMode = () => {
    const next =
      playbackMode.repeat === 'off'
        ? 'all'
        : playbackMode.repeat === 'all'
        ? 'one'
        : 'off';
    onChangePlaybackMode({ repeat: next });
  };

  const handleToggleCurrentLike = async () => {
    const nowLiked = await onToggleLike(track);
    if (nowLiked && currentLikedByPartner) {
      showToast(`Both of you like ${track.title}`);
    }
  };

  // Shared Canvas Keepsake Postcard Export state & handler
  const [keepsakeStatus, setKeepsakeStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const keepsakeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (keepsakeTimerRef.current) window.clearTimeout(keepsakeTimerRef.current);
    };
  }, []);

  const handleSaveMoment = useCallback(async () => {
    if (keepsakeStatus === 'saving') return;
    setKeepsakeStatus('saving');

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {}
    }

    try {
      const now = new Date();
      const blob = await renderKeepsakePostcard({
        strokes: drawingStrokes,
        partnerActiveStroke,
        trackTitle: track.title,
        trackArtist: track.artist,
        albumArtUrl: track.albumArtUrl,
        accentColor: albumBackdrop.accentSafe,
        secondaryColor: albumBackdrop.secondary,
        listenerNames,
        partnerConnected: partnerIsConnected,
        timestamp: now,
      });
      const filename = buildKeepsakeFilename(track.title, now);
      await saveKeepsakeBlob(blob, filename, track.title);
      setKeepsakeStatus('saved');
      showToast('Moment saved');
      if (keepsakeTimerRef.current) window.clearTimeout(keepsakeTimerRef.current);
      keepsakeTimerRef.current = window.setTimeout(() => setKeepsakeStatus('idle'), 2200);
    } catch (err) {
      console.warn('Keepsake export note:', err);
      setKeepsakeStatus('idle');
    }
  }, [
    keepsakeStatus,
    drawingStrokes,
    partnerActiveStroke,
    track.title,
    track.artist,
    track.albumArtUrl,
    albumBackdrop.accentSafe,
    albumBackdrop.secondary,
    listenerNames,
    partnerIsConnected,
    showToast,
  ]);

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
          <LazyMusicBrowserModal
            isOpen={true}
            onClose={() => navigateToPage('player')}
            roomId={roomId}
            myIdentity={myIdentity}
            listenerNames={listenerNames}
            currentTrackId={track.trackKey || track.id}
            isController={isController}
            spotifyEnabled={spotifyEnabled}
            addedTracks={addedTracks}
            addedTrackKeySet={addedTrackKeySet}
            likesState={likesState}
            voiceNotes={voiceNotes}
            voiceStorageUsedBytes={voiceStorageUsedBytes}
            voiceStorageLimitBytes={voiceStorageLimitBytes}
            loadingVoiceNotes={loadingVoiceNotes}
            isLikedByMe={isLikedByMe}
            onSelectTrack={handleSelectTrackWrapped}
            onToggleLike={onToggleLike}
            onRemoveAddedTrack={onRemoveAddedTrack}
            onDeleteVoiceNote={onDeleteVoiceNote}
            onRefreshLibrary={onRefreshLibrary}
            onRefreshVoiceNotes={onRefreshVoiceNotes}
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
            headerActions={
              <button
                type="button"
                onClick={handleSaveMoment}
                disabled={keepsakeStatus === 'saving'}
                aria-label="Save drawing and song as keepsake postcard"
                className="surface-control glass-press min-h-[40px] px-3.5 py-2 rounded-full flex items-center gap-1.5 text-[13px] font-medium text-white whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {keepsakeStatus === 'saved' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                    <span>{keepsakeStatus === 'saving' ? 'Saving…' : 'Save moment'}</span>
                  </>
                )}
              </button>
            }
          >
            <LazyDrawingBoard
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
          <LazySharedNotesDrawer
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
          <LazyCustomizationModal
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
            visualEffectsFull={visualEffectsFull}
            variant="page"
          />
        );
      case 'names':
        return (
          <LazyListenerNamesModal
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
          <LazyTogetherStatusView
            isOpen={true}
            onClose={() => navigateToPage('player')}
            variant="page"
            myIdentity={myIdentity}
            sessionState={sessionState}
            partners={partners}
            slotOfflineSince={slotOfflineSince}
            lastActive={lastActive}
            batteries={batteries}
            partnerBattery={partnerBattery}
            myBattery={myBattery}
            listenerNames={listenerNames}
            rtt={rtt}
            offset={offset}
            delayTrimMs={delayTrimMs}
            playbackDiagnostics={playbackDiagnostics}
            onDelayTrimChange={onDelayTrimChange}
            onUpdateMyBattery={onUpdateMyBattery}
            onSelectChoice={onSelectChoice}
            onTakeoverHost={onTakeoverHost}
            onOpenNames={() => navigateToPage('names')}
          />
        );
      default:
        return null;
    }
  };

  const showOfflinePill = !isBrowserOnline || connectionState === 'reconnecting' || connectionState === 'error';

  return (
    <LayoutGroup>
      <div
        onClick={!isAudioUnlocked ? onUnlockAudio : undefined}
        className="relative h-[100dvh] min-h-[100dvh] w-full overflow-hidden select-none bg-[#09090B] text-white"
      >
        {/* Quiet album-art color wash on Listen page only */}
        <AmbientArtBackdrop
          trackId={track.id}
          albumArtUrl={track.albumArtUrl}
          backdrop={albumBackdrop}
          ambientAtmosphere={ambientAtmosphere}
          isPlaying={isPlaying}
          showWash={activePage === 'player'}
        />

        {/* Once-per-session quiet launch moment */}
        <LaunchOverlay />

        {/* One-time gesture hints overlay */}
        {activePage === 'player' && !isSettingsOpen && <GestureHintsOverlay />}

        {/* Floating hearts on heart reaction */}
        <FloatingHearts incomingHeart={incomingHeart || localHeartReaction} />

        {/* Live Tactile Heartbeat Overlay when partner holds Heart */}
        {partnerHeartbeat.active && (
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/72">
            <div className="lg-sheet flex flex-col items-center gap-4 rounded-[20px] px-8 py-7">
              <Heart
                className={`h-11 w-11 transition-transform duration-200 ${
                  heartbeatBeatVisual ? 'scale-120' : 'scale-100'
                }`}
                strokeWidth={1.6}
                style={{ color: 'var(--accent)', fill: 'var(--accent)' }}
              />
              <div className="text-center">
                <div className="type-title">
                  {partnerHeartbeat.sender === 'HER' ? `${herDisplayName}’s` : `${sakshamDisplayName}’s`} pulse
                </div>
                <p className="type-caption mt-1">Hold close to feel the beat</p>
              </div>
            </div>
          </div>
        )}

        {/* Sender Heartbeat Indicator */}
        {isHoldingHeartbeat && (
          <div className="surface-elevated pointer-events-none fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-[13px] font-medium text-white">
            Sending pulse to {partnerDisplayName}
          </div>
        )}

        {/* Persistent App Shell */}
        <div
          className="relative z-10 mx-auto flex h-full w-full max-w-[920px] flex-col"
          style={{ paddingTop: 'max(8px, env(safe-area-inset-top, 0px))' }}
        >
          {/* 1. Persistent Presence Header */}
          <div className="mx-auto w-full max-w-[780px] shrink-0 px-5 sm:px-6 pb-2 pt-1">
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

          {/* Honest Status Banners */}
          {(showOfflinePill || wasInterrupted || notice || !isAudioUnlocked) && (
            <div className="mx-auto w-full max-w-[440px] shrink-0 space-y-2 px-5 sm:px-6 pb-2">
              {showOfflinePill && (
                <div
                  role="status"
                  className="surface-flat flex w-full items-center justify-center gap-2 rounded-full px-4 py-2 text-[13px] text-amber-200/90"
                >
                  <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.6} />
                  <span>
                    {!isBrowserOnline
                      ? 'You are offline — waiting for connection…'
                      : 'Reconnecting to your room…'}
                  </span>
                </div>
              )}

              {wasInterrupted && (
                <button
                  type="button"
                  onClick={onResumeInterrupted}
                  className="surface-elevated glass-press flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium text-white"
                >
                  <Play className="h-4 w-4 fill-current" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                  <span>Audio paused by phone — tap to resume in sync</span>
                </button>
              )}

              {notice && (
                <button
                  type="button"
                  role="alert"
                  onClick={onClearNotice}
                  className="surface-flat flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-full px-4 py-2.5 text-[13px] text-white/90"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.6} />
                    <span className="truncate">{notice.message}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-white/50">Dismiss</span>
                </button>
              )}

              {!isAudioUnlocked && !wasInterrupted && (
                <button
                  type="button"
                  onClick={onUnlockAudio}
                  className="surface-elevated glass-press flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-medium text-white"
                >
                  <Play className="h-4 w-4 fill-current" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                  <span>Tap anywhere to enable synced audio</span>
                </button>
              )}
            </div>
          )}

          {/* 2. Dedicated Page Viewport with Origin-Aware Smooth Transitions */}
          <OriginPageTransition
            pageKey={activePage}
            direction={navDirection}
            className="flex flex-1 min-h-0 w-full flex-col"
          >
            {activePage === 'player' ? (
              <main
                key="page-player"
                onClick={isFocusMode ? () => setIsFocusMode(false) : undefined}
                className="no-scrollbar mx-auto flex w-full max-w-[430px] flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain px-6"
                style={{
                  paddingBottom: 'calc(var(--dock-bottom, 18px) + var(--dock-height, 64px) + 18px)',
                }}
              >
                <div className="my-auto flex w-full flex-col items-center py-2 sm:py-4">
                  {/* Hero Album Cover */}
                  <div className="w-full py-1">
                    <AlbumArtworkStage
                      trackId={track.id}
                      albumArtUrl={track.albumArtUrl}
                      title={track.title}
                      artist={track.artist}
                      isPlaying={isPlaying}
                      visualizer={visualizer}
                      isFocusMode={isFocusMode}
                      onToggleFocusMode={() => setIsFocusMode((prev) => !prev)}
                      onSwipeNext={handleSwipeNextTrack}
                      onSwipePrev={handleSwipePrevTrack}
                      nextTrackTitle={nextTrack.title}
                      prevTrackTitle={prevTrack.title}
                      onDoubleTapHeart={handleHeartReaction}
                      dedicatedNote={dedicatedNote}
                      dedicatedAuthorName={dedicatedAuthorName}
                    />
                  </div>

                  {/* Track Title, Artist, Save-to-Likes & Heart Reaction/Heartbeat */}
                  <div
                    key={track.id}
                    className="animate-change-flash mt-5 sm:mt-7 flex w-full items-center justify-between gap-3 rounded-[12px] px-1 py-0.5"
                  >
                    <div className="min-w-0 flex-1 text-left">
                      <OverflowMarqueeText
                        as="h1"
                        text={track.title}
                        className="type-title text-[20px] sm:text-[24px]"
                      />
                      <div className="mt-1 flex items-center gap-2">
                        <OverflowMarqueeText
                          as="p"
                          text={track.artist}
                          className="text-[14px] sm:text-[15px] font-normal"
                          style={{ color: 'var(--text-secondary)' }}
                        />
                        {currentLikedByMe && currentLikedByPartner && (
                          <motion.span
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                            className="shrink-0 rounded-full border border-white/10 bg-white/6 px-2.5 py-0.5 text-[12px] font-medium text-white/85"
                          >
                            Both
                          </motion.span>
                        )}
                      </div>
                    </div>

                    <div
                      className={`flex shrink-0 items-center gap-1 transition-[transform,opacity] duration-200 ${
                        isFocusMode ? 'pointer-events-none opacity-10' : 'opacity-100'
                      }`}
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.86 }}
                        onClick={handleToggleCurrentLike}
                        aria-pressed={currentLikedByMe}
                        aria-label={currentLikedByMe ? 'Remove from your liked songs' : 'Save to your liked songs'}
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full hover:bg-white/6"
                      >
                        <motion.span
                          animate={currentLikedByMe ? { scale: [1, 1.24, 1] } : { scale: 1 }}
                          transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                        >
                          <Bookmark
                            className="h-5 w-5 transition-colors duration-150"
                            strokeWidth={1.6}
                            style={{
                              color: currentLikedByMe ? 'var(--accent)' : 'var(--text-secondary)',
                              fill: currentLikedByMe ? 'var(--accent)' : 'transparent',
                            }}
                          />
                        </motion.span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.86 }}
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
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-white/6"
                      >
                        <motion.span
                          animate={
                            isHoldingHeartbeat
                              ? { scale: 1.26 }
                              : isHeartBeating
                              ? { scale: [1, 1.35, 0.94, 1.08, 1] }
                              : { scale: 1 }
                          }
                          transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                        >
                          <Heart
                            className="h-5 w-5 transition-colors duration-150"
                            strokeWidth={1.6}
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
                        </motion.span>
                      </motion.button>
                    </div>
                  </div>

                  {/* Scrubber */}
                  <div
                    className={`mt-4 sm:mt-5 w-full transition-[transform,opacity] duration-200 ${
                      isFocusMode
                        ? 'pointer-events-none scale-[0.98] opacity-10'
                        : 'scale-100 opacity-100'
                    }`}
                  >
                    <TrackProgressBar
                      currentPositionMs={currentPositionMs}
                      durationMs={durationMs}
                      onSeek={handleSeekTo}
                    />
                  </div>

                  {/* Primary Transport Controls */}
                  <div
                    className={`mt-4 sm:mt-5 flex w-full flex-col items-center gap-3.5 sm:gap-4 transition-[transform,opacity] duration-200 ${
                      isFocusMode
                        ? 'pointer-events-none scale-[0.98] opacity-10'
                        : 'scale-100 opacity-100'
                    }`}
                  >
                    <div className="flex w-full max-w-[330px] items-center justify-between gap-2">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={handleSwipePrevTrack}
                        aria-label="Previous track"
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/6 hover:text-white"
                      >
                        <SkipBack className="h-6 w-6" strokeWidth={1.6} />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={() => handleSeekRelative(-10)}
                        aria-label="Seek back 10 seconds"
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/6 hover:text-white"
                      >
                        <RotateCcw className="h-5 w-5" strokeWidth={1.6} />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.9, scaleX: 1.04, scaleY: 0.92 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 26 }}
                        onClick={handlePlayPause}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="relative flex h-16 w-16 min-h-[64px] min-w-[64px] cursor-pointer items-center justify-center rounded-full bg-white text-[#09090B] hover:bg-white/92"
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          {isPlaying ? (
                            <motion.span
                              key="listen-pause"
                              initial={{ opacity: 0, scale: 0.72 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.72 }}
                              transition={{ duration: 0.14 }}
                              className="flex items-center justify-center"
                            >
                              <Pause className="h-6 w-6 fill-current" strokeWidth={1.6} />
                            </motion.span>
                          ) : (
                            <motion.span
                              key="listen-play"
                              initial={{ opacity: 0, scale: 0.72 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.72 }}
                              transition={{ duration: 0.14 }}
                              className="flex items-center justify-center"
                            >
                              <Play className="h-6 w-6 translate-x-[1.5px] fill-current" strokeWidth={1.6} />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={() => handleSeekRelative(10)}
                        aria-label="Seek forward 10 seconds"
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/6 hover:text-white"
                      >
                        <RotateCw className="h-5 w-5" strokeWidth={1.6} />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={handleSwipeNextTrack}
                        aria-label="Next track"
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/6 hover:text-white"
                      >
                        <SkipForward className="h-6 w-6" strokeWidth={1.6} />
                      </motion.button>
                    </div>

                    {/* Secondary Row: Shuffle · Volume · Repeat · Queue */}
                    <div className="flex w-full items-center justify-center gap-4">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={() => onChangePlaybackMode({ shuffle: !playbackMode.shuffle })}
                        aria-pressed={playbackMode.shuffle}
                        aria-label={`Shuffle ${playbackMode.shuffle ? 'on' : 'off'}`}
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full hover:bg-white/6"
                        style={{
                          color: playbackMode.shuffle ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        <Shuffle className="h-5 w-5" strokeWidth={1.6} />
                      </motion.button>

                      <VolumePillControl
                        volume={volume}
                        onChange={onVolumeChange}
                        dimmed={isFocusMode}
                      />

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={cycleRepeatMode}
                        aria-label={`Repeat: ${playbackMode.repeat}`}
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full hover:bg-white/6"
                        style={{
                          color: playbackMode.repeat !== 'off' ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {playbackMode.repeat === 'one' ? (
                          <Repeat1 className="h-5 w-5" strokeWidth={1.6} />
                        ) : (
                          <Repeat className="h-5 w-5" strokeWidth={1.6} />
                        )}
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={() => setShowQueueSheet(true)}
                        aria-label="Open up next queue"
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/62 hover:bg-white/6 hover:text-white"
                      >
                        <ListMusic className="h-5 w-5" strokeWidth={1.6} />
                      </motion.button>
                    </div>
                  </div>
                </div>
              </main>
            ) : (
              <main
                key={`page-${activePage}`}
                onScrollCapture={handlePageScrollCapture}
                className="flex w-full flex-1 min-h-0 flex-col"
              >
                <Suspense fallback={<PageSkeleton />}>{renderFeaturePage()}</Suspense>
              </main>
            )}
          </OriginPageTransition>

          {/* 3. Persistent Floating Blurred Mini-Player when on any separate feature page */}
          <AnimatePresence>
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
          </AnimatePresence>

          {/* 4. Apple Liquid Glass Floating Bottom Tab Bar */}
          <FloatingLiquidDock
            activePage={activeDockPage}
            hidden={isSettingsOpen || showQueueSheet}
            unreadNotesCount={unreadNotesCount}
            dimmed={activePage === 'player' && isFocusMode}
            minimized={activePage !== 'player' && isDockMinimized}
            onSelectPage={(page) => navigateToPage(page)}
          />
        </div>

        {/* Up Next Queue Sheet */}
        <UpNextQueueSheet
          isOpen={showQueueSheet}
          onClose={() => setShowQueueSheet(false)}
          currentTrack={track}
          playlist={fullPlaylist}
          playbackMode={playbackMode}
          onChangePlaybackMode={onChangePlaybackMode}
          onSelectTrack={handleSelectTrackWrapped}
        />
      </div>
    </LayoutGroup>
  );
};
