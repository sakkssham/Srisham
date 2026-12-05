/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TrackMetadata } from './session-state.js';
import { ROMANTIC_55_PLAYLIST } from './romantic-playlist.js';
import { CURATED_MUSIC_LIBRARY } from './music-library.js';

export interface AdjacentTracks {
  prevTrack: TrackMetadata;
  nextTrack: TrackMetadata;
}

export function getCanonicalTrackKey(track: {
  id: string;
  trackKey?: string;
  sourceType?: string;
  spotifyUri?: string;
}): string {
  if (track.trackKey && track.trackKey.includes(':')) return track.trackKey;
  if (
    track.id.startsWith('voice:') ||
    track.id.startsWith('jiosaavn:') ||
    track.id.startsWith('builtin:') ||
    track.id.startsWith('url:') ||
    track.id.startsWith('spotify:')
  ) {
    return track.id;
  }
  if (track.sourceType === 'spotify' && track.spotifyUri) {
    return `spotify:${track.spotifyUri}`;
  }
  return `builtin:${track.id}`;
}

/**
 * Resolves the previous and next tracks relative to the currently playing track ID.
 * Checks the active playlist (merged built-in + room-added tracks, or Curated Chill Library)
 * and wraps seamlessly around both ends so swiping the album cover always glides smoothly.
 */
export function resolveAdjacentTracks(
  currentTrackId: string,
  customPlaylist?: TrackMetadata[]
): AdjacentTracks {
  const list = customPlaylist && customPlaylist.length > 0 ? customPlaylist : ROMANTIC_55_PLAYLIST;
  const idx = list.findIndex((t) => t.id === currentTrackId || t.trackKey === currentTrackId);
  if (idx !== -1) {
    const len = list.length;
    return {
      prevTrack: list[(idx - 1 + len) % len],
      nextTrack: list[(idx + 1) % len],
    };
  }

  const curatedIdx = CURATED_MUSIC_LIBRARY.findIndex((t) => t.id === currentTrackId);
  if (curatedIdx !== -1) {
    const len = CURATED_MUSIC_LIBRARY.length;
    return {
      prevTrack: CURATED_MUSIC_LIBRARY[(curatedIdx - 1 + len) % len],
      nextTrack: CURATED_MUSIC_LIBRARY[(curatedIdx + 1) % len],
    };
  }

  // Fallback for custom URL / Spotify / Voice Note tracks: browse into the main playlist
  return {
    prevTrack: list[list.length - 1],
    nextTrack: list[0],
  };
}
