/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { UserIdentity, TrackMetadata } from './lib/session-state.js';
import { useSyncConnection } from './hooks/useSyncConnection.js';
import { useAudioPlayer } from './hooks/useAudioPlayer.js';
import { useRoomMediaData } from './hooks/useRoomMediaData.js';
import { PlayerView } from './components/PlayerView.js';
import { SetupModal, RoomSessionInfo } from './components/SetupModal.js';
import { SpotifyManagerModal } from './components/SpotifyManagerModal.js';
import { SettingsModal } from './components/SettingsModal.js';
import { AppTheme, VisualizerStyle, AudioEqPreset } from './components/CustomizationModal.js';
import { LiquidGlassMood } from './lib/mood-theme.js';
import { apiJson, clearInMemorySessionToken } from './lib/api-client.js';
import { getCanonicalTrackKey } from './lib/playlist-nav.js';

export default function App() {
  const [roomSession, setRoomSession] = useState<RoomSessionInfo | null>(null);
  const [bootstrapping, setBootstrapping] = useState<boolean>(true);
  const [swWaitingWorker, setSwWaitingWorker] = useState<ServiceWorker | null>(null);

  const [delayTrimMs, setDelayTrimMs] = useState<number>(() => {
    const saved = localStorage.getItem('synctwo_delay_trim');
    return saved ? parseInt(saved, 10) : 0;
  });

  const [theme, setTheme] = useState<AppTheme>(() => {
    return (localStorage.getItem('synctwo_theme') as AppTheme) || 'emerald';
  });

  const [glassMood, setGlassMood] = useState<LiquidGlassMood>(() => {
    return (localStorage.getItem('synctwo_glass_mood') as LiquidGlassMood) || 'auto';
  });

  const [visualizer, setVisualizer] = useState<VisualizerStyle>(() => {
    return (localStorage.getItem('synctwo_visualizer') as VisualizerStyle) || 'cover';
  });

  const [eq, setEq] = useState<AudioEqPreset>(() => {
    return (localStorage.getItem('synctwo_eq') as AudioEqPreset) || 'flat';
  });

  const [showLyrics, setShowLyrics] = useState<boolean>(() => {
    return localStorage.getItem('synctwo_show_lyrics') !== 'false';
  });

  const [ambientAtmosphere, setAmbientAtmosphere] = useState<boolean>(() => {
    return localStorage.getItem('synctwo_ambient_atmosphere') !== 'false';
  });

  const [keepScreenOn, setKeepScreenOn] = useState<boolean>(() => {
    return localStorage.getItem('synctwo_keep_screen_on') === 'true';
  });

  const [visualEffectsFull, setVisualEffectsFull] = useState<boolean>(() => {
    return localStorage.getItem('synctwo_visual_effects_full') === 'true';
  });

  const [showSpotifyModal, setShowSpotifyModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);

  // Remove any legacy insecure localStorage secrets from older builds
  useEffect(() => {
    try {
      localStorage.removeItem('synctwo_secret');
    } catch {
      // ignore
    }
  }, []);

  // Bootstrap existing authenticated session from HttpOnly cookie via /api/rooms/me
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    // If the user arrived via a fresh ?invite= link, let SetupModal exchange it directly
    if (params.get('invite')) {
      setBootstrapping(false);
      return;
    }

    apiJson<RoomSessionInfo>('/api/rooms/me')
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (ok && data && data.roomId && data.slot) {
          setRoomSession({
            roomId: data.roomId,
            slot: data.slot,
            deviceId: data.deviceId,
            spotifyEnabled: data.spotifyEnabled !== false,
            listenerNames: data.listenerNames,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setBootstrapping(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Register versioned PWA service worker with non-intrusive update prompt
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV !== 'development') {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          if (reg.waiting) {
            setSwWaitingWorker(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setSwWaitingWorker(newWorker);
              }
            });
          });
        })
        .catch((err) => console.warn('Service worker registration note:', err));
    }
  }, []);

  const handleApplySwUpdate = () => {
    if (!swWaitingWorker) return;
    swWaitingWorker.postMessage({ type: 'SKIP_WAITING' });
    setSwWaitingWorker(null);
    window.location.reload();
  };

  // Handle Spotify PKCE OAuth callback when redirected back
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const state = urlParams.get('state');

    if (code && state) {
      const savedRedirect =
        localStorage.getItem('spotify_auth_redirect') || `${window.location.origin}/`;
      window.history.replaceState({}, document.title, window.location.pathname);

      apiJson<{ success?: boolean }>('/api/spotify/callback', {
        method: 'POST',
        body: JSON.stringify({ code, state, redirectUri: savedRedirect }),
      }).then(({ ok }) => {
        if (ok) {
          setShowSpotifyModal(true);
        }
      });
    }
  }, []);

  const handleMoodChange = (newMood: LiquidGlassMood) => {
    setGlassMood(newMood);
    localStorage.setItem('synctwo_glass_mood', newMood);
  };

  const handleThemeChange = (newTheme: AppTheme) => {
    setTheme(newTheme);
    localStorage.setItem('synctwo_theme', newTheme);
  };

  const handleVisualizerChange = (newStyle: VisualizerStyle) => {
    setVisualizer(newStyle);
    localStorage.setItem('synctwo_visualizer', newStyle);
  };

  const handleEqChange = (newEq: AudioEqPreset) => {
    setEq(newEq);
    localStorage.setItem('synctwo_eq', newEq);
  };

  const handleToggleLyrics = (val: boolean) => {
    setShowLyrics(val);
    localStorage.setItem('synctwo_show_lyrics', val ? 'true' : 'false');
  };

  const handleToggleAmbientAtmosphere = (val: boolean) => {
    setAmbientAtmosphere(val);
    localStorage.setItem('synctwo_ambient_atmosphere', val ? 'true' : 'false');
  };

  const handleToggleKeepScreenOn = (val: boolean) => {
    setKeepScreenOn(val);
    localStorage.setItem('synctwo_keep_screen_on', val ? 'true' : 'false');
  };

  const handleToggleVisualEffectsFull = (val: boolean) => {
    setVisualEffectsFull(val);
    localStorage.setItem('synctwo_visual_effects_full', val ? 'true' : 'false');
  };

  const handleDelayTrimChange = useCallback((val: number) => {
    setDelayTrimMs(val);
    localStorage.setItem('synctwo_delay_trim', val.toString());
  }, []);

  const handleSetupComplete = useCallback((session: RoomSessionInfo) => {
    setRoomSession(session);
  }, []);

  const handleResetSession = useCallback(() => {
    clearInMemorySessionToken();
    setRoomSession(null);
    setShowSettingsModal(false);
    setShowSpotifyModal(false);
  }, []);

  const identity = roomSession?.slot ?? null;
  const roomId = roomSession?.roomId ?? null;

  const {
    connectionState,
    sessionState,
    playbackMode,
    spotifyEnabled,
    nextTrackPreview,
    partners,
    slotOfflineSince,
    lastActive,
    batteries,
    notice,
    clearNotice,
    rtt,
    offset,
    clockSync,
    drawingStrokes,
    partnerActiveStroke,
    partnerCursor,
    incomingHeart,
    partnerHeartbeat,
    sendChoice,
    sendPlaybackMutation,
    sendTrackPlaybackFailed,
    sendSetPlaybackMode,
    sendTakeoverHost,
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
    libraryVersion,
    likesVersion,
    voiceNotesVersion,
    lastVoiceNoteEvent,
  } = useSyncConnection(roomId, identity, handleResetSession);

  const {
    addedTracks,
    fullPlaylist,
    addedTrackKeySet,
    likesState,
    voiceNotes,
    voiceStorageUsedBytes,
    voiceStorageLimitBytes,
    loadingVoiceNotes,
    isLikedByMe,
    isLikedByPartner,
    toggleLike,
    refreshLibrary,
    refreshVoiceNotes,
    removeAddedTrack,
    deleteVoiceNote,
  } = useRoomMediaData({
    roomId,
    myIdentity: identity,
    libraryVersion,
    likesVersion,
    voiceNotesVersion,
  });

  const isController = sessionState.controller === identity;
  const partnerIdentity: UserIdentity = identity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerBattery = identity ? batteries[partnerIdentity] : null;
  const myBattery = identity ? batteries[identity] : null;

  const {
    currentPositionMs,
    driftInfo,
    volume,
    setVolume,
    unlockAudio,
    isAudioUnlocked,
    wasInterrupted,
    resumeInterrupted,
    diagnostics,
  } = useAudioPlayer({
    sessionState,
    clockSync,
    delayTrimMs,
    isController,
    nextTrackPreview,
    playlist: fullPlaylist,
    keepScreenOn,
    visualEffectsFull,
    onControllerMutation: sendPlaybackMutation,
    onTrackPlaybackFailed: sendTrackPlaybackFailed,
  });

  const handleSelectTrack = useCallback(
    (track: TrackMetadata) => {
      const trackKey = getCanonicalTrackKey(track);
      sendPlaybackMutation({
        type: 'change_track',
        trackKey,
        track: { ...track, trackKey },
      });
    },
    [sendPlaybackMutation]
  );

  const handleSwitchToTestSource = useCallback(() => {
    apiJson('/api/source/switch', {
      method: 'POST',
      body: JSON.stringify({ sourceType: 'test' }),
    }).catch((e) => console.warn('Failed switching to test source:', e));
  }, []);

  if (bootstrapping) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#050506] flex items-center justify-center text-white/64 text-[13px]">
        <div className="liquid-glass px-5 py-3 rounded-full">Opening your room…</div>
      </div>
    );
  }

  if (!roomSession || !identity) {
    return <SetupModal onComplete={handleSetupComplete} />;
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#050506] relative overflow-hidden">
      {/* In-app PWA update notification */}
      {swWaitingWorker && (
        <div className="fixed top-4 inset-x-4 z-50 max-w-[360px] mx-auto">
          <div className="liquid-glass-sheet rounded-full px-4 py-2.5 flex items-center justify-between gap-3 text-[12px]">
            <span className="text-white/90">A newer version is ready</span>
            <button
              type="button"
              onClick={handleApplySwUpdate}
              className="px-3 py-1 rounded-full font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
            >
              Update
            </button>
          </div>
        </div>
      )}

      <PlayerView
        myIdentity={identity}
        connectionState={connectionState}
        sessionState={sessionState}
        playbackMode={playbackMode}
        spotifyEnabled={spotifyEnabled}
        partners={partners}
        slotOfflineSince={slotOfflineSince}
        lastActive={lastActive}
        batteries={batteries}
        partnerBattery={partnerBattery}
        myBattery={myBattery}
        currentPositionMs={currentPositionMs}
        driftInfo={driftInfo}
        rtt={rtt}
        offset={offset}
        delayTrimMs={delayTrimMs}
        volume={volume}
        isAudioUnlocked={isAudioUnlocked}
        wasInterrupted={wasInterrupted}
        onResumeInterrupted={resumeInterrupted}
        playbackDiagnostics={diagnostics}
        visualEffectsFull={visualEffectsFull}
        fullPlaylist={fullPlaylist}
        addedTracks={addedTracks}
        addedTrackKeySet={addedTrackKeySet}
        likesState={likesState}
        voiceNotes={voiceNotes}
        voiceStorageUsedBytes={voiceStorageUsedBytes}
        voiceStorageLimitBytes={voiceStorageLimitBytes}
        loadingVoiceNotes={loadingVoiceNotes}
        lastVoiceNoteEvent={lastVoiceNoteEvent}
        isLikedByMe={isLikedByMe}
        isLikedByPartner={isLikedByPartner}
        onToggleLike={toggleLike}
        onRemoveAddedTrack={removeAddedTrack}
        onDeleteVoiceNote={deleteVoiceNote}
        onRefreshLibrary={refreshLibrary}
        onRefreshVoiceNotes={refreshVoiceNotes}
        onChangePlaybackMode={sendSetPlaybackMode}
        onTakeoverHost={sendTakeoverHost}
        theme={theme}
        onChangeTheme={handleThemeChange}
        glassMood={glassMood}
        onChangeMood={handleMoodChange}
        ambientAtmosphere={ambientAtmosphere}
        onToggleAmbientAtmosphere={handleToggleAmbientAtmosphere}
        visualizer={visualizer}
        onChangeVisualizer={handleVisualizerChange}
        eq={eq}
        onChangeEq={handleEqChange}
        showLyrics={showLyrics}
        onToggleLyrics={handleToggleLyrics}
        isController={isController}
        isSettingsOpen={showSettingsModal}
        notice={notice}
        drawingStrokes={drawingStrokes}
        partnerActiveStroke={partnerActiveStroke}
        partnerCursor={partnerCursor}
        onClearNotice={clearNotice}
        onSelectChoice={sendChoice}
        onSelectTrack={handleSelectTrack}
        onMutation={sendPlaybackMutation}
        onDelayTrimChange={handleDelayTrimChange}
        onVolumeChange={setVolume}
        onUnlockAudio={unlockAudio}
        onUpdateMyBattery={sendBatteryUpdate}
        onOpenSpotifyManager={() => setShowSpotifyModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onSendDrawingStroke={sendDrawingStroke}
        onSendActiveStroke={sendActiveStroke}
        onSendDrawingCursor={sendDrawingCursor}
        onDrawingUndo={sendDrawingUndo}
        onDrawingClear={sendDrawingClear}
        incomingHeart={incomingHeart}
        onSendHeart={sendHeart}
        partnerHeartbeat={partnerHeartbeat}
        onSendHeartbeatStart={sendHeartbeatStart}
        onSendHeartbeatStop={sendHeartbeatStop}
        listenerNames={listenerNames}
        onUpdateListenerNames={sendUpdateListenerNames}
        onResetListenerNames={sendResetListenerNames}
        sharedNotes={sharedNotes}
        onSendSharedNote={sendSharedNote}
        onDeleteSharedNote={deleteSharedNote}
        onClearSharedNotes={clearSharedNotes}
      />

      <SpotifyManagerModal
        isOpen={showSpotifyModal}
        onClose={() => setShowSpotifyModal(false)}
        myIdentity={identity}
        onSelectTrack={handleSelectTrack}
        onSwitchToTestSource={handleSwitchToTestSource}
      />

      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        myIdentity={identity}
        onResetSession={handleResetSession}
        listenerNames={listenerNames}
        onUpdateListenerNames={sendUpdateListenerNames}
        onResetListenerNames={sendResetListenerNames}
        keepScreenOn={keepScreenOn}
        onToggleKeepScreenOn={handleToggleKeepScreenOn}
        visualEffectsFull={visualEffectsFull}
        onToggleVisualEffectsFull={handleToggleVisualEffectsFull}
      />
    </div>
  );
}
