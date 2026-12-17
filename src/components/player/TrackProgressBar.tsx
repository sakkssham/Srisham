/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useCallback } from 'react';
import { RollingNumber } from '../ui/MotionPrimitives.js';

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
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}
    try {
      navigator.vibrate?.(8);
    } catch {}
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
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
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
        className="group relative flex h-11 min-h-[44px] w-full cursor-pointer items-center rounded-full"
      >
        <div
          className="relative h-[4px] w-full overflow-hidden rounded-full bg-white/14 transition-transform duration-150"
          style={{
            transform: isDragging ? 'scaleY(1.8)' : 'scaleY(1)',
          }}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full"
            style={{
              width: `${percent}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${percent}%` }}
        >
          <span
            className={`block h-3 w-3 rounded-full bg-white transition-transform duration-150 ${
              isDragging
                ? 'scale-125 opacity-100'
                : 'scale-90 opacity-95 group-hover:scale-110'
            }`}
          />
        </div>

        <div
          aria-hidden={!isDragging}
          className={`pointer-events-none absolute -top-7 z-30 -translate-x-1/2 transition-[transform,opacity] duration-150 ${
            isDragging ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
          }`}
          style={{ left: `${clampedTooltipPercent}%` }}
        >
          <span className="surface-elevated inline-block rounded-full px-2.5 py-1 text-[13px] font-medium tabular-nums text-white">
            {formatTrackTime(activeMs)}
          </span>
        </div>
      </div>

      <div
        className={`-mt-2 flex items-center justify-between text-[13px] font-normal tabular-nums transition-opacity duration-150 ${
          isDragging ? 'opacity-35' : 'opacity-100'
        }`}
        style={{ color: 'var(--text-secondary)' }}
      >
        <RollingNumber value={formatTrackTime(activeMs)} />
        <RollingNumber value={formatRemainingTrackTime(remainingMs)} />
      </div>
    </div>
  );
};
