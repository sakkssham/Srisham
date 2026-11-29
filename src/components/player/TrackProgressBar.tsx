/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useCallback } from 'react';

interface TrackProgressBarProps {
  currentPositionMs: number;
  durationMs: number;
  onSeek: (targetMs: number) => void;
}

function formatTrackTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

function formatRemainingTrackTime(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `-${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

/**
 * Hairline liquid-glass progress bar:
 * - 4px calm resting track, expands smoothly to 8px on touch/drag
 * - Accent-colored fill with faint ambient glow
 * - 44px-tall invisible touch hitbox
 * - Floating time bubble while dragging
 * - 12px tabular-nums timestamps
 */
export const TrackProgressBar: React.FC<TrackProgressBarProps> = ({
  currentPositionMs,
  durationMs,
  onSeek,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragMs, setDragMs] = useState<number>(currentPositionMs);

  const safeDuration = Math.max(1, durationMs);
  const activeMs = isDragging ? dragMs : Math.max(0, Math.min(safeDuration, currentPositionMs));
  const ratio = Math.max(0, Math.min(1, activeMs / safeDuration));
  const percent = ratio * 100;
  const remainingMs = Math.max(0, safeDuration - activeMs);

  const computeMsFromClientX = useCallback(
    (clientX: number): number => {
      const el = trackRef.current;
      if (!el) return activeMs;
      const rect = el.getBoundingClientRect();
      const clamped = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(clamped * safeDuration);
    },
    [activeMs, safeDuration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(8);
      } catch {}
    }
    const nextMs = computeMsFromClientX(e.clientX);
    setDragMs(nextMs);
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.preventDefault();
    setDragMs(computeMsFromClientX(e.clientX));
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture && e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
    const finalMs = computeMsFromClientX(e.clientX);
    setIsDragging(false);
    setDragMs(finalMs);
    onSeek(finalMs);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const stepMs = 5000;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onSeek(Math.min(safeDuration, currentPositionMs + stepMs));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onSeek(Math.max(0, currentPositionMs - stepMs));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSeek(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSeek(safeDuration);
    }
  };

  const clampedTooltipPercent = Math.max(11, Math.min(89, percent));

  return (
    <div className="relative w-full select-none">
      {/* 44px-tall invisible interactive touch hitbox */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Track playback progress"
        aria-valuemin={0}
        aria-valuemax={safeDuration}
        aria-valuenow={Math.round(activeMs)}
        aria-valuetext={`${formatTrackTime(activeMs)} of ${formatTrackTime(safeDuration)}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onKeyDown={handleKeyDown}
        style={{ touchAction: 'none' }}
        className="relative w-full h-11 min-h-[44px] flex items-center cursor-pointer group rounded-full"
      >
        {/* Hairline Track: 4px resting, expands to 8px on touch via transform: scaleY */}
        <div
          className="relative w-full h-[4px] rounded-full overflow-hidden transition-transform duration-150 ease-[cubic-bezier(0.22,1.18,0.36,1)]"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.14)',
            transform: isDragging ? 'scaleY(2)' : 'scaleY(1)',
          }}
        >
          {/* Filled Portion tinted with dynamic album accent */}
          <div
            className="absolute inset-y-0 left-0 rounded-full"
            style={{
              width: `${percent}%`,
              backgroundColor: 'var(--accent)',
              boxShadow: '0 0 12px var(--glow)',
            }}
          />
        </div>

        {/* Minimal Thumb (subtle at rest, grows smoothly on hover/drag) */}
        <div
          aria-hidden="true"
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none"
          style={{ left: `${percent}%` }}
        >
          <span
            className={`block w-2.5 h-2.5 rounded-full transition-transform duration-150 ease-[cubic-bezier(0.22,1.18,0.36,1)] ${
              isDragging
                ? 'scale-[1.45] opacity-100'
                : 'scale-90 opacity-90 group-hover:scale-125'
            }`}
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.94)',
              boxShadow: '0 0 12px var(--glow), 0 2px 6px rgba(0, 0, 0, 0.6)',
            }}
          />
        </div>

        {/* Floating Time Bubble While Dragging */}
        <div
          aria-hidden={!isDragging}
          className={`absolute -top-6 -translate-x-1/2 pointer-events-none transition-[transform,opacity] duration-150 ease-out z-30 ${
            isDragging ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
          }`}
          style={{ left: `${clampedTooltipPercent}%` }}
        >
          <span className="liquid-glass inline-block px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums text-white/92">
            {formatTrackTime(activeMs)}
          </span>
        </div>
      </div>

      {/* Elapsed & Remaining Timestamps (12px tabular-nums) */}
      <div
        className={`flex justify-between items-center -mt-2 text-[12px] font-medium tabular-nums transition-opacity duration-150 ${
          isDragging ? 'opacity-35' : 'opacity-100'
        }`}
        style={{ color: 'var(--text-secondary)' }}
      >
        <span>{formatTrackTime(activeMs)}</span>
        <span>{formatRemainingTrackTime(remainingMs)}</span>
      </div>
    </div>
  );
};
