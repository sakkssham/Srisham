/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useRef } from 'react';

interface LiquidGlassPageProps {
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  /** When true, children fill the vertical page cleanly without extra scroll padding (e.g. Canvas) */
  fullBleedBody?: boolean;
  children: React.ReactNode;
}

/**
 * Full-screen Apple iOS 26 / visionOS Liquid Glass feature page container.
 * Gives every nav destination (Library, Canvas, Notes, Mood, Names, Together)
 * its own spacious, dedicated page framed in crystal-clear curved optical glass
 * with real-time overhead specular tracking, edge refraction, and zero dock overlap.
 */
export const LiquidGlassPage: React.FC<LiquidGlassPageProps> = ({
  title,
  subtitle,
  headerActions,
  footer,
  fullBleedBody = false,
  children,
}) => {
  const cardRef = useRef<HTMLElement | null>(null);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    el.style.setProperty('--glass-lx', `${Math.max(8, Math.min(92, px)).toFixed(1)}%`);
    el.style.setProperty('--glass-ly', `${Math.max(6, Math.min(84, py)).toFixed(1)}%`);
  }, []);

  const handlePointerLeave = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--glass-lx', '24%');
    el.style.setProperty('--glass-ly', '16%');
  }, []);

  return (
    <section
      ref={cardRef}
      aria-label={title}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="page-transition-in liquid-glass-surface liquid-glass-refract w-full max-w-[820px] mx-auto flex-1 min-h-0 rounded-[32px] flex flex-col overflow-hidden"
    >
      {/* Editorial Liquid Glass Page Header */}
      <div className="relative z-10 px-5 sm:px-8 pt-5 sm:pt-6 pb-3.5 sm:pb-4 flex items-start justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <h1 className="type-display text-[24px] sm:text-[30px] leading-tight truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="type-caption mt-1 truncate">{subtitle}</p>
          )}
        </div>
        {headerActions && (
          <div className="flex items-center gap-2 shrink-0">{headerActions}</div>
        )}
      </div>

      {/* Subtle optical hairline divider */}
      <div
        aria-hidden="true"
        className="relative z-10 mx-5 sm:mx-8 h-[1px] shrink-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.14) 24%, rgba(255,255,255,0.08) 76%, rgba(255,255,255,0.02) 100%)',
        }}
      />

      {/* Page Body */}
      <div
        className={`relative z-10 flex-1 min-h-0 ${
          fullBleedBody
            ? 'px-4 sm:px-6 pt-3.5 pb-4 sm:pb-5 flex flex-col'
            : 'thin-scroll overflow-y-auto px-5 sm:px-8 pt-4 pb-5 sm:pb-6'
        }`}
      >
        {children}
      </div>

      {/* Optional Sticky Glass Footer (e.g. Shared Notes Composer) */}
      {footer && (
        <div
          className="relative z-10 px-4 sm:px-7 pt-3 pb-4 sm:pb-5 shrink-0"
          style={{
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            background:
              'linear-gradient(180deg, rgba(255, 255, 255, 0.02) 0%, rgba(0, 0, 0, 0.16) 100%)',
          }}
        >
          {footer}
        </div>
      )}
    </section>
  );
};
