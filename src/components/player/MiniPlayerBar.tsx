/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Play, Pause } from 'lucide-react';
import { ArtworkIllustration } from '../ArtworkIllustration.js';

interface MiniPlayerBarProps {
  title: string;
  artist: string;
  albumArtUrl?: string;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  onPlayPause: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenPlayer: () => void;
}

/**
 * Floating Apple Music-inspired Liquid Glass mini-player capsule shown right above
 * the navigation dock when browsing separate feature pages (Library, Canvas, Notes, Mood, Names, Together).
 */
export const MiniPlayerBar: React.FC<MiniPlayerBarProps> = ({
  title,
  artist,
  albumArtUrl,
  isPlaying,
  positionMs,
  durationMs,
  onPlayPause,
  onOpenPlayer,
}) => {
  const safeDuration = Math.max(1, durationMs);
  const progressPct = Math.max(0, Math.min(100, (positionMs / safeDuration) * 100));

  return (
    <div className="w-full max-w-[540px] mx-auto px-0.5 pt-2 shrink-0 z-20">
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenPlayer}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenPlayer();
          }
        }}
        aria-label={`Now playing ${title} by ${artist}. Open full player.`}
        className="liquid-glass liquid-glass-refract glass-press relative w-full h-[58px] pl-2.5 pr-2.5 rounded-full flex items-center justify-between gap-3 overflow-hidden cursor-pointer"
      >
        <div className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 ring-1 ring-white/20">
            <ArtworkIllustration
              albumArtUrl={albumArtUrl}
              title={title}
              artist={artist}
              className="w-full h-full"
            />
          </div>
          <div className="min-w-0 flex-1 text-left">
            <div className="text-[13px] font-medium text-white/94 truncate leading-tight">
              {title}
            </div>
            <div className="text-[11px] text-white/58 truncate mt-0.5 leading-tight">
              {artist}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlayPause(e);
          }}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="relative z-10 w-10 h-10 min-w-[40px] min-h-[40px] rounded-full liquid-glass-inner glass-press flex items-center justify-center text-white/94 shrink-0 cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="w-[17px] h-[17px] stroke-[1.75] fill-current" />
          ) : (
            <Play className="w-[17px] h-[17px] stroke-[1.75] fill-current translate-x-[1px]" />
          )}
        </button>

        {/* Hairline live progress indicator tucked cleanly along bottom curve */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-5 right-5 h-[2px] rounded-full bg-white/10 overflow-hidden pointer-events-none"
        >
          <div
            className="h-full rounded-full transition-[width] duration-300 ease-linear"
            style={{
              width: `${progressPct}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
