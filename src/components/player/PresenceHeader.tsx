/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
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
 * Quiet, living top presence bar:
 * - Tiny floating glass capsule with two softly glowing dots that breathe in sync when both online
 * - Dimmed partner dot with "Him · 2h ago" when away
 * - Subtle expanding ring around partner's dot when they heart a song
 * - Warm personal slide-in toast ("He pressed play") auto-dismissing after 2.5s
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
    <header className="relative w-full grid grid-cols-[44px_1fr_44px] items-center z-20 pt-1">
      {/* Left slot: Contextual back button only on mobile sub-views */}
      {showBackButton ? (
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to player"
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full liquid-glass liquid-glass-refract glass-press text-white/80 hover:text-white/95 flex items-center justify-center justify-self-start cursor-pointer"
        >
          <ChevronLeft className="w-[18px] h-[18px] stroke-[1.75]" />
        </button>
      ) : (
        <div className="w-11 h-11" aria-hidden="true" />
      )}

      {/* Center: Living Couple Presence Capsule */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onPressPresence}
          aria-label="View shared listening status"
          className="liquid-glass liquid-glass-refract glass-press min-h-[40px] px-4 py-2 rounded-full flex items-center gap-3 cursor-pointer"
        >
          {/* Two Softly Glowing Presence Dots */}
          <span className="relative flex items-center gap-1.5 shrink-0" aria-hidden="true">
            {/* My dot */}
            <span
              className={`w-2 h-2 rounded-full ${partnerIsConnected ? 'presence-dot-breathe' : ''}`}
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.88)',
                boxShadow: '0 0 8px rgba(255, 255, 255, 0.35)',
              }}
            />

            {/* Soft joining hairline when listening together */}
            {partnerIsConnected && (
              <span
                className="w-3 h-[1px] rounded-full presence-dot-breathe"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(255,255,255,0.45), var(--accent))',
                }}
              />
            )}

            {/* Partner dot + gentle heart pulse ring */}
            <span className="relative flex items-center justify-center">
              {partnerHeartPulse && (
                <span
                  className="absolute w-3.5 h-3.5 rounded-full partner-heart-ring pointer-events-none"
                  style={{
                    border: '1.5px solid var(--accent)',
                  }}
                />
              )}
              <span
                className={`w-2 h-2 rounded-full transition-opacity duration-500 ${
                  partnerIsConnected ? 'presence-dot-breathe' : 'opacity-30'
                }`}
                style={{
                  backgroundColor: partnerIsConnected ? 'var(--accent)' : 'rgba(255, 255, 255, 0.5)',
                  boxShadow: partnerIsConnected ? '0 0 10px var(--glow)' : 'none',
                  animationDelay: partnerIsConnected ? '0.35s' : undefined,
                }}
              />
            </span>
          </span>

          {/* Quiet Status Copy */}
          <span
            className="text-[12px] font-medium tracking-[-0.01em] whitespace-nowrap"
            style={{
              color: partnerIsConnected ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            {partnerIsConnected
              ? 'Listening together'
              : `${partnerDisplayName} · ${partnerLastActiveLabel}`}
          </span>
        </button>
      </div>

      {/* Right slot: Minimal Settings Icon */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Open settings"
        className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full liquid-glass liquid-glass-refract glass-press text-white/75 hover:text-white/95 flex items-center justify-center justify-self-end cursor-pointer transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isFocusMode ? 'opacity-10 scale-95' : 'opacity-100 scale-100'
        }`}
      >
        <SlidersHorizontal className="w-[17px] h-[17px] stroke-[1.75]" />
      </button>

      {/* Warm Personal Partner Activity Toast ("He pressed play", auto-dismisses after 2.5s) */}
      <div
        aria-live="polite"
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-[calc(100%+10px)] z-30 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          partnerToast
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 -translate-y-2'
        }`}
      >
        {partnerToast && (
          <div className="liquid-glass rounded-full px-3.5 py-1.5 text-[12px] font-medium text-white/88 whitespace-nowrap">
            {partnerToast}
          </div>
        )}
      </div>
    </header>
  );
};
