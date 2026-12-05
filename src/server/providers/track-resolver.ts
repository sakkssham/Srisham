/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ROMANTIC_55_PLAYLIST } from '../../lib/romantic-playlist.js';
import { CURATED_MUSIC_LIBRARY } from '../../lib/music-library.js';
import { DEFAULT_TEST_TRACK, TrackMetadata } from '../../lib/session-state.js';
import { signMediaToken } from '../security/crypto.js';
import type { Storage, VoiceNoteRecord } from '../storage/types.js';
import { jioSaavnProvider } from './jiosaavn-provider.js';

export const BUILTIN_TRACKS_MAP = new Map<string, TrackMetadata>([
  ...ROMANTIC_55_PLAYLIST.map((t) => [t.id, t] as const),
  ...CURATED_MUSIC_LIBRARY.map((t) => [t.id, t] as const),
  [DEFAULT_TEST_TRACK.id, DEFAULT_TEST_TRACK],
  [
    'test-tone-1',
    {
      id: 'test-tone-1',
      title: 'SyncTwo Calibrated Reference (1s Click)',
      artist: 'Test source — not music',
      durationMs: 60000,
      sourceType: 'test',
      audioUrl: '/api/test-tone.wav',
      albumArtUrl: '',
    },
  ],
]);

export function computeTrackKey(track: {
  id: string;
  trackKey?: string;
  sourceType?: string;
  spotifyUri?: string;
}): string {
  if (track.trackKey && track.trackKey.includes(':')) return track.trackKey;
  if (track.id.startsWith('voice:') || track.id.startsWith('jiosaavn:') || track.id.startsWith('builtin:') || track.id.startsWith('url:') || track.id.startsWith('spotify:')) {
    return track.id;
  }
  if (track.sourceType === 'spotify' && track.spotifyUri) {
    return `spotify:${track.spotifyUri}`;
  }
  if (BUILTIN_TRACKS_MAP.has(track.id)) {
    return `builtin:${track.id}`;
  }
  return `builtin:${track.id}`;
}

function tokenizeTitle(input: string): Set<string> {
  return new Set(
    input
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2)
  );
}

