/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';

interface LiquidGlassSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  variant?: 'sheet' | 'panel';
  children: React.ReactNode;
}

/**
 * Blurred modal sheet (one of the 3 permitted blurred surfaces) with 20px radius,
 * origin-aware entrance from the bottom, 1:1 pointer drag with upward rubber-banding
 * and velocity fling dismissal, plus generous 24px internal breathing room.
 */
export const LiquidGlassSheet: React.FC<LiquidGlassSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  headerActions,
  footer,
  variant = 'sheet',
  children,
}) => {
  const prefersReduced = useReducedMotion();
  const [dragY, setDragY] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartYRef = useRef<number>(0);
  const dragStartTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setDragY(0);
      setIsDragging(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || variant !== 'sheet') return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, variant, onClose]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (variant !== 'sheet') return;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = Date.now();
    setIsDragging(true);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dy = e.clientY - dragStartYRef.current;
    // Downward pull follows 1:1; upward pull applies natural 0.25x rubber-band resistance
    const nextDragY = dy >= 0 ? dy : -Math.min(26, Math.abs(dy) * 0.25);
    setDragY(nextDragY);
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {}
    const elapsed = Math.max(1, Date.now() - dragStartTimeRef.current);
    const velocity = Math.max(0, dragY) / elapsed;
    setIsDragging(false);

    if (dragY > 88 || (dragY > 30 && velocity > 0.42)) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  if (variant === 'panel') {
    if (!isOpen) return null;
    return (
      <motion.section
        aria-label={title}
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 34 }}
        className="lg-sheet flex h-full max-h-[calc(100dvh-64px)] w-full flex-col overflow-hidden rounded-[20px]"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 px-6 pb-4 pt-6">
          <div className="min-w-0">
            <h2 className="type-title truncate">{title}</h2>
            {subtitle && <p className="type-caption mt-1 truncate">{subtitle}</p>}
          </div>
          {headerActions && (
            <div className="flex shrink-0 items-center gap-2">{headerActions}</div>
          )}
        </div>

        <div className="scrollbar-subtle flex-1 overflow-y-auto px-6 pb-6">
          {children}
        </div>

        {footer && <div className="shrink-0 px-6 pb-6 pt-3">{footer}</div>}
      </motion.section>
    );
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-end">
          <motion.div
            aria-hidden="true"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: Math.max(0.15, 1 - Math.max(0, dragY) / 360) }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/70"
          />

          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={prefersReduced ? false : { y: 48, opacity: 0.4 }}
            animate={{ y: dragY, opacity: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { y: 64, opacity: 0 }}
            transition={
              isDragging
                ? { duration: 0 }
                : { type: 'spring', stiffness: 410, damping: 35, mass: 0.78 }
            }
            className="lg-sheet relative z-10 flex max-h-[86dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[20px]"
            style={{
              paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
            }}
          >
            <div
              onPointerDown={handleDragStart}
              onPointerMove={handleDragMove}
              onPointerUp={handleDragEnd}
              onPointerCancel={handleDragEnd}
              style={{ touchAction: 'none' }}
              className="flex shrink-0 cursor-grab select-none justify-center pb-2 pt-3.5 active:cursor-grabbing"
            >
              <span className="h-1 w-10 rounded-full bg-white/24" aria-hidden="true" />
            </div>

            <div className="flex shrink-0 items-start justify-between gap-3 px-6 pb-4 pt-1">
              <div className="min-w-0">
                <h2 className="type-title truncate">{title}</h2>
                {subtitle && <p className="type-caption mt-1 truncate">{subtitle}</p>}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {headerActions}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={`Close ${title}`}
                  className="glass-press -mr-2 flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-white/62 hover:text-white"
                >
                  <X className="h-5 w-5" strokeWidth={1.6} />
                </button>
              </div>
            </div>

            <div className="scrollbar-subtle flex-1 overflow-y-auto px-6 pb-5">
              {children}
            </div>

            {footer && <div className="shrink-0 px-6 pb-2 pt-3">{footer}</div>}
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
};
