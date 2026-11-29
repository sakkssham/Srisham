/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, memo } from 'react';

interface SpectrumVisualizerProps {
  isPlaying: boolean;
}

const INITIAL_FREQUENCIES = [30, 55, 75, 90, 60, 85, 95, 70, 45, 80, 95, 85, 55, 70, 90, 50];

/**
 * Isolated Prism Spectrum Audio Equalizer Bars.
 * Manages its own internal frequency animation loop so PlayerView never re-renders on frequency ticks.
 */
export const SpectrumVisualizer: React.FC<SpectrumVisualizerProps> = memo(({ isPlaying }) => {
  const [frequencies, setFrequencies] = useState<number[]>(INITIAL_FREQUENCIES);

  useEffect(() => {
    if (!isPlaying) {
      setFrequencies(INITIAL_FREQUENCIES.map(() => 15));
      return;
    }

    const timer = setInterval(() => {
      setFrequencies((prev) =>
        prev.map(() => Math.floor(Math.random() * 75) + 20)
      );
    }, 85);

    return () => clearInterval(timer);
  }, [isPlaying]);

  return (
    <div className="absolute inset-x-2 bottom-8 z-20 flex items-end justify-between gap-[2px] h-9 pointer-events-none px-2">
      {frequencies.map((freq, i) => (
        <div
          key={i}
          className="flex-1 rounded-full bg-gradient-to-t from-pink-500 via-purple-400 to-cyan-300 shadow-[0_0_8px_rgba(236,72,153,0.8)] transition-all duration-75"
          style={{
            height: isPlaying ? `${Math.max(14, freq)}%` : '15%',
            opacity: 0.9,
          }}
        />
      ))}
    </div>
  );
});

SpectrumVisualizer.displayName = 'SpectrumVisualizer';
