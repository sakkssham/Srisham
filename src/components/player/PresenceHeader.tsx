/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, SlidersHorizontal } from 'lucide-react';

interface PresenceHeaderProps {
  partnerIsConnected: boolean;
  partnerDisplayName: string;
  partnerLastActiveLabel: string;
  partnerHeartPulse: boolean;
  partnerToast: string | null;
  showBackButton: boolean;
  isFocusMode: boolean;
  onBack: () => void;
  onPressPresence: () => void;
  onOpenSettings: () => void;
}

/**
 * Calm, minimal top presence header:
 * - Origin-aware toast emerging smoothly downward from the center presence pill
 * - Subtle spring pulse when receiving a live heart reaction
 */
export const PresenceHeader: React.FC<PresenceHeaderProps> = ({
  partnerIsConnected,
  partnerDisplayName,
  partnerLastActiveLabel,
  partnerHeartPulse,
  partnerToast,
  showBackButton,
  isFocusMode,
  onBack,
  onPressPresence,
  onOpenSettings,
}) => {
  return (
    <header className="relative z-20 grid w-full grid-cols-[44px_1fr_44px] items-center pt-1">
      {showBackButton ? (
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={onBack}
          aria-label="Back to Listen"
          className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center justify-self-start rounded-full text-white/75 hover:bg-white/6 hover:text-white"
        >
          <ChevronLeft className="h-6 w-6" strokeWidth={1.6} />
        </motion.button>
      ) : (
        <div className="h-11 w-11" aria-hidden="true" />
      )}

      <div className="flex justify-center min-w-0 px-2">
        <motion.button
          type="button"
          layout
          whileTap={{ scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          onClick={onPressPresence}
          aria-label="View shared listening status"
          className="surface-flat flex min-h-[44px] max-w-full cursor-pointer items-center gap-2.5 rounded-full px-4 py-2 hover:border-white/14"
        >
          <span className="relative flex shrink-0 items-center gap-1.5" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-white/85" />
            <motion.span
              initial={false}
              animate={{
                width: partnerIsConnected ? 10 : 0,
                opacity: partnerIsConnected ? 1 : 0,
              }}
              transition={{ duration: 0.25 }}
              className="h-[1px] overflow-hidden bg-white/30"
            />
            <span className="relative flex items-center justify-center">
              {partnerHeartPulse && (
                <motion.span
                  initial={{ scale: 0.8, opacity: 0.9 }}
                  animate={{ scale: 1.7, opacity: 0 }}
                  transition={{ duration: 0.75, ease: 'easeOut' }}
                  className="pointer-events-none absolute h-4 w-4 rounded-full border"
                  style={{ borderColor: 'var(--accent)' }}
                />
              )}
              <span
                className="h-2 w-2 rounded-full transition-colors duration-300"
                style={{
                  backgroundColor: partnerIsConnected
                    ? 'var(--accent)'
                    : 'rgba(255, 255, 255, 0.35)',
                }}
              />
            </span>
          </span>

          <span
            className="truncate text-[13px] font-medium"
            style={{
              color: partnerIsConnected ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            {partnerIsConnected
              ? 'Listening together'
              : `${partnerDisplayName} · ${partnerLastActiveLabel}`}
          </span>
        </motion.button>
      </div>

      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={onOpenSettings}
        aria-label="Open settings"
        className={`flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center justify-self-end rounded-full text-white/70 transition-[transform,opacity] duration-200 hover:bg-white/6 hover:text-white ${
          isFocusMode ? 'opacity-10 scale-95' : 'opacity-100 scale-100'
        }`}
      >
        <SlidersHorizontal className="h-5 w-5" strokeWidth={1.6} />
      </motion.button>

      {/* Origin-aware partner activity toast descending from the center pill */}
      <div
        aria-live="polite"
        className="pointer-events-none absolute left-1/2 top-[calc(100%+10px)] z-30 -translate-x-1/2"
      >
        <AnimatePresence>
          {partnerToast && (
            <motion.div
              key={partnerToast}
              initial={{ opacity: 0, y: -10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="surface-elevated origin-top whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-medium text-white"
            >
              {partnerToast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
};
