/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import type { TrackMetadata, UserIdentity } from '../lib/session-state.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import { getCanonicalTrackKey } from '../lib/playlist-nav.js';
import { apiJson } from '../lib/api-client.js';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.js';
import {
  buildLikesStateFromRows,
  deleteRoomAddedTrack,
  deleteRoomLike,
  deleteRoomVoiceNote,
  loadRoomAddedTracks,
  loadRoomLikes,
  loadRoomVoiceNotes,
  saveRoomLike,
} from '../lib/firestore-rooms.js';

export interface RoomAddedTrack extends TrackMetadata {
  trackKey: string;
  provider: 'jiosaavn' | 'url';
  externalId: string | null;
  isAdded: true;
  addedBy: UserIdentity;
  addedAt: number;
}

export interface RoomLikeRecord {
  roomId: string;
  slot: UserIdentity;
  trackKey: string;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl: string;
  likedAt: number;
}

export interface RoomMutualLike {
  trackKey: string;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl: string;
  likedBy: UserIdentity[];
  latestLikedAt: number;
}

export interface RoomLikesState {
  likes: RoomLikeRecord[];
  bySlot: Record<UserIdentity, RoomLikeRecord[]>;
  both: RoomMutualLike[];
}

export interface RoomVoiceNoteItem {
  id: string;
  trackKey: string;
  title: string;
  credit: string;
  creditMode: 'SAKSHAM' | 'HER' | 'BOTH' | 'CUSTOM';
  uploadedBy: UserIdentity;
  durationMs: number;
  audioSizeBytes: number;
  coverSizeBytes: number;
  transcoded: boolean;
  createdAt: number;
  audioUrl?: string;
  albumArtUrl?: string;
  track: TrackMetadata;
}

interface UseRoomMediaDataProps {
  roomId: string | null;
  myIdentity: UserIdentity | null;
  firebaseUid: string | null;
  libraryVersion: number;
  likesVersion: number;
  voiceNotesVersion: number;
}

const EMPTY_LIKES: RoomLikesState = {
  likes: [],
  bySlot: { SAKSHAM: [], HER: [] },
  both: [],
};

const CLOUD_VOICE_LIMIT_BYTES = 100 * 1024 * 1024;

