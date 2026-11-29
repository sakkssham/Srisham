/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from 'react';
import { TrackMetadata } from '../lib/session-state.js';
import {
  AlbumArtBackdropStyle,
  applyAmbientAtmosphereModulation,
  deriveDeterministicPalette,
  extractAlbumArtPaletteAsync,
} from '../lib/album-art-backdrop.js';
import { deriveTrackMood } from '../lib/track-mood.js';

export function useAlbumArtBackdrop(
  track?: Partial<TrackMetadata> | null,
  ambientAtmosphere: boolean = true
): AlbumArtBackdropStyle {
  const initialPalette = useMemo(() => {
    return deriveDeterministicPalette(track);
  }, [track?.id, track?.albumArtUrl, track?.title, track?.artist, track?.genre]);

  const [baseBackdropStyle, setBaseBackdropStyle] = useState<AlbumArtBackdropStyle>(initialPalette);

  useEffect(() => {
    const syncPalette = deriveDeterministicPalette(track);
    setBaseBackdropStyle(syncPalette);

    if (!track?.albumArtUrl || track.albumArtUrl.trim() === '') {
      return;
    }

    let isCurrent = true;
    extractAlbumArtPaletteAsync(track.albumArtUrl, track).then((extracted) => {
      if (isCurrent) {
        setBaseBackdropStyle(extracted);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [track?.id, track?.albumArtUrl, track?.title, track?.artist, track?.genre]);

  const resolvedBackdrop = useMemo(() => {
    const trackMood = deriveTrackMood(track).id;
    return applyAmbientAtmosphereModulation(baseBackdropStyle, trackMood, ambientAtmosphere);
  }, [baseBackdropStyle, track?.title, track?.artist, track?.genre, ambientAtmosphere]);

  // Sync dynamic CSS variables to :root and update browser theme-color meta tag
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    for (const [key, value] of Object.entries(resolvedBackdrop.cssVariables)) {
      root.style.setProperty(key, value);
    }

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta && resolvedBackdrop.themeMetaColor) {
      themeMeta.setAttribute('content', resolvedBackdrop.themeMetaColor);
    }
  }, [resolvedBackdrop]);

  return resolvedBackdrop;
}
