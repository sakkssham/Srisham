/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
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
import {
  applyUiScaleToDocument,
  loadSavedUiScale,
  saveUiScale,
} from './lib/ui-scale.js';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase.js';
import {
  clearRoomNotes,
  clearRoomStrokes,
  connectRoomSyncBridge,
  deleteRoomNote,
  deleteRoomStroke,
  ensureUserProfile,
  generateFirestoreSafeId,
  getPermanentRoom,
  listMySavedRooms,
  PermanentRoomDoc,
  resolveMemberSlot,
  saveRoomNote,
  saveRoomStroke,
  setUserActiveRoom,
  updatePermanentRoomSettings,
} from './lib/firestore-rooms.js';
import type { DrawingStroke } from './lib/drawing-types.js';
import { countWords, type SharedNote } from './lib/shared-notes.js';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [savedRooms, setSavedRooms] = useState<PermanentRoomDoc[]>([]);
  const [loadingSavedRooms, setLoadingSavedRooms] = useState<boolean>(false);
  const [permanentRoom, setPermanentRoom] = useState<PermanentRoomDoc | null>(null);

  const [roomSession, setRoomSession] = useState<RoomSessionInfo | null>(null);
  const [bootstrapping, setBootstrapping] = useState<boolean>(true);
  const [swWaitingWorker, setSwWaitingWorker] = useState<ServiceWorker | null>(null);

  // Permanent Firestore-backed notes & canvas strokes
  const [cloudNotes, setCloudNotes] = useState<SharedNote[] | null>(null);
  const [cloudStrokes, setCloudStrokes] = useState<DrawingStroke[] | null>(null);
  const rehydratingRef = useRef<boolean>(false);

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

  const [uiScale, setUiScale] = useState<number>(() => {
    const initial = loadSavedUiScale();
    applyUiScaleToDocument(initial);
    return initial;
  });

  const [showSpotifyModal, setShowSpotifyModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);

  useEffect(() => {
    applyUiScaleToDocument(uiScale);
  }, [uiScale]);

  // Remove any legacy insecure localStorage secrets from older builds
  useEffect(() => {
    try {
      localStorage.removeItem('synctwo_secret');
    } catch {
      // ignore
    }
  }, []);

  // Listen for Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshSavedRooms = useCallback(async (uid: string) => {
    setLoadingSavedRooms(true);
    try {
      const rooms = await listMySavedRooms(uid);
      setSavedRooms(rooms);
      return rooms;
    } catch {
      setSavedRooms([]);
      return [];
    } finally {
      setLoadingSavedRooms(false);
    }
  }, []);

  const enterPermanentRoom = useCallback(
    async (user: User, room: PermanentRoomDoc, preferredSlot?: UserIdentity) => {
      const slot = preferredSlot || room.mySlot || resolveMemberSlot(room, user.uid);
      const bridge = await connectRoomSyncBridge({
        roomId: room.roomId,
        roomCode: room.roomCode,
        slot,
        listenerNames: room.listenerNames,
        spotifyEnabled: room.spotifyEnabled,
      });

      if (!bridge.ok) {
        throw new Error(bridge.error || 'Could not connect live sync server.');
      }

      await setUserActiveRoom(user.uid, {
        roomId: room.roomId,
        roomCode: room.roomCode,
        slot,
      }).catch(() => {});

      setPermanentRoom({ ...room, mySlot: slot });
      setRoomSession({
        roomId: room.roomId,
        slot,
        deviceId: bridge.deviceId,
        spotifyEnabled: room.spotifyEnabled,
        listenerNames: room.listenerNames,
        roomCode: room.roomCode,
      });
    },
    []
  );

  // Automatic launch rejoin: restores permanent Firestore room without ever asking to rewrite Room ID
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    const params = new URLSearchParams(window.location.search);
    if (params.get('invite')) {
      setBootstrapping(false);
      return;
    }

    const bootstrap = async () => {
      if (!firebaseUser) {
        setSavedRooms([]);
        setPermanentRoom(null);
        setRoomSession(null);
        setBootstrapping(false);
        return;
      }

      setBootstrapping(true);
      try {
        const [profile, myRooms] = await Promise.all([
          ensureUserProfile(firebaseUser),
          refreshSavedRooms(firebaseUser.uid),
        ]);
        if (cancelled) return;

        if (profile.activeRoomId) {
          const matched =
            myRooms.find((r) => r.roomId === profile.activeRoomId) ||
            (await getPermanentRoom(profile.activeRoomId).catch(() => null));
          if (cancelled) return;

          if (matched) {
            const slot =
              profile.activeSlot === 'SAKSHAM' || profile.activeSlot === 'HER'
                ? profile.activeSlot
                : resolveMemberSlot(matched, firebaseUser.uid);
            await enterPermanentRoom(firebaseUser, matched, slot);
          }
        }
      } catch (err) {
        console.warn('Auto-rejoin bootstrap note:', err);
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, refreshSavedRooms, enterPermanentRoom]);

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

  const handleSignInGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleAuthProvider);
  }, []);

  const handleSignOutGoogle = useCallback(async () => {
    clearInMemorySessionToken();
    setRoomSession(null);
    setPermanentRoom(null);
    setSavedRooms([]);
    await signOut(auth);
  }, []);

  const handleRejoinSavedRoom = useCallback(
    async (room: PermanentRoomDoc) => {
      if (!firebaseUser) return;
      await enterPermanentRoom(firebaseUser, room);
    },
    [firebaseUser, enterPermanentRoom]
  );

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

  const handleUiScaleChange = useCallback((nextScale: number) => {
    const saved = saveUiScale(nextScale);
    setUiScale(saved);
    applyUiScaleToDocument(saved);
  }, []);

  const handleDelayTrimChange = useCallback((val: number) => {
    setDelayTrimMs(val);
    localStorage.setItem('synctwo_delay_trim', val.toString());
  }, []);

  const handleSetupComplete = useCallback(
    (session: RoomSessionInfo, roomDoc?: PermanentRoomDoc) => {
      if (roomDoc) {
        setPermanentRoom(roomDoc);
      }
      setRoomSession(session);
      if (firebaseUser) {
        void refreshSavedRooms(firebaseUser.uid);
      }
    },
    [firebaseUser, refreshSavedRooms]
  );

  const handleResetSession = useCallback(() => {
    clearInMemorySessionToken();
    setRoomSession(null);
    setPermanentRoom(null);
    setCloudNotes(null);
    setCloudStrokes(null);
    setShowSettingsModal(false);
    setShowSpotifyModal(false);
    if (firebaseUser) {
      void refreshSavedRooms(firebaseUser.uid);
    }
  }, [firebaseUser, refreshSavedRooms]);

  // Silent auto-heal if Cloud Run container restarts while the user is in a permanent room
  const handleSessionRevoked = useCallback(() => {
    if (firebaseUser && permanentRoom && roomSession && !rehydratingRef.current) {
      rehydratingRef.current = true;
      connectRoomSyncBridge({
        roomId: permanentRoom.roomId,
        roomCode: permanentRoom.roomCode,
        slot: roomSession.slot,
        listenerNames: permanentRoom.listenerNames,
        spotifyEnabled: permanentRoom.spotifyEnabled,
      })
        .then((bridge) => {
          if (bridge.ok) {
            setRoomSession((prev) =>
              prev ? { ...prev, deviceId: bridge.deviceId } : prev
            );
          } else {
            handleResetSession();
          }
        })
        .catch(() => handleResetSession())
        .finally(() => {
          window.setTimeout(() => {
            rehydratingRef.current = false;
          }, 2500);
        });
      return;
    }
    handleResetSession();
  }, [firebaseUser, permanentRoom, roomSession, handleResetSession]);

  const identity = roomSession?.slot ?? null;
  const roomId = roomSession?.roomId ?? null;
  const firebaseUid = firebaseUser?.uid ?? null;

  // Real-time permanent Firestore sync for Notes & Canvas Strokes
  useEffect(() => {
    if (!roomId || !firebaseUid) {
      setCloudNotes(null);
      setCloudStrokes(null);
      return;
    }

    const notesPath = `rooms/${roomId}/notes`;
    const notesQ = query(
      collection(db, 'rooms', roomId, 'notes'),
      orderBy('clientTimestamp', 'asc'),
      limit(120)
    );
    const unsubNotes = onSnapshot(
      notesQ,
      (snap) => {
        const items: SharedNote[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const text = String(d.text || '');
          const trackTitleRaw = d.trackTitle ? String(d.trackTitle) : '';
          let dedicatedTrack: SharedNote['dedicatedTrack'];
          if (trackTitleRaw) {
            const parts = trackTitleRaw.split(' — ');
            dedicatedTrack = {
              id: `note-track-${docSnap.id}`,
              title: parts[0] || trackTitleRaw,
              artist: parts[1] || '',
            };
          }
          return {
            id: String(d.id || docSnap.id),
            author: d.author === 'HER' ? 'HER' : 'SAKSHAM',
            text,
            wordCount: countWords(text),
            createdAt: Number(d.clientTimestamp || Date.now()),
            ...(dedicatedTrack ? { dedicatedTrack } : {}),
          };
        });
        setCloudNotes(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, notesPath);
      }
    );

    const strokesPath = `rooms/${roomId}/strokes`;
    const strokesQ = query(
      collection(db, 'rooms', roomId, 'strokes'),
      orderBy('clientTimestamp', 'asc'),
      limit(250)
    );
    const unsubStrokes = onSnapshot(
      strokesQ,
      (snap) => {
        const items: DrawingStroke[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            author: d.author === 'HER' ? 'HER' : 'SAKSHAM',
            color: String(d.color || '#ffffff'),
            width: Number(d.width || 4),
            points: Array.isArray(d.points) ? d.points : [],
            timestamp: Number(d.clientTimestamp || Date.now()),
          };
        });
        setCloudStrokes(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, strokesPath);
      }
    );

    return () => {
      unsubNotes();
      unsubStrokes();
    };
  }, [roomId, firebaseUid]);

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
    drawingStrokes: wsDrawingStrokes,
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
    sharedNotes: wsSharedNotes,
    sendSharedNote,
    deleteSharedNote,
    clearSharedNotes,
    libraryVersion,
    likesVersion,
    voiceNotesVersion,
    lastVoiceNoteEvent,
  } = useSyncConnection(roomId, identity, handleSessionRevoked);

  const effectiveSharedNotes = cloudNotes ?? wsSharedNotes;
  const effectiveDrawingStrokes = cloudStrokes ?? wsDrawingStrokes;

  // Dual-write permanent wrappers (Firestore permanent + Express live broadcast)
  const handleSendSharedNote = useCallback(
    (text: string, dedicateToCurrentTrack: boolean) => {
      sendSharedNote(text, dedicateToCurrentTrack);
      if (roomId && firebaseUid && identity) {
        const trimmed = text.trim();
        const note: SharedNote = {
          id: generateFirestoreSafeId('note'),
          author: identity,
          text: trimmed,
          wordCount: countWords(trimmed),
          createdAt: Date.now(),
          ...(dedicateToCurrentTrack && sessionState.track
            ? {
                dedicatedTrack: {
                  id: sessionState.track.id,
                  title: sessionState.track.title,
                  artist: sessionState.track.artist,
                },
              }
            : {}),
        };
        void saveRoomNote(roomId, firebaseUid, note).catch(() => {});
      }
    },
    [sendSharedNote, roomId, firebaseUid, identity, sessionState.track]
  );

  const handleDeleteSharedNote = useCallback(
    (noteId: string) => {
      deleteSharedNote(noteId);
      if (roomId && firebaseUid) {
        void deleteRoomNote(roomId, noteId).catch(() => {});
      }
    },
    [deleteSharedNote, roomId, firebaseUid]
  );

  const handleClearSharedNotes = useCallback(() => {
    clearSharedNotes();
    if (roomId && firebaseUid) {
      void clearRoomNotes(roomId).catch(() => {});
    }
  }, [clearSharedNotes, roomId, firebaseUid]);

  const handleSendDrawingStroke = useCallback(
    (stroke: DrawingStroke) => {
      sendDrawingStroke(stroke);
      if (roomId && firebaseUid) {
        void saveRoomStroke(roomId, firebaseUid, stroke).catch(() => {});
      }
    },
    [sendDrawingStroke, roomId, firebaseUid]
  );

  const handleDrawingUndo = useCallback(() => {
    sendDrawingUndo();
    if (roomId && firebaseUid && identity && cloudStrokes) {
      const myLastStroke = [...cloudStrokes].reverse().find((s) => s.author === identity);
      if (myLastStroke) {
        void deleteRoomStroke(roomId, myLastStroke.id).catch(() => {});
      }
    }
  }, [sendDrawingUndo, roomId, firebaseUid, identity, cloudStrokes]);

  const handleDrawingClear = useCallback(() => {
    sendDrawingClear();
    if (roomId && firebaseUid) {
      void clearRoomStrokes(roomId).catch(() => {});
    }
  }, [sendDrawingClear, roomId, firebaseUid]);

  const handleUpdateListenerNames = useCallback(
    (names: { SAKSHAM: string; HER: string }) => {
      sendUpdateListenerNames(names);
      if (roomId && firebaseUid) {
        void updatePermanentRoomSettings(roomId, { listenerNames: names }).catch(() => {});
        setPermanentRoom((prev) => (prev ? { ...prev, listenerNames: names } : prev));
      }
    },
    [sendUpdateListenerNames, roomId, firebaseUid]
  );

  const handleResetListenerNames = useCallback(() => {
    sendResetListenerNames();
    const defaults = { SAKSHAM: 'Him', HER: 'Her' };
    if (roomId && firebaseUid) {
      void updatePermanentRoomSettings(roomId, { listenerNames: defaults }).catch(() => {});
      setPermanentRoom((prev) => (prev ? { ...prev, listenerNames: defaults } : prev));
    }
  }, [sendResetListenerNames, roomId, firebaseUid]);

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
    firebaseUid,
    libraryVersion,
    likesVersion,
    voiceNotesVersion,
  });

  // Enrich cloud voice notes with their Firestore cover thumbnail locally (keeps WS messages tiny)
  const enrichedSessionState = useMemo(() => {
    const t = sessionState.track;
    if (t.sourceType !== 'voice' || t.albumArtUrl) return sessionState;
    const match = voiceNotes.find(
      (vn) =>
        vn.trackKey === t.trackKey ||
        vn.trackKey === t.id ||
        (t.voiceNoteId && vn.id === t.voiceNoteId)
    );
    if (!match?.albumArtUrl) return sessionState;
    return {
      ...sessionState,
      track: {
        ...t,
        albumArtUrl: match.albumArtUrl,
      },
    };
  }, [sessionState, voiceNotes]);

  const isController = enrichedSessionState.controller === identity;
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
    sessionState: enrichedSessionState,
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

  if (bootstrapping || !authReady) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#09090B] flex items-center justify-center text-white/62 text-[14px]">
        <div className="surface-card px-5 py-3 rounded-full">Opening your room…</div>
      </div>
    );
  }

  if (!roomSession || !identity) {
    return (
      <SetupModal
        firebaseUser={firebaseUser}
        savedRooms={savedRooms}
        loadingSavedRooms={loadingSavedRooms}
        onSignInGoogle={handleSignInGoogle}
        onSignOutGoogle={handleSignOutGoogle}
        onRejoinSavedRoom={handleRejoinSavedRoom}
        onComplete={handleSetupComplete}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#09090B] relative overflow-hidden">
      {/* In-app PWA update notification */}
      {swWaitingWorker && (
        <div className="fixed top-4 inset-x-4 z-50 max-w-[360px] mx-auto">
          <div className="lg-sheet rounded-full px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]">
            <span className="text-white">A newer version is ready</span>
            <button
              type="button"
              onClick={handleApplySwUpdate}
              className="px-3.5 py-1 rounded-full font-medium bg-white text-[#09090B] cursor-pointer"
            >
              Update
            </button>
          </div>
        </div>
      )}

      <PlayerView
        roomId={roomId}
        myIdentity={identity}
        connectionState={connectionState}
        sessionState={enrichedSessionState}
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
        drawingStrokes={effectiveDrawingStrokes}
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
        onSendDrawingStroke={handleSendDrawingStroke}
        onSendActiveStroke={sendActiveStroke}
        onSendDrawingCursor={sendDrawingCursor}
        onDrawingUndo={handleDrawingUndo}
        onDrawingClear={handleDrawingClear}
        incomingHeart={incomingHeart}
        onSendHeart={sendHeart}
        partnerHeartbeat={partnerHeartbeat}
        onSendHeartbeatStart={sendHeartbeatStart}
        onSendHeartbeatStop={sendHeartbeatStop}
        listenerNames={listenerNames}
        onUpdateListenerNames={handleUpdateListenerNames}
        onResetListenerNames={handleResetListenerNames}
        sharedNotes={effectiveSharedNotes}
        onSendSharedNote={handleSendSharedNote}
        onDeleteSharedNote={handleDeleteSharedNote}
        onClearSharedNotes={handleClearSharedNotes}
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
        roomId={roomId}
        roomCode={roomSession.roomCode}
        permanentRoom={permanentRoom}
        onPermanentRoomUpdated={(next) => {
          setPermanentRoom(next);
          setRoomSession((prev) => (prev ? { ...prev, roomCode: next.roomCode } : prev));
        }}
        myIdentity={identity}
        onResetSession={handleResetSession}
        listenerNames={listenerNames}
        onUpdateListenerNames={handleUpdateListenerNames}
        onResetListenerNames={handleResetListenerNames}
        keepScreenOn={keepScreenOn}
        onToggleKeepScreenOn={handleToggleKeepScreenOn}
        visualEffectsFull={visualEffectsFull}
        onToggleVisualEffectsFull={handleToggleVisualEffectsFull}
        uiScale={uiScale}
        onChangeUiScale={handleUiScaleChange}
      />
    </div>
  );
}
