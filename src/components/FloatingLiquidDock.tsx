/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useCallback, useEffect } from 'react';
import { Disc3, ListMusic, PenTool, MessageSquareText, Palette, Users } from 'lucide-react';

export type DockActionId = 'player' | 'library' | 'canvas' | 'notes' | 'mood' | 'names';

interface FloatingLiquidDockProps {
  activePage: DockActionId | null;
  hidden?: boolean;
  unreadNotesCount?: number;
  dimmed?: boolean;
  onSelectPage: (page: DockActionId) => void;
}

interface DockItem {
  id: DockActionId;
  label: string;
  ariaLabel: string;
  icon: React.FC<{ className?: string }>;
  badgeCount?: number;
}

/**
 * Floating Apple iOS 26 Liquid Glass Navigation Capsule:
 * - Dedicated page link for every feature: Player, Library, Canvas, Notes, Mood, Names
 * - Icon-only at rest; active page expands smoothly to reveal its label
 * - Curved optical glass droplet lens glides between pages in a 350ms spring
 */
export const FloatingLiquidDock: React.FC<FloatingLiquidDockProps> = ({
  activePage,
  hidden = false,
  unreadNotesCount = 0,
  dimmed = false,
  onSelectPage,
}) => {
  const dockRef = useRef<HTMLElement | null>(null);
  const buttonRefs = useRef<Record<DockActionId, HTMLButtonElement | null>>({
    player: null,
    library: null,
    canvas: null,
    notes: null,
    mood: null,
    names: null,
  });

  const [hoveredId, setHoveredId] = useState<DockActionId | null>(null);
  const [lensStyle, setLensStyle] = useState<{
    x: number;
    width: number;
    visible: boolean;
  }>({ x: 0, width: 0, visible: false });

  const items: DockItem[] = [
    {
      id: 'player',
      label: 'Listen',
      ariaLabel: 'Now Playing page',
      icon: Disc3,
    },
    {
      id: 'library',
      label: 'Library',
      ariaLabel: 'Music Library page',
      icon: ListMusic,
    },
    {
      id: 'canvas',
      label: 'Canvas',
      ariaLabel: 'Shared Drawing Canvas page',
      icon: PenTool,
    },
    {
      id: 'notes',
      label: 'Notes',
      ariaLabel:
        unreadNotesCount > 0 ? `Shared Notes page (${unreadNotesCount} unread)` : 'Shared Notes page',
      icon: MessageSquareText,
      badgeCount: activePage !== 'notes' && unreadNotesCount > 0 ? unreadNotesCount : 0,
    },
    {
      id: 'mood',
      label: 'Mood',
      ariaLabel: 'Mood and Atmosphere page',
      icon: Palette,
    },
    {
      id: 'names',
      label: 'Names',
      ariaLabel: 'Listener Names page',
      icon: Users,
    },
  ];

  const targetLensId: DockActionId | null = hoveredId || activePage;

  const updateLensGeometry = useCallback(() => {
    const dockEl = dockRef.current;
    if (!dockEl || !targetLensId) {
      setLensStyle((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const btnEl = buttonRefs.current[targetLensId];
    if (!btnEl) return;

    const dockRect = dockEl.getBoundingClientRect();
    const btnRect = btnEl.getBoundingClientRect();
    setLensStyle({
      x: btnRect.left - dockRect.left,
      width: btnRect.width,
      visible: true,
    });
  }, [targetLensId]);

  useEffect(() => {
    const raf = requestAnimationFrame(updateLensGeometry);
    const settleTimer = window.setTimeout(updateLensGeometry, 240);
    window.addEventListener('resize', updateLensGeometry);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', updateLensGeometry);
    };
  }, [updateLensGeometry, activePage, hidden]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = dockRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    el.style.setProperty('--glass-lx', `${Math.max(6, Math.min(94, px)).toFixed(1)}%`);
    el.style.setProperty('--glass-ly', `${Math.max(10, Math.min(90, py)).toFixed(1)}%`);
  }, []);

  const handlePointerLeave = useCallback(() => {
    setHoveredId(null);
    const el = dockRef.current;
    if (!el) return;
    el.style.setProperty('--glass-lx', '24%');
    el.style.setProperty('--glass-ly', '16%');
  }, []);

  const handlePress = (id: DockActionId) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(10);
      } catch {}
    }
    onSelectPage(id);
  };

  return (
    <div
      aria-hidden={hidden}
      className={`w-full flex items-center justify-center z-30 pt-2.5 shrink-0 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        hidden
          ? 'translate-y-[150%] opacity-0 pointer-events-none'
          : dimmed
          ? 'opacity-10 hover:opacity-95 translate-y-1.5 scale-[0.98]'
          : 'opacity-100 translate-y-0 scale-100'
      }`}
    >
      <nav
        ref={dockRef}
        aria-label="Primary pages"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="liquid-glass-dock liquid-glass-refract max-w-full h-[56px] p-1 rounded-full inline-flex items-center gap-0.5 relative isolate overflow-hidden"
      >
        {/* Curved Optical Liquid Droplet Highlight */}
        <span
          aria-hidden="true"
          className="liquid-dock-lens"
          style={{
            transform: `translate3d(${lensStyle.x}px, 0, 0)`,
            width: `${lensStyle.width}px`,
            opacity: lensStyle.visible ? 1 : 0,
          }}
        />

        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          const isHovered = hoveredId === item.id;

          return (
            <button
              key={item.id}
              ref={(el) => {
                buttonRefs.current[item.id] = el;
              }}
              type="button"
              tabIndex={hidden ? -1 : 0}
              onClick={() => handlePress(item.id)}
              onPointerEnter={() => setHoveredId(item.id)}
              onFocus={() => setHoveredId(item.id)}
              onBlur={() => setHoveredId(null)}
              aria-label={item.ariaLabel}
              aria-current={isActive ? 'page' : undefined}
              className={`glass-press relative z-10 h-[48px] min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center gap-1.5 cursor-pointer select-none whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1.18,0.36,1)] ${
                isActive ? 'px-3.5 sm:px-4' : 'px-2.5 sm:px-3'
              }`}
              style={{
                color: isActive
                  ? 'var(--text-primary)'
                  : isHovered
                  ? 'rgba(255, 255, 255, 0.88)'
                  : 'var(--text-secondary)',
              }}
            >
              <span className="relative flex items-center justify-center shrink-0">
                <Icon className="w-[20px] h-[20px] stroke-[1.75]" />
                {item.badgeCount && item.badgeCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: 'var(--accent)',
                      boxShadow: '0 0 8px var(--glow)',
                    }}
                  />
                ) : null}
              </span>

              {isActive && (
                <span className="text-[12px] font-medium tracking-[-0.01em] animate-in fade-in duration-200">
                  {item.label}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