export function titleSimilarity(a: string, b: string): number {
  const setA = tokenizeTitle(a);
  const setB = tokenizeTitle(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersect = 0;
  for (const w of setA) {
    if (setB.has(w)) intersect++;
  }
  return intersect / Math.max(setA.size, setB.size);
}

export function voiceNoteToTrackMetadata(roomId: string, vn: VoiceNoteRecord): TrackMetadata {
  const audioToken = signMediaToken(roomId, vn.audioMediaId);
  const audioUrl = `/api/media/${encodeURIComponent(vn.audioMediaId)}?token=${encodeURIComponent(audioToken)}`;
  let albumArtUrl = '';
  if (vn.coverMediaId) {
    const coverToken = signMediaToken(roomId, vn.coverMediaId);
    albumArtUrl = `/api/media/${encodeURIComponent(vn.coverMediaId)}?token=${encodeURIComponent(coverToken)}`;
  }

  return {
    id: vn.trackKey,
    trackKey: vn.trackKey,
    title: vn.title,
    artist: vn.credit,
    durationMs: vn.durationMs,
    sourceType: 'voice',
    audioUrl,
    albumArtUrl,
    genre: 'Voice Note',
    isVoiceNote: true,
    voiceNoteId: vn.id,
  };
}

/**
 * Resolves a track strictly by server-side `trackKey` (never trusting raw client URLs).
 * Supports `builtin:<id>`, `jiosaavn:<id>`, `voice:<id>`, `url:<id>`, and `spotify:<uri>`.
 */
export async function resolveTrackByKey(
  storage: Storage,
  roomId: string,
  trackKey: string,
  options: { forceRefresh?: boolean; allowHeal?: boolean } = {}
): Promise<TrackMetadata | null> {
  const trimmed = trackKey.trim();
  const colonIdx = trimmed.indexOf(':');
  const prefix = colonIdx > 0 ? trimmed.slice(0, colonIdx) : 'builtin';
  const rawId = colonIdx > 0 ? trimmed.slice(colonIdx + 1) : trimmed;

  // 1. Voice notes (room-scoped)
  if (prefix === 'voice') {
    const vn = storage.getVoiceNoteById(roomId, rawId);
    if (!vn) return null;
    return voiceNoteToTrackMetadata(roomId, vn);
  }

  // 2. Room added tracks (url:* or jiosaavn:*)
  const added = storage.getAddedTrackByKey(roomId, trimmed);
  if (added) {
    if (added.provider === 'jiosaavn' && added.externalId && options.forceRefresh) {
      try {
        const refreshed = await jioSaavnProvider.resolveStream(added.externalId, true);
        if (refreshed?.audioUrl) {
          storage.addLibraryTrack({
            ...added,
            audioUrl: refreshed.audioUrl,
            albumArtUrl: refreshed.albumArtUrl || added.albumArtUrl,
          });
          return {
            id: added.trackKey,
            trackKey: added.trackKey,
            title: added.title,
            artist: added.artist,
            durationMs: added.durationMs,
            albumArtUrl: refreshed.albumArtUrl || added.albumArtUrl,
            sourceType: 'stream',
            audioUrl: refreshed.audioUrl,
            genre: added.genre,
            isAdded: true,
          };
        }
      } catch {
        // Fall through to cached URL
      }
    }
    return {
      id: added.trackKey,
      trackKey: added.trackKey,
      title: added.title,
      artist: added.artist,
      durationMs: added.durationMs,
      albumArtUrl: added.albumArtUrl,
      sourceType: 'stream',
      audioUrl: added.audioUrl,
      genre: added.genre,
      isAdded: true,
    };
  }

  // 3. Direct JioSaavn search play without adding to playlist
  if (prefix === 'jiosaavn' && rawId) {
    try {
      const resolved = await jioSaavnProvider.resolveStream(rawId, Boolean(options.forceRefresh));
      if (!resolved) return null;
      return {
        id: `jiosaavn:${resolved.externalId}`,
        trackKey: `jiosaavn:${resolved.externalId}`,
        title: resolved.title,
        artist: resolved.artist,
        durationMs: resolved.durationMs,
        albumArtUrl: resolved.albumArtUrl,
        sourceType: 'stream',
        audioUrl: resolved.audioUrl,
        genre: 'Search',
      };
    } catch {
      return null;
    }
  }

  // 4. Built-in tracks (with cached self-healing if link broke)
  if (prefix === 'builtin') {
    const builtin = BUILTIN_TRACKS_MAP.get(rawId);
    if (!builtin) return null;

    const cachedHeal = storage.getTrackHeal(builtin.id);
    if (cachedHeal && !options.forceRefresh) {
      return {
        ...builtin,
        trackKey: `builtin:${builtin.id}`,
        audioUrl: cachedHeal.audioUrl,
        albumArtUrl: builtin.albumArtUrl || cachedHeal.albumArtUrl,
      };
    }

    if (options.allowHeal && jioSaavnProvider.isEnabled() && builtin.sourceType === 'stream') {
      try {
        const candidates = await jioSaavnProvider.search(`${builtin.title} ${builtin.artist}`, 6);
        const match = candidates.find((c) => {
          const sim = titleSimilarity(builtin.title, c.title);
          const durationDiff = Math.abs(c.durationMs - builtin.durationMs);
          return sim >= 0.45 && durationDiff <= 15_000;
        });
        if (match) {
          let healedAudioUrl = match.audioUrl;
          let healedArtUrl = match.albumArtUrl;
          if (!healedAudioUrl) {
            const resolved = await jioSaavnProvider.resolveStream(match.externalId);
            healedAudioUrl = resolved?.audioUrl;
            healedArtUrl = healedArtUrl || resolved?.albumArtUrl || '';
          }
          if (healedAudioUrl) {
            storage.saveTrackHeal({
              builtinTrackId: builtin.id,
              provider: 'jiosaavn',
              externalId: match.externalId,
              audioUrl: healedAudioUrl,
              albumArtUrl: healedArtUrl || builtin.albumArtUrl || '',
              durationMs: match.durationMs,
              healedAt: Date.now(),
            });
            return {
              ...builtin,
              trackKey: `builtin:${builtin.id}`,
              audioUrl: healedAudioUrl,
              albumArtUrl: builtin.albumArtUrl || healedArtUrl,
            };
          }
        }
      } catch {
        // Provider down; return original built-in track
      }
    }

    return {
      ...builtin,
      trackKey: `builtin:${builtin.id}`,
    };
  }

  return null;
}

/**
 * Returns the room's full ordered playlist (83 built-in tracks + room's added tracks).
 */
export function getRoomPlaylist(storage: Storage, roomId: string): TrackMetadata[] {
  const builtin = ROMANTIC_55_PLAYLIST.map((t) => {
    const healed = storage.getTrackHeal(t.id);
    return {
      ...t,
      trackKey: `builtin:${t.id}`,
      audioUrl: healed?.audioUrl || t.audioUrl,
      albumArtUrl: t.albumArtUrl || healed?.albumArtUrl || '',
    };
  });

  const added = storage.listAddedTracks(roomId).map<TrackMetadata>((a) => ({
    id: a.trackKey,
    trackKey: a.trackKey,
    title: a.title,
    artist: a.artist,
    durationMs: a.durationMs,
    albumArtUrl: a.albumArtUrl,
    sourceType: 'stream',
    audioUrl: a.audioUrl,
    genre: a.genre,
    isAdded: true,
  }));

  return [...builtin, ...added];
}

/**
 * Picks the next track in the room playlist respecting repeat and shuffle mode.
 */
export function pickNextTrackInRoom(
  storage: Storage,
  roomId: string,
  currentTrackId: string,
  mode: { shuffle: boolean; repeat: 'off' | 'all' | 'one' },
  direction: 1 | -1 = 1
): TrackMetadata {
  const playlist = getRoomPlaylist(storage, roomId);
  if (playlist.length === 0) return DEFAULT_TEST_TRACK;

  const idx = playlist.findIndex((t) => t.id === currentTrackId || t.trackKey === currentTrackId);
  if (mode.repeat === 'one' && idx !== -1) {
    return playlist[idx];
  }
  if (mode.shuffle && playlist.length > 1) {
    let randIdx = Math.floor(Math.random() * playlist.length);
    if (randIdx === idx) randIdx = (idx + 1) % playlist.length;
    return playlist[randIdx];
  }
  if (idx === -1) return playlist[0];
  const nextIdx = (idx + direction + playlist.length) % playlist.length;
  return playlist[nextIdx];
}
