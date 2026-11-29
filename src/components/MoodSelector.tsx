/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Check } from 'lucide-react';
import { LiquidGlassMood } from '../lib/mood-theme.js';
import { triggerHeartbeatHaptic } from '../lib/haptic-heartbeat.js';

interface MoodSelectorProps {
  currentMood: LiquidGlassMood;
  onChangeMood: (mood: LiquidGlassMood) => void;
  className?: string;
}

const MOOD_OPTIONS: { id: LiquidGlassMood; name: string; desc: string }[] = [
  { id: 'auto', name: 'Album Sync', desc: 'Follows the current cover tones automatically' },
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
    <div className={`space-y-3 ${className}`}>
      <span className="type-micro block">Atmosphere Mode</span>
      <div className="space-y-2">
        {MOOD_OPTIONS.map((opt) => {
          const isSelected = currentMood === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelect(opt.id)}
              className={`glass-press w-full flex items-center justify-between gap-3 px-4 py-3 min-h-[56px] rounded-[20px] text-left transition-all cursor-pointer ${
                isSelected ? 'liquid-glass-inner' : 'hover:bg-white/[0.045]'
              }`}
              style={{
                background: isSelected
                  ? 'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 72%, rgba(255,255,255,0.12)) 0%, color-mix(in srgb, var(--accent-soft) 32%, rgba(255,255,255,0.04)) 100%)'
                  : 'rgba(255, 255, 255, 0.025)',
              }}
            >
              <div className="min-w-0">
                <div
                  className="text-[14px] font-medium"
                  style={{ color: isSelected ? 'var(--text-primary)' : 'rgba(255, 255, 255, 0.80)' }}
                >
                  {opt.name}
                </div>
                <div className="text-[12px] text-white/50 truncate mt-0.5">{opt.desc}</div>
              </div>
              {isSelected && (
                <Check className="w-4 h-4 stroke-[2] shrink-0" style={{ color: 'var(--accent)' }} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
