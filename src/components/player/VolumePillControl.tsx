/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { RollingNumber } from '../ui/MotionPrimitives.js';

interface VolumePillControlProps {
  volume: number;
  onChange: (value: number) => void;
  dimmed?: boolean;
}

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
      className={`relative flex items-center justify-center transition-opacity duration-200 ${
        dimmed ? 'pointer-events-none opacity-10' : 'opacity-100'
      }`}
    >
      <motion.div
        layout
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className={`flex items-center rounded-full ${
          isOpen ? 'surface-flat gap-2 px-1.5 py-0.5' : 'bg-transparent'
        }`}
      >
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Close volume control' : 'Adjust volume'}
          className="flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/62 hover:text-white"
        >
          <VolumeIcon className="h-5 w-5" strokeWidth={1.6} />
        </motion.button>

        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 'auto' }}
              exit={{ opacity: 0, width: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 34 }}
              className="flex items-center gap-2 overflow-hidden pr-2.5"
            >
              <div className="relative flex h-9 w-24 items-center sm:w-32">
                <div className="pointer-events-none h-[3px] w-full overflow-hidden rounded-full bg-white/15">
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
                  className="clean-range absolute inset-0 w-full cursor-pointer"
                />
              </div>
              <span className="w-8 text-right text-[13px] text-white/62">
                <RollingNumber value={percent} />
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
