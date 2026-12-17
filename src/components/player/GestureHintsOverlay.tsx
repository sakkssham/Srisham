/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="Quick touch gestures"
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          className="fixed inset-x-4 z-40 mx-auto max-w-[380px]"
          style={{
            bottom: 'calc(var(--dock-bottom, 18px) + var(--dock-height, 64px) + 14px)',
          }}
        >
          <div className="lg-sheet space-y-3 rounded-[20px] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[15px] font-medium text-white">
                <Sparkles className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                <span>Cover gestures</span>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={handleDismiss}
                className="min-h-[44px] cursor-pointer rounded-full bg-white/10 px-4 py-2 text-[13px] font-medium text-white hover:bg-white/16"
              >
                Got it
              </motion.button>
            </div>

            <div className="space-y-2.5 text-[13px] text-white/62">
              <div className="flex items-center gap-2.5">
                <MoveHorizontal className="h-4 w-4 shrink-0 text-white/50" strokeWidth={1.6} />
                <span>Swipe cover left or right to switch songs</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Heart className="h-4 w-4 shrink-0 text-white/50" strokeWidth={1.6} />
                <span>Double-tap cover to send a heart · Hold heart for live pulse</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Hand className="h-4 w-4 shrink-0 text-white/50" strokeWidth={1.6} />
                <span>Single-tap cover for distraction-free Focus Mode</span>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
