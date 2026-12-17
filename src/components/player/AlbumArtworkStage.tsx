/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Heart } from 'lucide-react';
import { ArtworkIllustration } from '../ArtworkIllustration.js';
import { SpectrumVisualizer } from './SpectrumVisualizer.js';
import type { VisualizerStyle } from '../CustomizationModal.js';
import type { SharedNote } from '../../lib/shared-notes.js';

interface AlbumArtworkStageProps {
  trackId: string;
  albumArtUrl?: string;
  title: string;
  artist: string;
  isPlaying: boolean;
  visualizer: VisualizerStyle;
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
  onSwipeNext?: () => void;
  onSwipePrev?: () => void;
  nextTrackTitle?: string;
  prevTrackTitle?: string;
  onDoubleTapHeart?: () => void;
  dedicatedNote?: SharedNote | null;
  dedicatedAuthorName?: string;
}

interface ArtFrame {
  key: string;
  albumArtUrl?: string;
  title: string;
  artist: string;
}

const SWIPE_THRESHOLD_PX = 68;
const SWIPE_VELOCITY_PX_PER_MS = 0.42;
const DOUBLE_TAP_WINDOW_MS = 220;

export const AlbumArtworkStage: React.FC<AlbumArtworkStageProps> = ({
  trackId,
  albumArtUrl,
  title,
  artist,
  isPlaying,
  visualizer,
  isFocusMode,
  onToggleFocusMode,
  onSwipeNext,
  onSwipePrev,
  nextTrackTitle,
  prevTrackTitle,
  onDoubleTapHeart,
  dedicatedNote,
  dedicatedAuthorName,
}) => {
  const frameKey = `${trackId}-${albumArtUrl || ''}`;
  const [currentFrame, setCurrentFrame] = useState<ArtFrame>({
    key: frameKey,
    albumArtUrl,
    title,
    artist,
  });
  const [exitingFrame, setExitingFrame] = useState<ArtFrame | null>(null);
  const [entering, setEntering] = useState<boolean>(false);
  const [slideDir, setSlideDir] = useState<-1 | 0 | 1>(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragX, setDragX] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const pointerDownRef = useRef<{
    id: number;
    x: number;
    y: number;
    time: number;
    lockedAxis: 'none' | 'x' | 'y';
  } | null>(null);
  const pendingSwipeDirRef = useRef<-1 | 0 | 1>(0);
  const suppressClickRef = useRef<boolean>(false);

  const lastTapAtRef = useRef<number>(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const [heartBloomId, setHeartBloomId] = useState<number | null>(null);
  const heartBloomTimerRef = useRef<number | null>(null);
  const [showWhisper, setShowWhisper] = useState<boolean>(false);

  useEffect(() => {
    if (frameKey === currentFrame.key) {
      if (title !== currentFrame.title || artist !== currentFrame.artist) {
        setCurrentFrame((prev) => ({ ...prev, title, artist }));
      }
      return;
    }

    const dir = pendingSwipeDirRef.current;
    pendingSwipeDirRef.current = 0;

    setSlideDir(dir);
    setExitingFrame(currentFrame);
    setCurrentFrame({ key: frameKey, albumArtUrl, title, artist });
    setEntering(true);

    const raf = requestAnimationFrame(() => {
      setEntering(false);
    });
    const timer = window.setTimeout(() => {
      setExitingFrame(null);
      setSlideDir(0);
    }, 480);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [frameKey, albumArtUrl, title, artist]);

  useEffect(() => {
    if (!dedicatedNote) {
      setShowWhisper(false);
      return;
    }
    setShowWhisper(true);
    const hideTimer = window.setTimeout(() => setShowWhisper(false), 7500);
    return () => window.clearTimeout(hideTimer);
  }, [dedicatedNote?.id, trackId]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (heartBloomTimerRef.current) window.clearTimeout(heartBloomTimerRef.current);
    };
  }, []);

  const triggerHeartBloom = useCallback(() => {
    setHeartBloomId(Date.now());
    if (heartBloomTimerRef.current) window.clearTimeout(heartBloomTimerRef.current);
    heartBloomTimerRef.current = window.setTimeout(() => {
      setHeartBloomId(null);
    }, 800);
  }, []);

  const handleArtPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerDownRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
      lockedAxis: 'none',
    };
    suppressClickRef.current = false;
  };

  const handleArtPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerDownRef.current;
    if (!start || start.id !== e.pointerId) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (start.lockedAxis === 'none') {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        start.lockedAxis = 'x';
        suppressClickRef.current = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {}
      } else if (Math.abs(dy) > 10) {
        start.lockedAxis = 'y';
        return;
      } else {
        return;
      }
    }

    if (start.lockedAxis === 'x') {
      const limit = 148;
      const dampened =
        Math.abs(dx) <= 108
          ? dx
          : Math.sign(dx) * (108 + Math.min(limit - 108, (Math.abs(dx) - 108) * 0.35));
      setDragX(dampened);
    }
  };

  const finishArtPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const start = pointerDownRef.current;
    if (!start || start.id !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }

    const dx = e.clientX - start.x;
    const elapsed = Math.max(1, Date.now() - start.time);
    const velocity = Math.abs(dx) / elapsed;
    const wasHorizontalDrag = start.lockedAxis === 'x';

    pointerDownRef.current = null;
    setIsDragging(false);

    if (wasHorizontalDrag) {
      const triggered =
        !cancelled &&
        (Math.abs(dx) >= SWIPE_THRESHOLD_PX ||
          (Math.abs(dx) >= 34 && velocity >= SWIPE_VELOCITY_PX_PER_MS));

      if (triggered && dx < 0 && onSwipeNext) {
        try {
          navigator.vibrate?.(10);
        } catch {}
        pendingSwipeDirRef.current = 1;
        setDragX(-124);
        window.setTimeout(() => {
          setDragX(0);
          onSwipeNext();
        }, 110);
        return;
      }

      if (triggered && dx > 0 && onSwipePrev) {
        try {
          navigator.vibrate?.(10);
        } catch {}
        pendingSwipeDirRef.current = -1;
        setDragX(124);
        window.setTimeout(() => {
          setDragX(0);
          onSwipePrev();
        }, 110);
        return;
      }

      setDragX(0);
      return;
    }

    setDragX(0);
  };

  const handleArtClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }

    const now = Date.now();
    if (now - lastTapAtRef.current <= DOUBLE_TAP_WINDOW_MS) {
      lastTapAtRef.current = 0;
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      triggerHeartBloom();
      onDoubleTapHeart?.();
      return;
    }

    lastTapAtRef.current = now;
    if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      lastTapAtRef.current = 0;
      onToggleFocusMode();
    }, DOUBLE_TAP_WINDOW_MS);
  };

  const renderArtworkContent = (frame: ArtFrame, active: boolean) => {
    if (visualizer === 'vinyl') {
      return (
        <div className="relative h-full w-full flex items-center justify-center bg-[#0D0D10] p-4">
          <div
            className={`relative h-full max-w-full aspect-square rounded-full flex items-center justify-center ${
              active && isPlaying ? 'animate-[spin_6.5s_linear_infinite]' : ''
            }`}
            style={{
              background:
                'radial-gradient(circle at 50% 50%, #111114 0%, #1A1A1F 20%, #0A0A0D 35%, #1A1A1F 52%, #0A0A0D 68%, #16161B 84%, #09090B 100%)',
            }}
          >
            <div className="relative w-[48%] aspect-square rounded-full overflow-hidden ring-1 ring-white/15">
              <ArtworkIllustration
                albumArtUrl={frame.albumArtUrl}
                title={frame.title}
                artist={frame.artist}
                className="w-full h-full"
              />
              <div className="absolute inset-0 m-auto h-3 w-3 rounded-full bg-[#09090B] ring-1 ring-white/20" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="relative h-full w-full">
        <ArtworkIllustration
          albumArtUrl={frame.albumArtUrl}
          title={frame.title}
          artist={frame.artist}
          className="h-full w-full"
        />
        {active && visualizer === 'spectrum' && <SpectrumVisualizer isPlaying={isPlaying} />}
      </div>
    );
  };

  const dragProgress = Math.min(1, Math.abs(dragX) / SWIPE_THRESHOLD_PX);
  const swipeHintLabel = dragX < -16 ? nextTrackTitle : dragX > 16 ? prevTrackTitle : null;
  const dragScale = isDragging
    ? 1 - Math.min(0.04, Math.abs(dragX) / 1400)
    : isFocusMode
    ? 1.04
    : 1;

  const enteringTransform =
    entering && slideDir !== 0
      ? `translate3d(${slideDir * 28}px, 0, 0) scale(0.97)`
      : 'translate3d(0, 0, 0) scale(1)';

  const exitingTransform =
    !entering && slideDir !== 0
      ? `translate3d(${-slideDir * 28}px, 0, 0) scale(0.96)`
      : 'scale(0.98)';

  return (
    <div
      ref={containerRef}
      className="relative flex w-full items-center justify-center"
    >
      {/* Subtle swipe direction hint */}
      {swipeHintLabel && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-0 max-w-[160px] transition-opacity duration-150 ${
            dragX < 0 ? 'right-0' : 'left-0'
          }`}
          style={{ opacity: Math.min(0.95, dragProgress * 1.1) }}
        >
          <div className="surface-elevated rounded-full px-3 py-1.5 flex items-center gap-1 text-[13px] font-medium text-white/90">
            {dragX > 0 && (
              <ChevronLeft
                className="h-4 w-4 shrink-0"
                strokeWidth={1.6}
                style={{ color: 'var(--accent)' }}
              />
            )}
            <span className="truncate">{swipeHintLabel}</span>
            {dragX < 0 && (
              <ChevronRight
                className="h-4 w-4 shrink-0"
                strokeWidth={1.6}
                style={{ color: 'var(--accent)' }}
              />
            )}
          </div>
        </div>
      )}

      <motion.div
        layoutId="active-track-cover"
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        className="relative z-10 aspect-square rounded-[20px] overflow-hidden"
        style={{
          width: 'min(72vw, calc(36dvh * var(--ui-scale, 1)), calc(300px * var(--ui-scale, 1)))',
          boxShadow: '0 24px 60px -16px rgba(0, 0, 0, 0.72)',
        }}
      >
        <div
          role="button"
          tabIndex={0}
          aria-pressed={isFocusMode}
          aria-label={`${title} by ${artist}. Tap for focus mode, double-tap to send a heart, swipe left or right to switch song.`}
          onPointerDown={handleArtPointerDown}
          onPointerMove={handleArtPointerMove}
          onPointerUp={(e) => finishArtPointer(e, false)}
          onPointerCancel={(e) => finishArtPointer(e, true)}
          onClick={handleArtClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onToggleFocusMode();
            } else if (e.key === 'ArrowRight' && onSwipeNext) {
              e.preventDefault();
              pendingSwipeDirRef.current = 1;
              onSwipeNext();
            } else if (e.key === 'ArrowLeft' && onSwipePrev) {
              e.preventDefault();
              pendingSwipeDirRef.current = -1;
              onSwipePrev();
            }
          }}
          className="relative h-full w-full cursor-grab active:cursor-grabbing select-none"
          style={{
            touchAction: 'pan-y',
            transform: `translate3d(${dragX}px, 0, 0) scale(${dragScale})`,
            transition: isDragging
              ? 'none'
              : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {exitingFrame && (
            <div
              className="pointer-events-none absolute inset-0 transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                opacity: entering ? 1 : 0,
                transform: exitingTransform,
              }}
            >
              {renderArtworkContent(exitingFrame, false)}
            </div>
          )}

          <div
            className="absolute inset-0 transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              opacity: entering ? 0 : 1,
              transform: enteringTransform,
            }}
          >
            {renderArtworkContent(currentFrame, true)}
          </div>

          {/* Subtle 1px inner hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[20px] z-10"
            style={{ boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.1)' }}
          />

          {/* One-shot double-tap heart feedback */}
          {heartBloomId !== null && (
            <div
              key={heartBloomId}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
            >
              <div className="animate-heart-bloom flex h-16 w-16 items-center justify-center rounded-full bg-black/55 border border-white/15">
                <Heart
                  className="h-7 w-7"
                  strokeWidth={1.6}
                  style={{ color: 'var(--accent)', fill: 'var(--accent)' }}
                />
              </div>
            </div>
          )}

          {/* Quiet floating dedication whisper */}
          <AnimatePresence>
            {dedicatedNote && showWhisper && (
              <motion.div
                aria-live="polite"
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                className="pointer-events-none absolute inset-x-3 bottom-3 z-20 origin-bottom"
              >
                <div className="rounded-[12px] bg-black/78 border border-white/12 px-3.5 py-2.5 text-left">
                  <p className="text-[13px] leading-snug text-white line-clamp-2">
                    {dedicatedNote.text}
                  </p>
                  {dedicatedAuthorName && (
                    <p className="mt-1 text-[13px] text-white/60">{dedicatedAuthorName}</p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
};
