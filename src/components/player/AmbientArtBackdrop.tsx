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
}

interface BackdropLayer {
  key: string;
  imageUrl: string;
  gradient: string;
}

/**
 * Full-bleed atmospheric backdrop:
 * - Heavily blurred, oversized, slowly drifting copy of the current album art
 * - Crossfades smoothly over 800ms whenever the song changes
 * - Darkened ~70% with a soft radial vignette and ultra-faint film grain overlay
 * - UI always stays the clear hero
 */
export const AmbientArtBackdrop: React.FC<AmbientArtBackdropProps> = ({
  trackId,
  albumArtUrl,
  backdrop,
  ambientAtmosphere,
  isPlaying,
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
    }, 850);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(cleanupTimer);
    };
  }, [trackId, normalizedUrl, backdrop.backdropGradient]);

  const blurPx = ambientAtmosphere
    ? Math.max(42, Math.min(72, backdrop.blurIntensityPx))
    : 40;
  const satPercent = ambientAtmosphere
    ? Math.max(105, Math.min(148, Math.round(backdrop.saturationPercent * 0.72)))
    : 105;

  const renderLayerVisual = (layer: BackdropLayer, animateDrift: boolean) => (
    <div
      className={`absolute inset-[-12%] ${animateDrift && ambientAtmosphere ? 'ambient-drift' : ''}`}
      style={{
        filter: `blur(${blurPx}px) saturate(${satPercent}%)`,
        transform: animateDrift && ambientAtmosphere ? undefined : 'scale(1.32)',
      }}
    >
      {layer.imageUrl ? (
        <img
          src={layer.imageUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-55"
        />
      ) : (
        <div
          className="w-full h-full opacity-90"
          style={{ background: layer.gradient }}
        />
      )}
    </div>
  );

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden bg-[#050506] z-0"
    >
      {/* Outgoing layer during 800ms crossfade */}
      {previousLayer && (
        <div
          className="absolute inset-0 transition-opacity duration-[800ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ opacity: isFadingIn ? 1 : 0 }}
        >
          {renderLayerVisual(previousLayer, false)}
        </div>
      )}

      {/* Active layer */}
      <div
        className="absolute inset-0 transition-opacity duration-[800ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{ opacity: isFadingIn ? 0 : 1 }}
      >
        {renderLayerVisual(currentLayer, isPlaying || ambientAtmosphere)}
      </div>

      {/* Soft low-saturation accent atmospheric glow behind hero */}
      <div
        className="absolute inset-0 transition-opacity duration-[800ms] ease-out"
        style={{
          background:
            'radial-gradient(65% 48% at 50% 34%, var(--glow) 0%, transparent 74%)',
          opacity: ambientAtmosphere ? 0.55 : 0.28,
        }}
      />

      {/* ~70% Darkness Scrim + Edge Vignette so UI stays the calm hero */}
      <div
        className="absolute inset-0"
        style={{
          background: `
            radial-gradient(ellipse at 50% 42%, rgba(5, 5, 6, 0.54) 0%, rgba(5, 5, 6, 0.78) 64%, rgba(5, 5, 6, 0.94) 100%)
          `,
        }}
      />

      {/* Ultra-Faint Film Grain Texture */}
      <div className="absolute inset-0 film-grain-overlay opacity-[0.04]" />
    </div>
  );
};
