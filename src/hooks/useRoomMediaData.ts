/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { TrackMetadata, UserIdentity } from '../lib/session-state.js';
import { ROMANTIC_55_PLAYLIST } from '../lib/romantic-playlist.js';
import { getCanonicalTrackKey } from '../lib/playlist-nav.js';
import { apiJson } from '../lib/api-client.js';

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
  libraryVersion: number;
  likesVersion: number;
  voiceNotesVersion: number;
}

const EMPTY_LIKES: RoomLikesState = {
  likes: [],
  bySlot: { SAKSHAM: [], HER: [] },
  both: [],
};

export function useRoomMediaData({
  roomId,
  myIdentity,
  libraryVersion,
  likesVersion,
  voiceNotesVersion,
}: UseRoomMediaDataProps) {
  const [addedTracks, setAddedTracks] = useState<RoomAddedTrack[]>([]);
  const [likesState, setLikesState] = useState<RoomLikesState>(EMPTY_LIKES);
  const [voiceNotes, setVoiceNotes] = useState<RoomVoiceNoteItem[]>([]);
  const [voiceStorageUsedBytes, setVoiceStorageUsedBytes] = useState<number>(0);
  const [voiceStorageLimitBytes, setVoiceStorageLimitBytes] = useState<number>(200 * 1024 * 1024);
  const [loadingLibrary, setLoadingLibrary] = useState<boolean>(false);
  const [loadingVoiceNotes, setLoadingVoiceNotes] = useState<boolean>(false);

  const refreshLibrary = useCallback(async () => {
    if (!roomId) return;
    setLoadingLibrary(true);
    try {
      const { ok, data } = await apiJson<{ addedTracks: RoomAddedTrack[] }>('/api/library/playlist');
      if (ok && data && Array.isArray(data.addedTracks)) {
        setAddedTracks(data.addedTracks);
      }
    } finally {
      setLoadingLibrary(false);
    }
  }, [roomId]);

  const refreshLikes = useCallback(async () => {
    if (!roomId) return;
    const { ok, data } = await apiJson<RoomLikesState>('/api/likes');
    if (ok && data && data.bySlot) {
      setLikesState(data);
    }
  }, [roomId]);

  const refreshVoiceNotes = useCallback(async () => {
    if (!roomId) return;
    setLoadingVoiceNotes(true);
    try {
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
  }, [roomId]);

  useEffect(() => {
    if (!roomId) {
      setAddedTracks([]);
      setLikesState(EMPTY_LIKES);
      setVoiceNotes([]);
      return;
    }
    void refreshLibrary();
  }, [roomId, libraryVersion, refreshLibrary]);

  useEffect(() => {
    if (!roomId) return;
    void refreshLikes();
  }, [roomId, likesVersion, refreshLikes]);

  useEffect(() => {
    if (!roomId) return;
    void refreshVoiceNotes();
  }, [roomId, voiceNotesVersion, refreshVoiceNotes]);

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

      if (currentlyLiked) {
        const { ok, data } = await apiJson<RoomLikesState>(
          `/api/likes/${encodeURIComponent(trackKey)}`,
          { method: 'DELETE' }
        );
        if (ok && data && data.bySlot) {
          setLikesState(data);
        }
        return false;
      }

      const { ok, data } = await apiJson<RoomLikesState>('/api/likes', {
        method: 'POST',
        body: JSON.stringify({
          trackKey,
          title: track.title,
          artist: track.artist,
          durationMs: track.durationMs || 180000,
          albumArtUrl: track.albumArtUrl || '',
        }),
      });
      if (ok && data && data.bySlot) {
        setLikesState(data);
      }
      return true;
    },
    [roomId, myIdentity, myLikedKeySet]
  );

  const removeAddedTrack = useCallback(
    async (trackKey: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await apiJson(`/api/library/added/${encodeURIComponent(trackKey)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setAddedTracks((prev) => prev.filter((t) => t.trackKey !== trackKey));
      }
      return { ok: res.ok, error: res.error };
    },
    []
  );

  const deleteVoiceNote = useCallback(
    async (voiceNoteId: string): Promise<{ ok: boolean; error?: string }> => {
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
    []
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
