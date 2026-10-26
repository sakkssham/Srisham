/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { UserIdentity, TrackMetadata, PlaybackMutation } from './lib/session-state.js';
import { useSyncConnection } from './hooks/useSyncConnection.js';
import { useAudioPlayer } from './hooks/useAudioPlayer.js';
import { PlayerView } from './components/PlayerView.js';
import { SetupModal } from './components/SetupModal.js';
import { SpotifyManagerModal } from './components/SpotifyManagerModal.js';
import { SettingsModal } from './components/SettingsModal.js';

import { MusicBrowserModal } from './components/MusicBrowserModal.js';
import { CustomizationModal, AppTheme, VisualizerStyle, AudioEqPreset } from './components/CustomizationModal.js';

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

  const [visualizer, setVisualizer] = useState<VisualizerStyle>(() => {
    return (localStorage.getItem('synctwo_visualizer') as VisualizerStyle) || 'vinyl';
  });

  const [eq, setEq] = useState<AudioEqPreset>(() => {
    return (localStorage.getItem('synctwo_eq') as AudioEqPreset) || 'flat';
  });

  const [showLyrics, setShowLyrics] = useState<boolean>(() => {
    return localStorage.getItem('synctwo_show_lyrics') !== 'false';
  });

  const [showMusicModal, setShowMusicModal] = useState<boolean>(false);
  const [showCustomizationModal, setShowCustomizationModal] = useState<boolean>(false);
  const [showSpotifyModal, setShowSpotifyModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [initialNotice, setInitialNotice] = useState<string | null>(null);

  // Persist identity and secret if set (e.g. from instant link)
  useEffect(() => {
    if (identity) {
      localStorage.setItem('synctwo_identity', identity);
    }
    if (pairingSecret) {
      localStorage.setItem('synctwo_secret', pairingSecret);
    }
  }, [identity, pairingSecret]);

  // Save customization changes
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

  // Register minimal PWA service worker
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV !== 'development') {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((err) => console.warn('Service worker registration note:', err));
    }
  }, []);

  // Handle incoming Spotify PKCE OAuth callback in URL
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const state = urlParams.get('state');

    if (code && state) {
      const savedRedirect = localStorage.getItem('spotify_auth_redirect') || `${window.location.origin}/`;
      // Clean up URL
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

  // WebSocket Sync connection
  const {
    connectionState,
    sessionState,
    partners,
    batteries,
    notice,
    clearNotice,
    rtt,
    offset,
    clockSync,
    sendChoice,
    sendPlaybackMutation,
    sendBatteryUpdate,
  } = useSyncConnection(identity, pairingSecret);

  const isController = sessionState.controller === identity;
  const partnerIdentity: UserIdentity = identity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerBattery = identity ? batteries[partnerIdentity] : null;
  const myBattery = identity ? batteries[identity] : null;

  // Audio Player for Test tone source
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

  const handleSelectTrack = useCallback((track: TrackMetadata) => {
    sendPlaybackMutation({
      type: 'change_track',
      track,
    });
  }, [sendPlaybackMutation]);

  const handleSwitchToTestSource = useCallback(() => {
    fetch('/api/source/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceType: 'test' }),
    }).catch((e) => console.warn('Failed switching to test source:', e));
  }, []);

  // If not configured, render setup modal
  if (!identity || !pairingSecret) {
    return <SetupModal onComplete={handleSetupComplete} />;
  }

  return (
    <>
      <PlayerView
        myIdentity={identity}
        pairingSecret={pairingSecret}
        connectionState={connectionState}
        sessionState={sessionState}
        partners={partners}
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
        visualizer={visualizer}
        showLyrics={showLyrics}
        notice={notice}
        onClearNotice={clearNotice}
        onSelectChoice={sendChoice}
        onMutation={sendPlaybackMutation}
        onDelayTrimChange={handleDelayTrimChange}
        onVolumeChange={setVolume}
        onUnlockAudio={unlockAudio}
        onUpdateMyBattery={sendBatteryUpdate}
        onOpenMusicBrowser={() => setShowMusicModal(true)}
        onOpenCustomization={() => setShowCustomizationModal(true)}
        onOpenSpotifyManager={() => setShowSpotifyModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
      />

      <MusicBrowserModal
        isOpen={showMusicModal}
        onClose={() => setShowMusicModal(false)}
        currentTrackId={sessionState.track.id}
        isController={isController}
        onSelectTrack={handleSelectTrack}
        onOpenSpotifyConnect={() => setShowSpotifyModal(true)}
      />

      <CustomizationModal
        isOpen={showCustomizationModal}
        onClose={() => setShowCustomizationModal(false)}
        currentTheme={theme}
        onChangeTheme={handleThemeChange}
        currentVisualizer={visualizer}
        onChangeVisualizer={handleVisualizerChange}
        currentEq={eq}
        onChangeEq={handleEqChange}
        showLyrics={showLyrics}
        onToggleLyrics={handleToggleLyrics}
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
      />
    </>
  );
}