export function useRoomMediaData({
  roomId,
  myIdentity,
  firebaseUid,
  libraryVersion,
  likesVersion,
  voiceNotesVersion,
}: UseRoomMediaDataProps) {
  const [addedTracks, setAddedTracks] = useState<RoomAddedTrack[]>([]);
  const [likesState, setLikesState] = useState<RoomLikesState>(EMPTY_LIKES);
  const [voiceNotes, setVoiceNotes] = useState<RoomVoiceNoteItem[]>([]);
  const [voiceStorageUsedBytes, setVoiceStorageUsedBytes] = useState<number>(0);
  const [voiceStorageLimitBytes, setVoiceStorageLimitBytes] = useState<number>(CLOUD_VOICE_LIMIT_BYTES);
  const [loadingLibrary, setLoadingLibrary] = useState<boolean>(false);
  const [loadingVoiceNotes, setLoadingVoiceNotes] = useState<boolean>(false);

  const useCloud = Boolean(roomId && firebaseUid);

  const refreshLibrary = useCallback(async () => {
    if (!roomId) return;
    setLoadingLibrary(true);
    try {
      if (firebaseUid) {
        const tracks = await loadRoomAddedTracks(roomId);
        setAddedTracks(tracks);
        return;
      }
      const { ok, data } = await apiJson<{ addedTracks: RoomAddedTrack[] }>('/api/library/playlist');
      if (ok && data && Array.isArray(data.addedTracks)) {
        setAddedTracks(data.addedTracks);
      }
    } finally {
      setLoadingLibrary(false);
    }
  }, [roomId, firebaseUid]);

  const refreshLikes = useCallback(async () => {
    if (!roomId) return;
    if (firebaseUid) {
      const state = await loadRoomLikes(roomId);
      setLikesState(state);
      return;
    }
    const { ok, data } = await apiJson<RoomLikesState>('/api/likes');
    if (ok && data && data.bySlot) {
      setLikesState(data);
    }
  }, [roomId, firebaseUid]);

  const refreshVoiceNotes = useCallback(async () => {
    if (!roomId) return;
    setLoadingVoiceNotes(true);
    try {
      if (firebaseUid) {
        const res = await loadRoomVoiceNotes(roomId);
        setVoiceNotes(res.voiceNotes);
        setVoiceStorageUsedBytes(res.storageUsedBytes);
        setVoiceStorageLimitBytes(CLOUD_VOICE_LIMIT_BYTES);
        return;
      }
      const { ok, data } = await apiJson<{
        voiceNotes: RoomVoiceNoteItem[];
        storageUsedBytes: number;
        storageLimitBytes: number;
      }>('/api/voice');
      if (ok && data && Array.isArray(data.voiceNotes)) {
        setVoiceNotes(data.voiceNotes);
        setVoiceStorageUsedBytes(data.storageUsedBytes || 0);
        setVoiceStorageLimitBytes(data.storageLimitBytes || 200 * 1024 * 1024);
      }
    } finally {
      setLoadingVoiceNotes(false);
    }
  }, [roomId, firebaseUid]);

  // Live Firestore subscriptions when signed into Firebase so partner updates appear instantly and persist forever
  useEffect(() => {
    if (!roomId) {
      setAddedTracks([]);
      setLikesState(EMPTY_LIKES);
      setVoiceNotes([]);
      setVoiceStorageUsedBytes(0);
      return;
    }

    if (!useCloud) {
      void refreshLibrary();
      return;
    }

    setLoadingLibrary(true);
    const addedPath = `rooms/${roomId}/addedTracks`;
    const addedQ = query(collection(db, 'rooms', roomId, 'addedTracks'), limit(150));
    const unsubAdded = onSnapshot(
      addedQ,
      (snap) => {
        const items: RoomAddedTrack[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.trackKey),
            trackKey: String(d.trackKey),
            provider: d.provider === 'url' ? 'url' : 'jiosaavn',
            externalId: d.externalId ? String(d.externalId) : null,
            title: String(d.title || 'Untitled'),
            artist: String(d.artist || 'Unknown'),
            durationMs: Number(d.durationMs || 180000),
            albumArtUrl: String(d.albumArtUrl || ''),
            sourceType: 'stream' as const,
            audioUrl: String(d.audioUrl || ''),
            genre: String(d.genre || 'Added'),
            isAdded: true as const,
            addedBy: d.addedBy === 'HER' ? 'HER' : 'SAKSHAM',
            addedAt: Date.now(),
          };
        });
        setAddedTracks(items);
        setLoadingLibrary(false);
      },
      (error) => {
        setLoadingLibrary(false);
        handleFirestoreError(error, OperationType.LIST, addedPath);
      }
    );

    const likesPath = `rooms/${roomId}/likes`;
    const likesQ = query(collection(db, 'rooms', roomId, 'likes'), limit(300));
    const unsubLikes = onSnapshot(
      likesQ,
      (snap) => {
        const rows: RoomLikeRecord[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              roomId,
              slot: (d.slot === 'HER' ? 'HER' : 'SAKSHAM') as UserIdentity,
              trackKey: String(d.trackKey || ''),
              title: String(d.title || ''),
              artist: String(d.artist || ''),
              durationMs: Number(d.durationMs || 180000),
              albumArtUrl: String(d.albumArtUrl || ''),
              likedAt: Number(d.likedAt || Date.now()),
            };
          })
          .sort((a, b) => b.likedAt - a.likedAt);
        setLikesState(buildLikesStateFromRows(rows));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, likesPath);
      }
    );

    setLoadingVoiceNotes(true);
    const voicePath = `rooms/${roomId}/voiceNotes`;
    const voiceQ = query(
      collection(db, 'rooms', roomId, 'voiceNotes'),
      orderBy('createdAtMs', 'desc'),
      limit(100)
    );
    const unsubVoice = onSnapshot(
      voiceQ,
      (snap) => {
        let totalBytes = 0;
        const items: RoomVoiceNoteItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const id = String(d.id || docSnap.id);
          const trackKey = String(d.trackKey || `voice:${id}`);
          const title = String(d.title || 'Voice Note');
          const credit = String(d.credit || 'Voice Note');
          const uploadedBy: UserIdentity = d.uploadedBy === 'HER' ? 'HER' : 'SAKSHAM';
          const durationMs = Number(d.durationMs || 1000);
          const audioSizeBytes = Number(d.audioSizeBytes || 0);
          const coverDataUrl = String(d.coverDataUrl || '');
          const createdAt = Number(d.createdAtMs || Date.now());
          const audioUrl = `firestore-voice://${roomId}/${id}`;
          totalBytes += audioSizeBytes;

          const track: TrackMetadata = {
            id: trackKey,
            trackKey,
            title,
            artist: credit,
            durationMs,
            albumArtUrl: coverDataUrl || '',
            sourceType: 'voice',
            audioUrl,
            genre: 'Voice Note',
            isVoiceNote: true,
            voiceNoteId: id,
          };

          return {
            id,
            trackKey,
            title,
            credit,
            creditMode:
              d.creditMode === 'HER' || d.creditMode === 'BOTH' || d.creditMode === 'CUSTOM'
                ? d.creditMode
                : 'SAKSHAM',
            uploadedBy,
            durationMs,
            audioSizeBytes,
            coverSizeBytes: coverDataUrl.length,
            transcoded: false,
            createdAt,
            audioUrl,
            albumArtUrl: coverDataUrl || undefined,
            track,
          };
        });
        setVoiceNotes(items);
        setVoiceStorageUsedBytes(totalBytes);
        setVoiceStorageLimitBytes(CLOUD_VOICE_LIMIT_BYTES);
        setLoadingVoiceNotes(false);
      },
      (error) => {
        setLoadingVoiceNotes(false);
        handleFirestoreError(error, OperationType.LIST, voicePath);
      }
    );

    return () => {
      unsubAdded();
      unsubLikes();
      unsubVoice();
    };
  }, [roomId, useCloud, refreshLibrary]);

  // Legacy non-cloud fallback refreshes when server bumps versions
  useEffect(() => {
    if (!roomId || useCloud) return;
    void refreshLibrary();
  }, [roomId, useCloud, libraryVersion, refreshLibrary]);

  useEffect(() => {
    if (!roomId || useCloud) return;
    void refreshLikes();
  }, [roomId, useCloud, likesVersion, refreshLikes]);

  useEffect(() => {
    if (!roomId || useCloud) return;
    void refreshVoiceNotes();
  }, [roomId, useCloud, voiceNotesVersion, refreshVoiceNotes]);

  const fullPlaylist = useMemo<TrackMetadata[]>(() => {
    return [...ROMANTIC_55_PLAYLIST, ...addedTracks];
  }, [addedTracks]);

  const addedTrackKeySet = useMemo(() => {
    return new Set(addedTracks.map((t) => t.trackKey));
  }, [addedTracks]);

  const myLikedKeySet = useMemo(() => {
    if (!myIdentity) return new Set<string>();
    return new Set((likesState.bySlot[myIdentity] || []).map((l) => l.trackKey));
  }, [likesState.bySlot, myIdentity]);

  const partnerLikedKeySet = useMemo(() => {
    if (!myIdentity) return new Set<string>();
    const partner: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
    return new Set((likesState.bySlot[partner] || []).map((l) => l.trackKey));
  }, [likesState.bySlot, myIdentity]);

  const isLikedByMe = useCallback(
    (track: { id: string; trackKey?: string; sourceType?: string; spotifyUri?: string }) => {
      const key = getCanonicalTrackKey(track);
      return myLikedKeySet.has(key);
    },
    [myLikedKeySet]
  );

  const isLikedByPartner = useCallback(
    (track: { id: string; trackKey?: string; sourceType?: string; spotifyUri?: string }) => {
      const key = getCanonicalTrackKey(track);
      return partnerLikedKeySet.has(key);
    },
    [partnerLikedKeySet]
  );

  const toggleLike = useCallback(
    async (track: TrackMetadata): Promise<boolean> => {
      if (!roomId || !myIdentity) return false;
      const trackKey = getCanonicalTrackKey(track);
      const currentlyLiked = myLikedKeySet.has(trackKey);
      const uid = firebaseUid || auth.currentUser?.uid || null;

      if (currentlyLiked) {
        if (uid) {
          await deleteRoomLike(roomId, myIdentity, trackKey);
        }
        void apiJson(`/api/likes/${encodeURIComponent(trackKey)}`, { method: 'DELETE' }).catch(() => {});
        return false;
      }

      if (uid) {
        await saveRoomLike(roomId, uid, myIdentity, track, trackKey);
      }
      void apiJson('/api/likes', {
        method: 'POST',
        body: JSON.stringify({
          trackKey,
          title: track.title,
          artist: track.artist,
          durationMs: track.durationMs || 180000,
          albumArtUrl: track.albumArtUrl || '',
        }),
      }).catch(() => {});
      return true;
    },
    [roomId, myIdentity, firebaseUid, myLikedKeySet]
  );

  const removeAddedTrack = useCallback(
    async (trackKey: string): Promise<{ ok: boolean; error?: string }> => {
      if (roomId && (firebaseUid || auth.currentUser?.uid)) {
        try {
          await deleteRoomAddedTrack(roomId, trackKey);
          void apiJson(`/api/library/added/${encodeURIComponent(trackKey)}`, { method: 'DELETE' }).catch(() => {});
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Could not remove track' };
        }
      }
      const res = await apiJson(`/api/library/added/${encodeURIComponent(trackKey)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setAddedTracks((prev) => prev.filter((t) => t.trackKey !== trackKey));
      }
      return { ok: res.ok, error: res.error };
    },
    [roomId, firebaseUid]
  );

  const deleteVoiceNote = useCallback(
    async (voiceNoteId: string): Promise<{ ok: boolean; error?: string }> => {
      if (roomId && (firebaseUid || auth.currentUser?.uid)) {
        try {
          await deleteRoomVoiceNote(roomId, voiceNoteId);
          void apiJson(`/api/voice/${encodeURIComponent(voiceNoteId)}`, { method: 'DELETE' }).catch(() => {});
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Could not delete voice note' };
        }
      }
      const res = await apiJson<{ storageUsedBytes?: number }>(
        `/api/voice/${encodeURIComponent(voiceNoteId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setVoiceNotes((prev) => prev.filter((v) => v.id !== voiceNoteId));
        if (typeof res.data?.storageUsedBytes === 'number') {
          setVoiceStorageUsedBytes(res.data.storageUsedBytes);
        }
      }
      return { ok: res.ok, error: res.error };
    },
    [roomId, firebaseUid]
  );

  return {
    addedTracks,
    fullPlaylist,
    addedTrackKeySet,
    likesState,
    voiceNotes,
    voiceStorageUsedBytes,
    voiceStorageLimitBytes,
    loadingLibrary,
    loadingVoiceNotes,
    isLikedByMe,
    isLikedByPartner,
    toggleLike,
    refreshLibrary,
    refreshLikes,
    refreshVoiceNotes,
    removeAddedTrack,
    deleteVoiceNote,
  };
}
