/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Hand, Heart, MoveHorizontal, Sparkles } from 'lucide-react';

const STORAGE_KEY = 'synctwo_gesture_hints_seen_v1';

export const GestureHintsOverlay: React.FC = () => {
  const [visible, setVisible] = useState<boolean>(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) !== 'true') {
        const timer = window.setTimeout(() => setVisible(true), 1600);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
    } catch {
      // ignore
    }
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Quick touch gestures"
      className="fixed inset-x-4 bottom-24 z-40 max-w-[360px] mx-auto animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="liquid-glass-sheet rounded-[24px] p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[12px] font-medium text-white/92">
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Cover gestures</span>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="text-[12px] font-medium px-3 py-1 rounded-full bg-white/[0.10] text-white/90 hover:bg-white/[0.16] cursor-pointer"
          >
            Got it
          </button>
        </div>

        <div className="space-y-2 text-[12px] text-white/74">
          <div className="flex items-center gap-2.5">
            <MoveHorizontal className="w-4 h-4 shrink-0 text-white/55" />
            <span>Swipe cover left or right to switch songs</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Heart className="w-4 h-4 shrink-0 text-white/55" />
            <span>Double-tap cover to send a heart · Hold Heart for live pulse</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Hand className="w-4 h-4 shrink-0 text-white/55" />
            <span>Single-tap cover for distraction-free Focus Mode</span>
          </div>
        </div>
      </div>
    </div>
  );
};
