/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';

const LAUNCH_STORAGE_KEY = 'srisham_launch_shown_v1';

/**
 * Quiet, under-1.2s once-per-session launch moment:
 * "Srisham" fades in over #050506 and dissolves seamlessly into the player.
 */
export const LaunchOverlay: React.FC = () => {
  const [phase, setPhase] = useState<'visible' | 'fading' | 'done'>(() => {
    if (typeof window === 'undefined') return 'done';
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return 'done';
    try {
      if (sessionStorage.getItem(LAUNCH_STORAGE_KEY) === '1') {
        return 'done';
      }
      sessionStorage.setItem(LAUNCH_STORAGE_KEY, '1');
      return 'visible';
    } catch {
      return 'done';
    }
  });

  useEffect(() => {
    if (phase === 'done') return;
    const fadeTimer = window.setTimeout(() => setPhase('fading'), 620);
    const doneTimer = window.setTimeout(() => setPhase('done'), 1120);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[80] flex items-center justify-center bg-[#050506] pointer-events-none transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        phase === 'fading' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <span
        className={`type-display text-[32px] tracking-[-0.02em] text-white/92 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          phase === 'fading' ? 'opacity-0 scale-[0.98]' : 'opacity-100 scale-100'
        }`}
      >
        Srisham
      </span>
    </div>
  );
};
