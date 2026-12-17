/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import { LiquidGlassMood } from '../lib/mood-theme.js';
import { triggerHeartbeatHaptic } from '../lib/haptic-heartbeat.js';
import { StaggerItem, StaggerList } from './ui/MotionPrimitives.js';

interface MoodSelectorProps {
  currentMood: LiquidGlassMood;
  onChangeMood: (mood: LiquidGlassMood) => void;
  className?: string;
}

const MOOD_OPTIONS: { id: LiquidGlassMood; name: string; desc: string }[] = [
  { id: 'auto', name: 'Album sync', desc: 'Follows the current cover tones automatically' },
  { id: 'serene', name: 'Serene', desc: 'Quiet nocturnal blues' },
  { id: 'passion', name: 'Passion', desc: 'Warm velvet rose' },
  { id: 'cosmic', name: 'Cosmic', desc: 'Deep twilight violet' },
  { id: 'sunset', name: 'Sunset', desc: 'Soft amber dusk' },
];

export const MoodSelector: React.FC<MoodSelectorProps> = ({
  currentMood,
  onChangeMood,
  className = '',
}) => {
  const handleSelect = (mood: LiquidGlassMood) => {
    onChangeMood(mood);
    triggerHeartbeatHaptic({ pattern: 'gentle', strength: 'gentle' });
  };

  return (
    <div className={`space-y-3.5 ${className}`}>
      <span className="type-label block">Atmosphere mode</span>
      <StaggerList className="divide-y divide-white/8 overflow-hidden rounded-[20px] border border-white/8 bg-[#111114]">
        {MOOD_OPTIONS.map((opt, idx) => {
          const isSelected = currentMood === opt.id;
          return (
            <StaggerItem key={opt.id} index={idx}>
              <motion.button
                type="button"
                whileTap={{ scale: 0.99 }}
                onClick={() => handleSelect(opt.id)}
                className="relative flex min-h-[64px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-4 text-left transition-colors hover:bg-white/[0.03]"
              >
                {isSelected && (
                  <motion.span
                    layoutId="mood-active-bg"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0"
                    style={{ backgroundColor: 'var(--accent-soft)' }}
                    aria-hidden="true"
                  />
                )}
                <div className="relative z-10 min-w-0">
                  <div
                    className="text-[15px] font-medium"
                    style={{ color: isSelected ? 'var(--text-primary)' : 'rgba(255, 255, 255, 0.85)' }}
                  >
                    {opt.name}
                  </div>
                  <div className="mt-0.5 truncate text-[13px] text-white/62">{opt.desc}</div>
                </div>
                {isSelected && (
                  <Check
                    className="relative z-10 h-5 w-5 shrink-0"
                    strokeWidth={1.8}
                    style={{ color: 'var(--accent)' }}
                  />
                )}
              </motion.button>
            </StaggerItem>
          );
        })}
      </StaggerList>
    </div>
  );
};
