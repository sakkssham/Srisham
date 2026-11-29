/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { UserIdentity, TrackMetadata } from './lib/session-state.js';
import { useSyncConnection } from './hooks/useSyncConnection.js';
import { useAudioPlayer } from './hooks/useAudioPlayer.js';
import { PlayerView } from './components/PlayerView.js';
import { SetupModal } from './components/SetupModal.js';
import { SpotifyManagerModal } from './components/SpotifyManagerModal.js';
import { SettingsModal } from './components/SettingsModal.js';
import { AppTheme, VisualizerStyle, AudioEqPreset } from './components/CustomizationModal.js';
import { LiquidGlassMood } from './lib/mood-theme.js';

export default function App() {
  const [identity, setIdentity] = useState<UserIdentity | null>(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const devParam = (
        urlParams.get('device') ||
        urlParams.get('as') ||
        urlParams.get('identity') ||
        ''
      ).toLowerCase();
      if (devParam === 'her') return 'HER';
      if (devParam === 'him' || devParam === 'saksham') return 'SAKSHAM';
    }
    return (localStorage.getItem('synctwo_identity') as UserIdentity) || null;
  });

  const [pairingSecret, setPairingSecret] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const secretParam = urlParams.get('secret');
      if (secretParam) return secretParam;
    }
    return localStorage.getItem('synctwo_secret') || 'saksham-and-her-synctwo-private-key-2026';
  });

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

  const [showSpotifyModal, setShowSpotifyModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [, setInitialNotice] = useState<string | null>(null);

  useEffect(() => {
    if (identity) {
      localStorage.setItem('synctwo_identity', identity);
    }
    if (pairingSecret) {
      localStorage.setItem('synctwo_secret', pairingSecret);
    }
  }, [identity, pairingSecret]);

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

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV !== 'development') {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((err) => console.warn('Service worker registration note:', err));
    }
  }, []);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const state = urlParams.get('state');

    if (code && state) {
      const savedRedirect = localStorage.getItem('spotify_auth_redirect') || `${window.location.origin}/`;
      window.history.replaceState({}, document.title, window.location.pathname);

      fetch('/api/spotify/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, state, redirectUri: savedRedirect }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setInitialNotice(`Spotify connected for ${data.identity}!`);
            setShowSpotifyModal(true);
          } else {
            setInitialNotice(data.error || 'Spotify connection failed');
          }
        })
        .catch((err) => {
          setInitialNotice(err.message || 'Error completing Spotify authentication');
        });
    }
  }, []);

  const handleDelayTrimChange = useCallback((val: number) => {
    setDelayTrimMs(val);
    localStorage.setItem('synctwo_delay_trim', val.toString());
  }, []);

  const handleSetupComplete = useCallback((newIdentity: UserIdentity, newSecret: string) => {
    setIdentity(newIdentity);
    setPairingSecret(newSecret);
    localStorage.setItem('synctwo_identity', newIdentity);
    localStorage.setItem('synctwo_secret', newSecret);
  }, []);

  const handleResetSession = useCallback(() => {
    localStorage.removeItem('synctwo_identity');
    localStorage.removeItem('synctwo_secret');
    setIdentity(null);
    setPairingSecret(null);
  }, []);

  const handleUpdateIdentity = useCallback((newIdentity: UserIdentity) => {
    setIdentity(newIdentity);
    localStorage.setItem('synctwo_identity', newIdentity);
  }, []);

  // WebSocket Sync connection (untouched)
  const {
    connectionState,
    sessionState,
    partners,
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
  } = useSyncConnection(identity, pairingSecret);

  const isController = sessionState.controller === identity;
  const partnerIdentity: UserIdentity = identity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerBattery = identity ? batteries[partnerIdentity] : null;
  const myBattery = identity ? batteries[identity] : null;

  // Audio Player (untouched)
  const {
    currentPositionMs,
    driftInfo,
    volume,
    setVolume,
    unlockAudio,
    isAudioUnlocked,
  } = useAudioPlayer({
    sessionState,
    clockSync,
    delayTrimMs,
    isController,
    onControllerMutation: sendPlaybackMutation,
  });

  const handleSelectTrack = useCallback(
    (track: TrackMetadata) => {
      sendPlaybackMutation({
        type: 'change_track',
        track,
      });
    },
    [sendPlaybackMutation]
  );

  const handleSwitchToTestSource = useCallback(() => {
    fetch('/api/source/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceType: 'test' }),
    }).catch((e) => console.warn('Failed switching to test source:', e));
  }, []);

  if (!identity || !pairingSecret) {
    return <SetupModal onComplete={handleSetupComplete} />;
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#050506] relative overflow-hidden">
      <PlayerView
        myIdentity={identity}
        pairingSecret={pairingSecret}
        connectionState={connectionState}
        sessionState={sessionState}
        partners={partners}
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
        pairingSecret={pairingSecret}
        onUpdateIdentity={handleUpdateIdentity}
        onResetSession={handleResetSession}
        listenerNames={listenerNames}
        onUpdateListenerNames={sendUpdateListenerNames}
        onResetListenerNames={sendResetListenerNames}
      />
    </div>
  );
}
