/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';

const LAUNCH_STORAGE_KEY = 'srisham_launch_shown_v1';

/**
 * Quiet, under-1s once-per-session launch moment over #09090B.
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
    const fadeTimer = window.setTimeout(() => setPhase('fading'), 500);
    const doneTimer = window.setTimeout(() => setPhase('done'), 920);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[80] flex items-center justify-center bg-[#09090B] transition-opacity duration-400 ease-out ${
        phase === 'fading' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <span
        className={`type-hero transition-opacity duration-400 ease-out ${
          phase === 'fading' ? 'opacity-0' : 'opacity-100'
        }`}
      >
        Srisham
      </span>
    </div>
  );
};
