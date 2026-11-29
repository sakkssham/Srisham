/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import { Heart } from 'lucide-react';

export interface FloatingHeartParticle {
  id: string;
  x: number;
  size: number;
  duration: number;
  delay: number;
  driftX: number;
  rotation: number;
  opacity: number;
  useAccent: boolean;
}

interface FloatingHeartsProps {
  incomingHeart: { id: string; sender: UserIdentity; timestamp: number; count?: number } | null;
}

/**
 * Quiet, intimate burst of 7 small hearts floating smoothly upward.
 * Monochrome soft-white and current album accent only — no emoji or loud popups.
 */
export const FloatingHearts: React.FC<FloatingHeartsProps> = ({ incomingHeart }) => {
  const [particles, setParticles] = useState<FloatingHeartParticle[]>([]);

  const spawnParticles = useCallback((count: number = 7) => {
    const newParticles: FloatingHeartParticle[] = [];

    for (let i = 0; i < count; i++) {
      const id = `h-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
      const x = 50 + (Math.random() * 28 - 14);
      const size = Math.floor(Math.random() * 8) + 12; // 12px - 20px subtle hearts
      const duration = 1.6 + Math.random() * 0.7;
      const delay = i * 0.055 + Math.random() * 0.06;
      const driftX = (Math.random() - 0.5) * 44;
      const rotation = (Math.random() - 0.5) * 24;
      const opacity = 0.55 + Math.random() * 0.35;

      newParticles.push({
        id,
        x,
        size,
        duration,
        delay,
        driftX,
        rotation,
        opacity,
        useAccent: i % 2 === 0,
      });
    }

    setParticles((prev) => [...prev, ...newParticles]);

    window.setTimeout(() => {
      setParticles((prev) => prev.filter((p) => !newParticles.some((np) => np.id === p.id)));
    }, 2700);
  }, []);

  useEffect(() => {
    if (incomingHeart) {
      spawnParticles(incomingHeart.count || 7);
    }
  }, [incomingHeart, spawnParticles]);

  if (particles.length === 0) return null;

  return (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
      {particles.map((p) => (
        <div
          key={p.id}
          className="absolute bottom-[34%]"
          style={{
            left: `${p.x}%`,
            animation: `srishamFloatHeart ${p.duration}s cubic-bezier(0.16, 1, 0.3, 1) ${p.delay}s forwards`,
            opacity: 0,
          }}
        >
          <div style={{ transform: `translateX(${p.driftX}px) rotate(${p.rotation}deg)` }}>
            <Heart
              style={{
                width: `${p.size}px`,
                height: `${p.size}px`,
                color: p.useAccent ? 'var(--accent)' : 'rgba(255, 255, 255, 0.82)',
                fill: p.useAccent ? 'var(--accent)' : 'rgba(255, 255, 255, 0.72)',
                opacity: p.opacity,
              }}
            />
          </div>
        </div>
      ))}

      <style>{`
        @keyframes srishamFloatHeart {
          0% {
            opacity: 0;
            transform: translate3d(0, 8px, 0) scale(0.65);
          }
          18% {
            opacity: 0.9;
            transform: translate3d(0, -24px, 0) scale(1);
          }
          75% {
            opacity: 0.55;
          }
          100% {
            opacity: 0;
            transform: translate3d(0, -190px, 0) scale(1.1);
          }
        }
      `}</style>
    </div>
  );
};
