/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';

interface VolumePillControlProps {
  volume: number;
  onChange: (value: number) => void;
  dimmed?: boolean;
}

/**
 * Compact volume control that stays hidden as a single minimal icon until tapped,
 * expanding smoothly into a slim liquid glass capsule slider.
 */
export const VolumePillControl: React.FC<VolumePillControlProps> = ({
  volume,
  onChange,
  dimmed = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const autoCloseRef = useRef<number | null>(null);

  const resetAutoClose = () => {
    if (autoCloseRef.current) window.clearTimeout(autoCloseRef.current);
    autoCloseRef.current = window.setTimeout(() => {
      setIsOpen(false);
    }, 4500);
  };

  useEffect(() => {
    if (!isOpen) return;
    resetAutoClose();

    const handleOutside = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      if (autoCloseRef.current) window.clearTimeout(autoCloseRef.current);
    };
  }, [isOpen]);

  const VolumeIcon = volume === 0 ? VolumeX : volume < 0.55 ? Volume1 : Volume2;
  const percent = Math.round(Math.max(0, Math.min(1, volume)) * 100);

  return (
    <div
      ref={wrapperRef}
      className={`relative flex items-center justify-center transition-opacity duration-300 ${
        dimmed ? 'opacity-10 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        className={`flex items-center rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1.18,0.36,1)] ${
          isOpen
            ? 'liquid-glass px-2 py-0.5 gap-2.5'
            : 'bg-transparent'
        }`}
      >
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Close volume control' : 'Adjust volume'}
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-white/62 hover:text-white/92 transition-colors glass-press cursor-pointer"
        >
          <VolumeIcon className="w-[18px] h-[18px] stroke-[1.75]" />
        </button>

        {isOpen && (
          <div className="flex items-center gap-2.5 pr-2 animate-in fade-in duration-200">
            <div className="relative w-28 sm:w-32 h-7 flex items-center">
              <div className="w-full h-[3px] rounded-full bg-white/15 overflow-hidden pointer-events-none">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${percent}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                />
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={volume}
                onChange={(e) => {
                  onChange(parseFloat(e.target.value));
                  resetAutoClose();
                }}
                aria-label="Volume level"
                className="absolute inset-0 w-full opacity-100 cursor-pointer liquid-range"
              />
            </div>
            <span className="text-[11px] font-medium tabular-nums text-white/55 w-7 text-right">
              {percent}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
