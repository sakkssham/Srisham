/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Disc3,
  ListMusic,
  PenTool,
  MessageSquareText,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  detectSvgBackdropFilterSupport,
  generateDisplacementMapDataUrl,
} from '../lib/liquid-glass-sdf.js';
import {
  applyRubberBand,
  computeSquashStretch,
  DRAG_FOLLOW_SPRING,
  PRESS_LIFT_SPRING,
  projectTabLandingIndex,
  RELEASE_SNAP_SPRING,
  stepSpring,
} from '../lib/tab-bar-physics.js';

export type DockPage = 'player' | 'library' | 'canvas' | 'notes' | 'mood' | 'names';
export type DockActionId = DockPage;

interface FloatingLiquidDockProps {
  activePage: DockPage | null;
  onSelectPage: (page: DockPage) => void;
  hasUnreadNotes?: boolean;
  unreadNotesCount?: number;
  isFocusMode?: boolean;
  dimmed?: boolean;
  hidden?: boolean;
  minimized?: boolean;
}

interface DockItemConfig {
  id: DockPage;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const DOCK_ITEMS: DockItemConfig[] = [
  { id: 'player', label: 'Listen', Icon: Disc3 },
  { id: 'library', label: 'Library', Icon: ListMusic },
  { id: 'canvas', label: 'Canvas', Icon: PenTool },
  { id: 'notes', label: 'Notes', Icon: MessageSquareText },
  { id: 'mood', label: 'Mood', Icon: Sparkles },
  { id: 'names', label: 'Names', Icon: Users },
];

const DEFAULT_BAR_HEIGHT = 64;
const LENS_INSET_Y = 5;
const INNER_PADDING_X = 5;
const LIFT_SCALE = 1.22;

export const FloatingLiquidDock: React.FC<FloatingLiquidDockProps> = ({
  activePage,
  onSelectPage,
  hasUnreadNotes = false,
  unreadNotesCount = 0,
  isFocusMode = false,
  dimmed = false,
  hidden = false,
  minimized = false,
}) => {
  const showUnreadDot = hasUnreadNotes || unreadNotesCount > 0;
  const isFadedOut = isFocusMode || dimmed || hidden;
  const uid = useId().replace(/:/g, '');
  const barFilterId = `lg-bar-${uid}`;
  const lensRestFilterId = `lg-lens-rest-${uid}`;
  const lensLiftFilterId = `lg-lens-lift-${uid}`;

  const barRef = useRef<HTMLDivElement | null>(null);
  const lensRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [barWidth, setBarWidth] = useState(350);
  const [barHeight, setBarHeight] = useState(DEFAULT_BAR_HEIGHT);
  const [svgRefractionEnabled, setSvgRefractionEnabled] = useState(false);
  const [barMapUrl, setBarMapUrl] = useState<string | null>(null);
  const [lensMapUrl, setLensMapUrl] = useState<string | null>(null);
  const [isLifted, setIsLifted] = useState(false);

  const lensHeight = Math.max(42, barHeight - LENS_INSET_Y * 2);

  const activeIndex = Math.max(
    0,
    DOCK_ITEMS.findIndex((item) => item.id === activePage)
  );
  const tabCount = DOCK_ITEMS.length;
  const innerWidth = Math.max(120, barWidth - INNER_PADDING_X * 2);
  const tabWidth = innerWidth / tabCount;

  // Mutable physics state for zero-re-render 60fps animation loop
  const physRef = useRef({
    x: activeIndex * tabWidth,
    vx: 0,
    targetX: activeIndex * tabWidth,
    scale: 1,
    vScale: 0,
    targetScale: 1,
    dragging: false,
    pointerId: -1,
    dragOriginX: 0,
    lastPointerX: 0,
    lastPointerTime: 0,
    pointerVx: 0,
    movedDuringPointer: false,
    lastHapticIndex: activeIndex,
    rafId: 0,
    lastFrameTime: 0,
  });

  // Detect Chromium SVG backdrop-filter support once on mount & media changes
  useEffect(() => {
    const evaluate = () => {
      setSvgRefractionEnabled(detectSvgBackdropFilterSupport());
    };
    evaluate();
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const rtQuery = window.matchMedia('(prefers-reduced-transparency: reduce)');
    rmQuery.addEventListener?.('change', evaluate);
    rtQuery.addEventListener?.('change', evaluate);
    return () => {
      rmQuery.removeEventListener?.('change', evaluate);
      rtQuery.removeEventListener?.('change', evaluate);
    };
  }, []);

  // Measure bar width & height via ResizeObserver
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setBarWidth(Math.round(rect.width));
      }
      if (rect.height > 0) {
        setBarHeight(Math.round(rect.height));
      }
    };
    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Regenerate SDF displacement maps whenever bar dimensions change (Chromium path)
  useEffect(() => {
    if (!svgRefractionEnabled || barWidth <= 0 || barHeight <= 0) {
      setBarMapUrl(null);
      setLensMapUrl(null);
      return;
    }
    const nextBarMap = generateDisplacementMapDataUrl(
      barWidth,
      barHeight,
      barHeight / 2,
      18
    );
    const nextLensMap = generateDisplacementMapDataUrl(
      Math.max(44, Math.round(tabWidth)),
      lensHeight,
      lensHeight / 2,
      14
    );
    setBarMapUrl(nextBarMap);
    setLensMapUrl(nextLensMap);
  }, [svgRefractionEnabled, barWidth, barHeight, tabWidth, lensHeight]);

  // Apply lens transform directly to DOM without React re-renders
  const applyLensTransform = useCallback((x: number, scale: number, vx: number, active: boolean) => {
    const el = lensRef.current;
    if (!el) return;
    const { scaleX, scaleY } = active ? computeSquashStretch(vx) : { scaleX: 1, scaleY: 1 };
    const sx = scale * scaleX;
    const sy = scale * scaleY;
    const tx = INNER_PADDING_X + x;
    el.style.transform = `translate3d(${tx.toFixed(2)}px, 0px, 0px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    el.style.willChange = active ? 'transform' : 'auto';
  }, []);

  // Start / continue requestAnimationFrame spring loop
  const kickSpringLoop = useCallback(() => {
    const p = physRef.current;
    if (p.rafId) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      p.x = p.targetX;
      p.vx = 0;
      p.scale = p.targetScale;
      p.vScale = 0;
      applyLensTransform(p.x, p.scale, 0, false);
      return;
    }

    p.lastFrameTime = performance.now();

    const tick = (now: number) => {
      const dt = (now - p.lastFrameTime) / 1000;
      p.lastFrameTime = now;

      const xSpring = p.dragging ? DRAG_FOLLOW_SPRING : RELEASE_SNAP_SPRING;
      const nextX = stepSpring(p.x, p.vx, p.targetX, xSpring, dt, 0.08);
      const nextScale = stepSpring(
        p.scale,
        p.vScale,
        p.targetScale,
        PRESS_LIFT_SPRING,
        dt,
        0.002
      );

      p.x = nextX.value;
      p.vx = nextX.velocity;
      p.scale = nextScale.value;
      p.vScale = nextScale.velocity;

      const keepRunning = p.dragging || !nextX.settled || !nextScale.settled;
      applyLensTransform(p.x, p.scale, p.vx, keepRunning);

      if (keepRunning) {
        p.rafId = requestAnimationFrame(tick);
      } else {
        p.rafId = 0;
      }
    };

    p.rafId = requestAnimationFrame(tick);
  }, [applyLensTransform]);

  // Keep lens synced when activePage or barWidth changes externally
  useEffect(() => {
    const p = physRef.current;
    const nextTarget = activeIndex * tabWidth;
    p.targetX = nextTarget;
    p.lastHapticIndex = activeIndex;
    if (!p.dragging) {
      if (Math.abs(p.x - nextTarget) > barWidth) {
        p.x = nextTarget;
        p.vx = 0;
        applyLensTransform(p.x, p.scale, 0, false);
      } else {
        kickSpringLoop();
      }
    }
  }, [activeIndex, tabWidth, barWidth, applyLensTransform, kickSpringLoop]);

  // Cleanup animation frame on unmount
  useEffect(() => {
    return () => {
      if (physRef.current.rafId) {
        cancelAnimationFrame(physRef.current.rafId);
      }
    };
  }, []);

  const getRelativePointerX = (clientX: number): number => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return clientX - rect.left - INNER_PADDING_X - tabWidth / 2;
  };

  const triggerHapticTick = () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
    } catch {
      // Ignore unsupported vibration errors
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const el = barRef.current;
    if (!el) return;

    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events may not support capture
    }

    const p = physRef.current;
    const maxLensX = Math.max(0, (tabCount - 1) * tabWidth);
    const pointerLensX = applyRubberBand(getRelativePointerX(e.clientX), 0, maxLensX, 0.3);

    p.dragging = true;
    p.pointerId = e.pointerId;
    p.dragOriginX = e.clientX;
    p.lastPointerX = e.clientX;
    p.lastPointerTime = performance.now();
    p.pointerVx = 0;
    p.movedDuringPointer = false;
    p.targetX = pointerLensX;
    p.targetScale = LIFT_SCALE;

    setIsLifted(true);
    kickSpringLoop();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = physRef.current;
    if (!p.dragging || p.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dt = Math.max(0.004, (now - p.lastPointerTime) / 1000);
    const dx = e.clientX - p.lastPointerX;
    const instantVx = dx / dt;
    // Exponential smoothing for clean release velocity projection
    p.pointerVx = p.pointerVx * 0.65 + instantVx * 0.35;
    p.lastPointerX = e.clientX;
    p.lastPointerTime = now;

    if (Math.abs(e.clientX - p.dragOriginX) > 4) {
      p.movedDuringPointer = true;
    }

    const maxLensX = Math.max(0, (tabCount - 1) * tabWidth);
    const clampedX = applyRubberBand(getRelativePointerX(e.clientX), 0, maxLensX, 0.3);
    p.targetX = clampedX;

    // Live tab switching as the lens crosses each tab center
    const hoveredIndex = Math.max(
      0,
      Math.min(tabCount - 1, Math.round(clampedX / tabWidth))
    );
    if (hoveredIndex !== p.lastHapticIndex) {
      p.lastHapticIndex = hoveredIndex;
      triggerHapticTick();
      const targetItem = DOCK_ITEMS[hoveredIndex];
      if (targetItem && targetItem.id !== activePage) {
        onSelectPage(targetItem.id);
      }
    }

    kickSpringLoop();
  };

  const finishPointerInteraction = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const p = physRef.current;
    if (!p.dragging || p.pointerId !== e.pointerId) return;

    try {
      barRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }

    p.dragging = false;
    p.pointerId = -1;
    p.targetScale = 1;
    setIsLifted(false);

    let nextIndex = activeIndex;
    if (!cancelled) {
      if (p.movedDuringPointer) {
        nextIndex = projectTabLandingIndex(p.x, p.pointerVx, tabWidth, tabCount);
      } else {
        // Simple tap: snap directly to tapped slot
        const tapLensX = getRelativePointerX(e.clientX);
        nextIndex = Math.max(0, Math.min(tabCount - 1, Math.round(tapLensX / tabWidth)));
      }
    }

    p.targetX = nextIndex * tabWidth;
    p.lastHapticIndex = nextIndex;
    const chosen = DOCK_ITEMS[nextIndex];
    if (chosen && chosen.id !== activePage) {
      triggerHapticTick();
      onSelectPage(chosen.id);
    }

    kickSpringLoop();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let targetIndex = activeIndex;
    if (e.key === 'ArrowRight') {
      targetIndex = (activeIndex + 1) % tabCount;
    } else if (e.key === 'ArrowLeft') {
      targetIndex = (activeIndex - 1 + tabCount) % tabCount;
    } else if (e.key === 'Home') {
      targetIndex = 0;
    } else if (e.key === 'End') {
      targetIndex = tabCount - 1;
    } else {
      return;
    }

    e.preventDefault();
    const nextItem = DOCK_ITEMS[targetIndex];
    if (nextItem) {
      onSelectPage(nextItem.id);
      tabButtonRefs.current[targetIndex]?.focus();
    }
  };

  const useSvgFilter = Boolean(svgRefractionEnabled && barMapUrl && lensMapUrl);

  const barBackdropStyle: React.CSSProperties | undefined = useSvgFilter
    ? {
        backdropFilter: `url(#${barFilterId})`,
        WebkitBackdropFilter: `url(#${barFilterId})`,
      }
    : undefined;

  const lensBackdropStyle: React.CSSProperties = {
    width: `${tabWidth}px`,
    height: `${lensHeight}px`,
    top: `${LENS_INSET_Y}px`,
    ...(useSvgFilter
      ? {
          backdropFilter: `url(#${isLifted ? lensLiftFilterId : lensRestFilterId})`,
          WebkitBackdropFilter: `url(#${isLifted ? lensLiftFilterId : lensRestFilterId})`,
        }
      : {}),
  };

  return (
    <>
      {/* Dynamic SDF SVG filters for Chromium backdrop-filter refraction */}
      {useSvgFilter && barMapUrl && lensMapUrl && (
        <svg
          aria-hidden="true"
          focusable="false"
          style={{
            position: 'fixed',
            width: 0,
            height: 0,
            pointerEvents: 'none',
            opacity: 0,
          }}
        >
          <defs>
            {/* 1. Outer bar filter (scale=20) */}
            <filter
              id={barFilterId}
              x="0"
              y="0"
              width={barWidth}
              height={barHeight}
              filterUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="blurred" />
              <feImage
                href={barMapUrl}
                x="0"
                y="0"
                width={barWidth}
                height={barHeight}
                preserveAspectRatio="none"
                result="dispMap"
              />
              <feDisplacementMap
                in="blurred"
                in2="dispMap"
                scale="20"
                xChannelSelector="R"
                yChannelSelector="G"
                result="refracted"
              />
              <feColorMatrix in="refracted" type="saturate" values="1.65" />
            </filter>

            {/* 2. Resting selection lens filter (scale=40) */}
            <filter
              id={lensRestFilterId}
              x="0"
              y="0"
              width={Math.round(tabWidth)}
              height={lensHeight}
              filterUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.4" result="blurred" />
              <feImage
                href={lensMapUrl}
                x="0"
                y="0"
                width={Math.round(tabWidth)}
                height={lensHeight}
                preserveAspectRatio="none"
                result="dispMap"
              />
              <feDisplacementMap
                in="blurred"
                in2="dispMap"
                scale="40"
                xChannelSelector="R"
                yChannelSelector="G"
                result="refracted"
              />
              <feColorMatrix in="refracted" type="saturate" values="1.8" />
            </filter>

            {/* 3. Lifted selection lens filter (scale=44) */}
            <filter
              id={lensLiftFilterId}
              x="0"
              y="0"
              width={Math.round(tabWidth)}
              height={lensHeight}
              filterUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.2" result="blurred" />
              <feImage
                href={lensMapUrl}
                x="0"
                y="0"
                width={Math.round(tabWidth)}
                height={lensHeight}
                preserveAspectRatio="none"
                result="dispMap"
              />
              <feDisplacementMap
                in="blurred"
                in2="dispMap"
                scale="44"
                xChannelSelector="R"
                yChannelSelector="G"
                result="refracted"
              />
              <feColorMatrix in="refracted" type="saturate" values="1.9" />
            </filter>
          </defs>
        </svg>
      )}

      {/* Floating capsule tab bar — scale-aware height and safe-area clearance */}
      <nav
        aria-label="Primary navigation"
        className={`fixed left-3 right-3 sm:left-4 sm:right-4 z-40 mx-auto max-w-[520px] select-none transition-opacity duration-300 ${
          isFadedOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        style={{
          bottom: 'var(--dock-bottom, calc(18px + env(safe-area-inset-bottom, 0px)))',
        }}
      >
        <div
          ref={barRef}
          role="tablist"
          aria-orientation="horizontal"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointerInteraction(e, false)}
          onPointerCancel={(e) => finishPointerInteraction(e, true)}
          onKeyDown={handleKeyDown}
          className={`lg-tab-bar rounded-full touch-none cursor-grab active:cursor-grabbing ${
            useSvgFilter ? '' : 'lg-tab-bar-frosted'
          }`}
          style={{
            height: 'var(--dock-height, 64px)',
            paddingLeft: `${INNER_PADDING_X}px`,
            paddingRight: `${INNER_PADDING_X}px`,
            transform: minimized
              ? 'translate3d(0, 8px, 0) scale(0.9)'
              : 'translate3d(0, 0, 0) scale(1)',
            ...barBackdropStyle,
          }}
        >
          {/* Floating Liquid Glass selection lens */}
          <div
            ref={lensRef}
            aria-hidden="true"
            className={`lg-tab-lens ${useSvgFilter ? '' : 'lg-tab-lens-frosted'}`}
            style={{
              ...lensBackdropStyle,
              opacity: activePage ? 1 : 0,
            }}
          />

          {/* 6 tab destinations */}
          <div className="relative z-10 grid h-full grid-cols-6 items-center">
            {DOCK_ITEMS.map(({ id, label, Icon }, index) => {
              const isActive = activePage === id;
              const showUnread = id === 'notes' && showUnreadDot && !isActive;

              return (
                <button
                  key={id}
                  ref={(node) => {
                    tabButtonRefs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive || (!activePage && index === 0) ? 0 : -1}
                  onClick={(e) => {
                    // Pointer-up handles mouse/touch drag & tap; keyboard clicks still work here
                    if (e.detail === 0) {
                      onSelectPage(id);
                    }
                  }}
                  className="relative flex h-full min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-full focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  style={{
                    color: isActive ? 'var(--accent)' : 'rgba(255, 255, 255, 0.72)',
                  }}
                >
                  <span
                    className="relative flex items-center justify-center transition-transform duration-150"
                    style={{
                      transform: isActive ? 'scale(1.06)' : 'scale(1)',
                    }}
                  >
                    <Icon className="h-[20px] w-[20px] sm:h-[22px] sm:w-[22px]" strokeWidth={1.6} />
                    {showUnread && (
                      <span
                        className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-[var(--accent)]"
                        aria-label="Unread notes"
                      />
                    )}
                  </span>
                  <span
                    className="text-[11px] sm:text-[12px] font-medium leading-none tracking-[-0.01em] transition-opacity duration-200"
                    style={{
                      opacity: minimized ? 0 : isActive ? 1 : 0.78,
                    }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    </>
  );
};
