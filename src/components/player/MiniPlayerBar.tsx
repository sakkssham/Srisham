/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
 * Floating blurred mini-player tucked cleanly above the Liquid Glass tab bar.
 * Shares `layoutId="active-track-cover"` with the Listen page cover so tapping
 * smoothly morphs the album artwork into the full player.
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
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className="fixed left-3 right-3 sm:left-4 sm:right-4 z-30 mx-auto max-w-[520px]"
      style={{
        bottom: 'var(--mini-player-bottom, calc(96px + env(safe-area-inset-bottom, 0px)))',
      }}
    >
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
        className="lg-mini-player glass-press relative flex w-full cursor-pointer items-center justify-between gap-3 overflow-hidden rounded-[20px] pl-2.5 pr-2.5"
        style={{
          height: 'var(--mini-player-height, 60px)',
        }}
      >
        <div className="relative z-10 flex min-w-0 flex-1 items-center gap-3">
          <motion.div
            layoutId="active-track-cover"
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="h-10 w-10 shrink-0 overflow-hidden rounded-[12px] border border-white/10"
          >
            <ArtworkIllustration
              albumArtUrl={albumArtUrl}
              title={title}
              artist={artist}
              className="h-full w-full"
            />
          </motion.div>
          <div className="min-w-0 flex-1 text-left">
            <div className="truncate text-[15px] font-medium leading-tight text-white">
              {title}
            </div>
            <div className="mt-0.5 truncate text-[13px] leading-tight text-white/62">
              {artist}
            </div>
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.88 }}
          onClick={(e) => {
            e.stopPropagation();
            onPlayPause(e);
          }}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="relative z-10 flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/8 text-white hover:bg-white/14"
        >
          <AnimatePresence mode="wait" initial={false}>
            {isPlaying ? (
              <motion.span
                key="pause"
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.14 }}
                className="flex items-center justify-center"
              >
                <Pause className="h-5 w-5 fill-current" strokeWidth={1.6} />
              </motion.span>
            ) : (
              <motion.span
                key="play"
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.14 }}
                className="flex items-center justify-center"
              >
                <Play className="h-5 w-5 translate-x-[1px] fill-current" strokeWidth={1.6} />
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>

        {/* Hairline live progress bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-4 right-4 h-[2px] overflow-hidden rounded-full bg-white/10"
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
    </motion.div>
  );
};
