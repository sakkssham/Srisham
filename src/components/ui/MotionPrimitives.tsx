/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

/**
 * RollingNumber — animates numeric digits smoothly upward/downward using
 * GPU transforms while preserving monospace alignment via `tabular-nums`.
 * Respects `prefers-reduced-motion` automatically.
 */
interface RollingNumberProps {
  value: string | number;
  className?: string;
  style?: React.CSSProperties;
}

const DIGIT_HEIGHT_EM = 1.25;

const RollingDigit: React.FC<{ char: string; reduced: boolean }> = ({ char, reduced }) => {
  const isDigit = char >= '0' && char <= '9';
  if (!isDigit || reduced) {
    return <span className="inline-block">{char}</span>;
  }

  const digit = Number(char);
  return (
    <span
      className="relative inline-block overflow-hidden align-bottom"
      style={{ height: `${DIGIT_HEIGHT_EM}em`, lineHeight: `${DIGIT_HEIGHT_EM}em` }}
    >
      <motion.span
        initial={false}
        animate={{ y: `-${digit * DIGIT_HEIGHT_EM}em` }}
        transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.6 }}
        className="flex flex-col"
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <span
            key={n}
            style={{ height: `${DIGIT_HEIGHT_EM}em`, lineHeight: `${DIGIT_HEIGHT_EM}em` }}
            className="block text-center"
          >
            {n}
          </span>
        ))}
      </motion.span>
    </span>
  );
};

export const RollingNumber: React.FC<RollingNumberProps> = ({ value, className = '', style }) => {
  const prefersReduced = useReducedMotion();
  const str = String(value);
  const chars = useMemo(() => str.split(''), [str]);

  return (
    <span
      className={`inline-flex items-baseline tabular-nums ${className}`}
      style={style}
      aria-label={str}
    >
      {chars.map((ch, idx) => (
        <RollingDigit key={`${idx}-${chars.length}`} char={ch} reduced={Boolean(prefersReduced)} />
      ))}
    </span>
  );
};

/**
 * StaggerList & StaggerItem — interruptible staggered entrance for track lists,
 * cards, and menus. Caps stagger delay cleanly so long playlists stay instant.
 */
interface StaggerListProps {
  children: React.ReactNode;
  className?: string;
}

export const StaggerList: React.FC<StaggerListProps> = ({ children, className = '' }) => {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.028,
            delayChildren: 0.02,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface StaggerItemProps {
  children: React.ReactNode;
  className?: string;
  index?: number;
}

export const StaggerItem: React.FC<StaggerItemProps> = ({ children, className = '', index = 0 }) => {
  const prefersReduced = useReducedMotion();
  if (prefersReduced || index >= 14) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 8 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { type: 'spring', stiffness: 420, damping: 32 },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/**
 * SkeletonList — calm, compositor-only skeleton shimmer rows for loading states.
 */
export const SkeletonList: React.FC<{ rows?: number; compact?: boolean }> = ({
  rows = 4,
  compact = false,
}) => (
  <div className="space-y-3" aria-hidden="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="skeleton-shimmer flex items-center gap-3.5 py-2"
        style={{ animationDelay: `${i * 90}ms` }}
      >
        <div
          className={`${compact ? 'h-10 w-10' : 'h-12 w-12'} shrink-0 rounded-[12px] bg-white/8`}
        />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-3/5 rounded-[12px] bg-white/8" />
          <div className="h-3.5 w-2/5 rounded-[12px] bg-white/5" />
        </div>
      </div>
    ))}
  </div>
);

/**
 * OriginPageTransition — origin-aware, interruptible direction-sensitive view transition.
 * Moving forward in the dock enters gently from +18px; moving back enters from -18px.
 */
interface OriginPageTransitionProps {
  pageKey: string;
  direction: -1 | 0 | 1;
  children: React.ReactNode;
  className?: string;
}

export const OriginPageTransition: React.FC<OriginPageTransitionProps> = ({
  pageKey,
  direction,
  children,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const offset = prefersReduced ? 0 : direction * 18;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pageKey}
        initial={{ opacity: prefersReduced ? 1 : 0, x: offset }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: prefersReduced ? 1 : 0, x: -offset * 0.6 }}
        transition={{
          type: 'spring',
          stiffness: 420,
          damping: 36,
          mass: 0.75,
        }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};
