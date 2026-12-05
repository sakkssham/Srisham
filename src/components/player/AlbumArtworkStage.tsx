/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useRef, useCallback } from 'react';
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

/**
 * Calm, centered square album artwork stage with Tactile Gestures:
 * - Swipe left / right across the cover to glide smoothly to the next / previous track with spring physics
 * - Double-tap the cover to send a quiet heart pulse to your partner with a liquid-glass heart bloom
 * - Single-tap toggles Focus Mode (distraction-free listening)
 * - Subtle 1.000 -> 1.012 breathing over 7s ONLY while playing
 * - Max 3-degree damped desktop pointer tilt
 */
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

  // Damped desktop tilt (max 3 degrees)
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  // Horizontal swipe gesture state (1:1 pointer tracking + spring settle)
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

  // Double-tap vs single-tap disambiguation + visual glass heart bloom
  const lastTapAtRef = useRef<number>(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const [heartBloomId, setHeartBloomId] = useState<number | null>(null);
  const heartBloomTimerRef = useRef<number | null>(null);

  // Subtle fading dedication whisper over album art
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
    }, 680);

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

  const handleContainerPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || isDragging) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    setTilt({
      rx: Number((-ny * 3).toFixed(2)),
      ry: Number((nx * 3).toFixed(2)),
    });
  }, [isDragging]);

  const handleContainerPointerLeave = useCallback(() => {
    setTilt({ rx: 0, ry: 0 });
  }, []);

  const triggerHeartBloom = useCallback(() => {
    setHeartBloomId(Date.now());
    if (heartBloomTimerRef.current) window.clearTimeout(heartBloomTimerRef.current);
    heartBloomTimerRef.current = window.setTimeout(() => {
      setHeartBloomId(null);
    }, 720);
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
        setTilt({ rx: 0, ry: 0 });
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
      // Soft rubber-band resistance beyond 140px
      const limit = 155;
      const dampened =
        Math.abs(dx) <= 115
          ? dx
          : Math.sign(dx) * (115 + Math.min(limit - 115, (Math.abs(dx) - 115) * 0.35));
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
      const triggered = !cancelled && (Math.abs(dx) >= SWIPE_THRESHOLD_PX || (Math.abs(dx) >= 34 && velocity >= SWIPE_VELOCITY_PX_PER_MS));

      if (triggered && dx < 0 && onSwipeNext) {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(10);
          } catch {}
        }
        pendingSwipeDirRef.current = 1;
        setDragX(-132);
        window.setTimeout(() => {
          setDragX(0);
          onSwipeNext();
        }, 120);
        return;
      }

      if (triggered && dx > 0 && onSwipePrev) {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(10);
          } catch {}
        }
        pendingSwipeDirRef.current = -1;
        setDragX(132);
        window.setTimeout(() => {
          setDragX(0);
          onSwipePrev();
        }, 120);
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
      // Double-tap detected -> send quiet heart pulse to partner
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
        <div className="relative w-full h-full flex items-center justify-center bg-[#08080a] p-4">
          <div
            className={`relative h-full max-w-full aspect-square rounded-full flex items-center justify-center ${
              active && isPlaying ? 'animate-[spin_6.5s_linear_infinite]' : ''
            }`}
            style={{
              background:
                'radial-gradient(circle at 50% 50%, #0d0d10 0%, #16161b 18%, #070709 32%, #1a1a20 46%, #09090c 60%, #17171d 74%, #060608 88%, #000 100%)',
              boxShadow: 'inset 0 0 18px rgba(255,255,255,0.06)',
            }}
          >
            <div className="relative w-[48%] aspect-square rounded-full overflow-hidden ring-1 ring-white/15">
              <ArtworkIllustration
                albumArtUrl={frame.albumArtUrl}
                title={frame.title}
                artist={frame.artist}
                className="w-full h-full"
              />
              <div className="absolute inset-0 m-auto w-3 h-3 rounded-full bg-[#050506] ring-1 ring-white/20" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="relative w-full h-full">
        <ArtworkIllustration
          albumArtUrl={frame.albumArtUrl}
          title={frame.title}
          artist={frame.artist}
          className="w-full h-full"
        />
        {active && visualizer === 'spectrum' && <SpectrumVisualizer isPlaying={isPlaying} />}
      </div>
    );
  };

  const dragProgress = Math.min(1, Math.abs(dragX) / SWIPE_THRESHOLD_PX);
  const swipeHintLabel = dragX < -16 ? nextTrackTitle : dragX > 16 ? prevTrackTitle : null;
  const dragScale = isDragging ? 1 - Math.min(0.045, Math.abs(dragX) / 1400) : isFocusMode ? 1.04 : 1;
  const dragRotateZ = dragX * 0.045;

  const enteringTransform =
    entering && slideDir !== 0
      ? `translate3d(${slideDir * 34}px, 0, 0) scale(0.96)`
      : entering
      ? 'scale(1.02)'
      : 'translate3d(0, 0, 0) scale(1)';

  const exitingTransform =
    !entering && slideDir !== 0
      ? `translate3d(${-slideDir * 34}px, 0, 0) scale(0.94)`
      : entering
      ? 'scale(1)'
      : 'scale(0.96)';

  return (
    <div
      ref={containerRef}
      onPointerMove={handleContainerPointerMove}
      onPointerLeave={handleContainerPointerLeave}
      className="relative flex items-center justify-center w-full"
      style={{ perspective: '900px' }}
    >
      {/* Subtle Directional Next/Prev Glass Peek Pill While Swiping */}
      {swipeHintLabel && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-0 max-w-[148px] transition-opacity duration-150 ${
            dragX < 0 ? 'right-1' : 'left-1'
          }`}
          style={{ opacity: Math.min(0.95, dragProgress * 1.15) }}
        >
          <div className="liquid-glass rounded-full px-3 py-1.5 flex items-center gap-1 text-[11px] font-medium text-white/86">
            {dragX > 0 && <ChevronLeft className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />}
            <span className="truncate">{swipeHintLabel}</span>
            {dragX < 0 && <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />}
          </div>
        </div>
      )}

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
        className="relative z-10 w-[min(64vw,244px)] sm:w-[258px] lg:w-[292px] aspect-square rounded-[28px] overflow-hidden cursor-grab active:cursor-grabbing select-none"
        style={{
          touchAction: 'pan-y',
          transform: `translate3d(${dragX}px, 0, 0) rotateZ(${dragRotateZ.toFixed(2)}deg) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${dragScale})`,
          transition: isDragging
            ? 'none'
            : 'transform 480ms cubic-bezier(0.22, 1.18, 0.36, 1), box-shadow 300ms ease',
          boxShadow:
            '0 30px 72px -14px rgba(0, 0, 0, 0.82), 0 18px 54px -14px var(--glow)',
        }}
      >
        {/* Subtle breathing wrapper: 1.000 -> 1.012 over 7s ONLY while playing */}
        <div
          className={`relative w-full h-full transition-transform duration-700 ease-out ${
            isPlaying && !isDragging ? 'album-breathing' : ''
          }`}
        >
          {/* Exiting artwork during choreographed song change */}
          {exitingFrame && (
            <div
              className="absolute inset-0 transition-[transform,opacity] duration-[620ms] ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-none"
              style={{
                opacity: entering ? 1 : 0,
                transform: exitingTransform,
              }}
            >
              {renderArtworkContent(exitingFrame, false)}
            </div>
          )}

          {/* Active artwork */}
          <div
            className="absolute inset-0 transition-[transform,opacity] duration-[620ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              opacity: entering ? 0 : 1,
              transform: enteringTransform,
            }}
          >
            {renderArtworkContent(currentFrame, true)}
          </div>
        </div>

        {/* 1px inner edge highlight (white at 10%) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[28px] pointer-events-none z-10"
          style={{ boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.10)' }}
        />

        {/* Quiet Double-Tap Liquid Glass Heart Bloom */}
        {heartBloomId !== null && (
          <div
            key={heartBloomId}
            aria-hidden="true"
            className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center animate-in fade-in zoom-in-75 duration-200"
          >
            <div className="liquid-glass w-16 h-16 rounded-full flex items-center justify-center animate-heartbeat-double">
              <Heart
                className="w-7 h-7 stroke-[1.75]"
                style={{ color: 'var(--accent)', fill: 'var(--accent)' }}
              />
            </div>
          </div>
        )}

        {/* Quiet Floating Dedication Whisper when a note is dedicated to this track */}
        {dedicatedNote && (
          <div
            aria-live="polite"
            className={`absolute inset-x-3 bottom-3 z-20 pointer-events-none transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              showWhisper ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
            }`}
          >
            <div className="liquid-glass rounded-[16px] px-3 py-2 text-left">
              <p className="text-[12px] leading-snug text-white/90 line-clamp-2">
                {dedicatedNote.text}
              </p>
              {dedicatedAuthorName && (
                <p className="text-[11px] text-white/50 mt-0.5">{dedicatedAuthorName}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
