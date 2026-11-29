/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Music } from 'lucide-react';

interface ArtworkIllustrationProps {
  albumArtUrl?: string;
  title: string;
  artist: string;
  className?: string;
}

/**
 * Resilient album artwork renderer.
 * When a cover image is absent or fails to load, renders a calm dark glass square
 * with a soft album-accent gradient and a single thin music-note icon (never a broken image).
 */
export const ArtworkIllustration: React.FC<ArtworkIllustrationProps> = ({
  albumArtUrl,
  title,
  artist,
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [albumArtUrl]);

  const hasValidUrl = Boolean(albumArtUrl && albumArtUrl.trim() !== '');

  if (hasValidUrl && !imgError && albumArtUrl) {
    return (
      <div className={`w-full h-full overflow-hidden select-none relative bg-[#0a0a0c] ${className}`}>
        <img
          src={albumArtUrl}
          alt={`${title} by ${artist}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover block select-none pointer-events-none"
        />
      </div>
    );
  }

  return (
    <div
      aria-label={`${title} by ${artist}`}
      className={`w-full h-full overflow-hidden select-none relative flex items-center justify-center bg-[#0a0a0c] ${className}`}
      style={{
        backgroundImage: `
          radial-gradient(circle at 28% 24%, var(--accent-soft, rgba(216, 167, 167, 0.22)) 0%, transparent 62%),
          radial-gradient(circle at 78% 78%, rgba(255, 255, 255, 0.05) 0%, transparent 56%),
          linear-gradient(155deg, rgba(255, 255, 255, 0.055) 0%, rgba(10, 10, 12, 0.96) 100%)
        `,
      }}
    >
      <Music
        className="w-[26%] h-[26%] min-w-[20px] min-h-[20px] max-w-[52px] max-h-[52px] stroke-[1.35]"
        style={{ color: 'rgba(255, 255, 255, 0.42)' }}
        aria-hidden="true"
      />
    </div>
  );
};
