/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef } from 'react';

interface LiquidGlassPageProps {
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  /** When true, children fill the vertical page cleanly without extra scroll padding (e.g. Canvas) */
  fullBleedBody?: boolean;
  /** Optional scroll position listener used to minimize the floating tab bar on scroll down */
  onScrollPositionChange?: (scrollTop: number) => void;
  children: React.ReactNode;
}

/**
 * Clean, spacious feature page layout:
 * - Generous whitespace (24px–32px margins & editorial rhythm)
 * - Scrollable content flows visibly underneath the floating MiniPlayer and
 *   Apple Liquid Glass tab bar with dynamic clearance so every bottom item stays reachable
 */
export const LiquidGlassPage: React.FC<LiquidGlassPageProps> = ({
  title,
  subtitle,
  headerActions,
  footer,
  fullBleedBody = false,
  onScrollPositionChange,
  children,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    onScrollPositionChange?.(e.currentTarget.scrollTop);
  };

  return (
    <section
      aria-label={title}
      className="mx-auto flex w-full max-w-[780px] flex-1 min-h-0 flex-col"
    >
      {/* Editorial Page Header with calm breathing room */}
      <div className="flex shrink-0 items-end justify-between gap-4 px-5 sm:px-7 pb-5 pt-5 sm:pt-6">
        <div className="min-w-0">
          <h1 className="type-hero truncate">{title}</h1>
          {subtitle && (
            <p className="type-caption mt-1.5 truncate">{subtitle}</p>
          )}
        </div>
        {headerActions && (
          <div className="flex shrink-0 items-center gap-2">{headerActions}</div>
        )}
      </div>

      {/* Crisp 1px hairline divider */}
      <div
        aria-hidden="true"
        className="mx-5 sm:mx-7 h-[1px] shrink-0 bg-white/8"
      />

      {/* Page Body */}
      <div
        ref={scrollRef}
        onScroll={fullBleedBody ? undefined : handleScroll}
        className={`flex-1 min-h-0 ${
          fullBleedBody
            ? 'flex flex-col px-5 sm:px-7 pt-5'
            : 'scrollbar-subtle overflow-y-auto px-5 sm:px-7 pt-7'
        }`}
        style={{
          paddingBottom: fullBleedBody
            ? 'calc(var(--mini-player-bottom, 96px) + var(--mini-player-height, 60px) + 14px)'
            : footer
            ? '20px'
            : 'var(--page-scroll-bottom, calc(192px + env(safe-area-inset-bottom, 0px)))',
        }}
      >
        {children}
      </div>

      {/* Optional Sticky Footer (e.g. Shared Notes Composer) tucked cleanly above MiniPlayer + Dock */}
      {footer && (
        <div
          className="shrink-0 border-t border-white/8 bg-[#09090B]/95 px-5 sm:px-7 pt-3.5"
          style={{
            paddingBottom: 'var(--page-footer-bottom, calc(172px + env(safe-area-inset-bottom, 0px)))',
          }}
        >
          {footer}
        </div>
      )}
    </section>
  );
};
