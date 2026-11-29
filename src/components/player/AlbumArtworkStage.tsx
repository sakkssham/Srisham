/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useRef, useCallback } from 'react';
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
  dedicatedNote?: SharedNote | null;
  dedicatedAuthorName?: string;
}

interface ArtFrame {
  key: string;
  albumArtUrl?: string;
  title: string;
  artist: string;
}

/**
 * Calm, centered square album artwork stage:
 * - Reduced 34-40% footprint with generous negative space above and below
 * - 28px border radius, 1px inner edge highlight (white 8%), soft deep wide accent-tinted shadow
 * - Subtle 1.000 -> 1.012 breathing over 7s ONLY while playing
 * - Choreographed 650ms song change (previous art fades + scales to 0.96, new rises softly)
 * - Max 3-degree damped desktop pointer tilt
 * - Subtle floating glass whisper when a shared note is dedicated to this song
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

  // Damped desktop tilt (max 3 degrees)
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  // Subtle fading dedication whisper over album art
  const [showWhisper, setShowWhisper] = useState<boolean>(false);

  useEffect(() => {
    if (frameKey === currentFrame.key) {
      if (title !== currentFrame.title || artist !== currentFrame.artist) {
        setCurrentFrame((prev) => ({ ...prev, title, artist }));
      }
      return;
    }

    setExitingFrame(currentFrame);
    setCurrentFrame({ key: frameKey, albumArtUrl, title, artist });
    setEntering(true);

    const raf = requestAnimationFrame(() => {
      setEntering(false);
    });
    const timer = window.setTimeout(() => {
      setExitingFrame(null);
    }, 700);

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

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    setTilt({
      rx: Number((-ny * 3).toFixed(2)),
      ry: Number((nx * 3).toFixed(2)),
    });
  }, []);

  const handlePointerLeave = useCallback(() => {
    setTilt({ rx: 0, ry: 0 });
  }, []);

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

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative flex items-center justify-center w-full"
      style={{ perspective: '900px' }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isFocusMode}
        aria-label={isFocusMode ? 'Exit focus mode' : 'Enter focus mode'}
        onClick={onToggleFocusMode}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleFocusMode();
          }
        }}
        className={`relative w-[min(64vw,244px)] sm:w-[258px] lg:w-[292px] aspect-square rounded-[28px] overflow-hidden cursor-pointer select-none transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isFocusMode ? 'scale-[1.04]' : 'scale-100'
        }`}
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)${isFocusMode ? ' scale(1.04)' : ''}`,
          boxShadow:
            '0 30px 72px -14px rgba(0, 0, 0, 0.82), 0 18px 54px -14px var(--glow)',
        }}
      >
        {/* Subtle breathing wrapper: 1.000 -> 1.012 over 7s ONLY while playing */}
        <div
          className={`relative w-full h-full transition-transform duration-700 ease-out ${
            isPlaying ? 'album-breathing' : ''
          }`}
        >
          {/* Exiting artwork during choreographed song change */}
          {exitingFrame && (
            <div
              className="absolute inset-0 transition-[transform,opacity] duration-[650ms] ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-none"
              style={{
                opacity: entering ? 1 : 0,
                transform: entering ? 'scale(1)' : 'scale(0.96)',
              }}
            >
              {renderArtworkContent(exitingFrame, false)}
            </div>
          )}

          {/* Active artwork */}
          <div
            className="absolute inset-0 transition-[transform,opacity] duration-[650ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              opacity: entering ? 0 : 1,
              transform: entering ? 'scale(1.02)' : 'scale(1)',
            }}
          >
            {renderArtworkContent(currentFrame, true)}
          </div>
        </div>

        {/* 1px inner edge highlight (white at 8%) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[28px] pointer-events-none z-10"
          style={{ boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)' }}
        />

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
