/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface LiquidGlassSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  /**
   * 'sheet' = mobile tall glass bottom sheet with drag-to-dismiss handle (32px top radius)
   * 'panel' = desktop (>1024px) embedded right-column glass panel
   */
  variant?: 'sheet' | 'panel';
  children: React.ReactNode;
}

/**
 * Unified Dark Liquid Glass sheet / desktop panel container:
 * - Heavy, damped spring entrance
 * - 32px top border radius on mobile bottom sheet
 * - Real 1:1 pointer drag-to-dismiss gesture on the top grab handle
 * - Zero harsh borders or nested boxes inside — content separates via spacing & opacity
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
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = Date.now();
    setIsDragging(true);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    setDragY(delta);
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {}
    const elapsed = Math.max(1, Date.now() - dragStartTimeRef.current);
    const velocity = dragY / elapsed; // px per ms
    setIsDragging(false);

    if (dragY > 96 || (dragY > 36 && velocity > 0.45)) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  if (!isOpen) return null;

  if (variant === 'panel') {
    return (
      <section
        aria-label={title}
        className="liquid-glass-sheet w-full h-full max-h-[calc(100dvh-64px)] rounded-[32px] flex flex-col overflow-hidden enter-quiet"
      >
        <div className="px-7 pt-6 pb-4 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="type-title truncate">{title}</h2>
            {subtitle && (
              <p className="type-caption mt-1 truncate">{subtitle}</p>
            )}
          </div>
          {headerActions && (
            <div className="flex items-center gap-2 shrink-0">{headerActions}</div>
          )}
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto px-7 pb-6">
          {children}
        </div>

        {footer && (
          <div className="px-7 pt-3 pb-6 shrink-0">{footer}</div>
        )}
      </section>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end items-center">
      {/* Calm darkened scrim (no nested blur on backdrop scrim) */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-black/68 transition-opacity duration-300 ease-out"
        style={{
          opacity: Math.max(0.15, 1 - dragY / 360),
        }}
      />

      {/* Tall Glass Bottom Sheet: 32px top radius, heavy damped spring, drag-to-dismiss */}
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="liquid-glass-sheet relative z-10 w-full max-w-[460px] max-h-[82dvh] rounded-t-[32px] flex flex-col overflow-hidden pb-safe-sheet"
        style={{
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition: isDragging
            ? 'none'
            : 'transform 460ms cubic-bezier(0.22, 1.18, 0.36, 1)',
        }}
      >
        {/* Drag-to-Dismiss Handle Zone */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          style={{ touchAction: 'none' }}
          className="pt-3 pb-2 flex justify-center cursor-grab active:cursor-grabbing shrink-0 select-none"
        >
          <span className="w-10 h-1 rounded-full bg-white/22" aria-hidden="true" />
        </div>

        {/* Sheet Header */}
        <div className="px-6 pt-1 pb-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="type-title truncate">{title}</h2>
            {subtitle && (
              <p className="type-caption mt-1 truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="w-11 h-11 min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-white/62 hover:text-white/92 transition-colors glass-press cursor-pointer"
            >
              <X className="w-[18px] h-[18px] stroke-[1.75]" />
            </button>
          </div>
        </div>

        {/* Scrollable Content (Separated via Spacing & Opacity, Thin Scrollbar) */}
        <div className="thin-scroll flex-1 overflow-y-auto px-6 pb-4">
          {children}
        </div>

        {footer && (
          <div className="px-6 pt-3 pb-2 shrink-0">{footer}</div>
        )}
      </section>
    </div>
  );
};
