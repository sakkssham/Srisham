/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import type { AlbumArtBackdropStyle } from '../../lib/album-art-backdrop.js';

interface AmbientArtBackdropProps {
  trackId: string;
  albumArtUrl?: string;
  backdrop: AlbumArtBackdropStyle;
  ambientAtmosphere: boolean;
  isPlaying: boolean;
  showWash?: boolean;
}

interface BackdropLayer {
  key: string;
  imageUrl: string;
  gradient: string;
}

/**
 * Quiet, restrained canvas backdrop:
 * - Solid near-black (#09090B) canvas everywhere
 * - On the Listen page only, shows a very soft, low-opacity album-art color wash
 *   that cross-fades calmly over 900ms when the song changes
 * - Zero film grain, zero neon glows, zero infinite drift animations
 */
export const AmbientArtBackdrop: React.FC<AmbientArtBackdropProps> = ({
  trackId,
  albumArtUrl,
  backdrop,
  ambientAtmosphere,
  showWash = true,
}) => {
  const normalizedUrl = (albumArtUrl || '').trim();
  const [currentLayer, setCurrentLayer] = useState<BackdropLayer>({
    key: `${trackId}-${normalizedUrl}`,
    imageUrl: normalizedUrl,
    gradient: backdrop.backdropGradient,
  });
  const [previousLayer, setPreviousLayer] = useState<BackdropLayer | null>(null);
  const [isFadingIn, setIsFadingIn] = useState<boolean>(false);

  useEffect(() => {
    const nextKey = `${trackId}-${normalizedUrl}`;
    if (nextKey === currentLayer.key) {
      if (backdrop.backdropGradient !== currentLayer.gradient) {
        setCurrentLayer((prev) => ({ ...prev, gradient: backdrop.backdropGradient }));
      }
      return;
    }

    setPreviousLayer(currentLayer);
    setCurrentLayer({
      key: nextKey,
      imageUrl: normalizedUrl,
      gradient: backdrop.backdropGradient,
    });
    setIsFadingIn(true);

    const frame = requestAnimationFrame(() => {
      setIsFadingIn(false);
    });
    const cleanupTimer = window.setTimeout(() => {
      setPreviousLayer(null);
    }, 950);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(cleanupTimer);
    };
  }, [trackId, normalizedUrl, backdrop.backdropGradient]);

  const washVisible = showWash && ambientAtmosphere;

  const renderWashLayer = (layer: BackdropLayer) => (
    <div
      className="absolute inset-[-8%]"
      style={{
        filter: 'blur(72px) saturate(118%)',
        transform: 'scale(1.16)',
      }}
    >
      {layer.imageUrl ? (
        <img
          src={layer.imageUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-30"
        />
      ) : (
        <div
          className="h-full w-full opacity-35"
          style={{ background: layer.gradient }}
        />
      )}
    </div>
  );

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#09090B]"
    >
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{ opacity: washVisible ? 1 : 0 }}
      >
        {previousLayer && (
          <div
            className="absolute inset-0 transition-opacity duration-[900ms] ease-out"
            style={{ opacity: isFadingIn ? 1 : 0 }}
          >
            {renderWashLayer(previousLayer)}
          </div>
        )}

        <div
          className="absolute inset-0 transition-opacity duration-[900ms] ease-out"
          style={{ opacity: isFadingIn ? 0 : 1 }}
        >
          {renderWashLayer(currentLayer)}
        </div>
      </div>

      {/* Calm dark scrim keeping #09090B dominance and high contrast */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 28%, rgba(9, 9, 11, 0.48) 0%, rgba(9, 9, 11, 0.86) 62%, #09090B 100%)',
        }}
      />
    </div>
  );
};
