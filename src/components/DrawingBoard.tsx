/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { UserIdentity } from '../lib/session-state.js';
import {
  DrawingStroke,
  DrawingPoint,
  LiveCursor,
  ActiveStrokeUpdate,
  DRAWING_PALETTE,
  STROKE_WIDTHS,
} from '../lib/drawing-types.js';
import { Undo2, Trash2, Play, Pause } from 'lucide-react';
import { ArtworkIllustration } from './ArtworkIllustration.js';

interface MiniPlayerInfo {
  track: { title: string; artist: string; albumArtUrl?: string };
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  onPlayPause: () => void;
  onOpenPlayer?: () => void;
}

interface DrawingBoardProps {
  myIdentity: UserIdentity;
  partnerConnected: boolean;
  partnerName?: string;
  strokes: DrawingStroke[];
  partnerActiveStroke: ActiveStrokeUpdate | null;
  partnerCursor: LiveCursor | null;
  miniPlayer?: MiniPlayerInfo;
  onSendStroke: (stroke: DrawingStroke) => void;
  onSendActiveStroke: (stroke: ActiveStrokeUpdate) => void;
  onSendCursor: (cursor: { x: number; y: number; isDrawing: boolean; color?: string }) => void;
  onUndo: () => void;
  onClear: () => void;
}

export const DrawingBoard: React.FC<DrawingBoardProps> = ({
  myIdentity,
  partnerConnected,
  partnerName,
  strokes,
  partnerActiveStroke,
  partnerCursor,
  miniPlayer,
  onSendStroke,
  onSendActiveStroke,
  onSendCursor,
  onUndo,
  onClear,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  // High-performance offscreen backing canvas for committed strokes
  const backingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const [selectedColor, setSelectedColor] = useState<string>('#60a5fa');
  const [selectedWidthIndex, setSelectedWidthIndex] = useState<number>(1); // medium default
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  const currentStrokeId = useRef<string>('');
  const currentStrokePoints = useRef<DrawingPoint[]>([]);
  const lastActiveStreamTime = useRef<number>(0);

  const currentWidth = STROKE_WIDTHS[selectedWidthIndex].size;
  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const resolvedPartnerName = partnerName || (partnerIdentity === 'HER' ? 'Her' : 'Him');

  const formatMiniTime = (ms: number) => {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
  };

  const formatMiniRemaining = (remainingMs: number) => {
    const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `-${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
  };

  // Helper to draw a single stroke smoothly with quadratic bezier smoothing and dot support
  const drawStrokeOnCtx = (
    ctx: CanvasRenderingContext2D,
    points: DrawingPoint[],
    color: string,
    width: number,
    w: number,
    h: number
  ) => {
    if (!points || points.length === 0) return;

    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(width, 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Single dot (e.g. quick tap or stipple)
    if (points.length === 1) {
      const radius = Math.max(width / 2, 2.5);
      ctx.beginPath();
      ctx.arc(points[0].x * w, points[0].y * h, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      return;
    }

    // 2. Micro stroke or two identical/near-identical points
    if (points.length === 2) {
      const distSq = (points[0].x - points[1].x) ** 2 + (points[0].y - points[1].y) ** 2;
      if (distSq < 0.0000005) {
        const radius = Math.max(width / 2, 2.5);
        ctx.beginPath();
        ctx.arc(points[0].x * w, points[0].y * h, radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(points[0].x * w, points[0].y * h);
      ctx.lineTo(points[1].x * w, points[1].y * h);
      ctx.stroke();
      return;
    }

    // 3. Multi-point path with quadratic curve smoothing between midpoints for natural ink feel
    ctx.beginPath();
    ctx.moveTo(points[0].x * w, points[0].y * h);

    for (let i = 1; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      const midX = ((p1.x + p2.x) / 2) * w;
      const midY = ((p1.y + p2.y) / 2) * h;
      ctx.quadraticCurveTo(p1.x * w, p1.y * h, midX, midY);
    }

    const last = points[points.length - 1];
    ctx.lineTo(last.x * w, last.y * h);
    ctx.stroke();
  };

  // Redraw the cached offscreen backing canvas for all committed strokes
  const redrawBackingCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    if (w <= 0 || h <= 0) return;

    if (!backingCanvasRef.current) {
      backingCanvasRef.current = document.createElement('canvas');
    }
    const backingCanvas = backingCanvasRef.current;
    if (backingCanvas.width !== w || backingCanvas.height !== h) {
      backingCanvas.width = w;
      backingCanvas.height = h;
    }

    const bCtx = backingCanvas.getContext('2d');
    if (!bCtx) return;
    bCtx.clearRect(0, 0, w, h);

    // Draw all completed strokes onto the backing offscreen canvas
    for (const stroke of strokes) {
      drawStrokeOnCtx(bCtx, stroke.points, stroke.color, stroke.width * (w / 340), w, h);
    }
  }, [strokes]);

  // Fast composite redraw on visible canvas: Blit backing canvas + live transient strokes
  const redrawMainCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    if (w <= 0 || h <= 0) return;

    ctx.clearRect(0, 0, w, h);

    // 1. Blit cached completed strokes in a single hardware-accelerated drawImage call
    if (backingCanvasRef.current) {
      ctx.drawImage(backingCanvasRef.current, 0, 0);
    }

    // 2. Draw partner's live active in-progress stroke if currently drawing
    if (partnerActiveStroke && partnerActiveStroke.points && partnerActiveStroke.points.length > 0) {
      if (!strokes.some((s) => s.id === partnerActiveStroke.id)) {
        drawStrokeOnCtx(
          ctx,
          partnerActiveStroke.points,
          partnerActiveStroke.color,
          partnerActiveStroke.width * (w / 340),
          w,
          h
        );
      }
    }

    // 3. Draw local active in-progress stroke under finger
    if (isDrawing && currentStrokePoints.current.length > 0) {
      drawStrokeOnCtx(
        ctx,
        currentStrokePoints.current,
        selectedColor,
        currentWidth * (w / 340),
        w,
        h
      );
    }
  }, [strokes, partnerActiveStroke, isDrawing, selectedColor, currentWidth]);

  // Batch visible canvas redraws on requestAnimationFrame to protect 60-120fps display refresh
  const scheduleMainRedraw = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      redrawMainCanvas();
    });
  }, [redrawMainCanvas]);

  // Redraw backing cache whenever strokes array changes
  useEffect(() => {
    redrawBackingCanvas();
    redrawMainCanvas();
  }, [redrawBackingCanvas, redrawMainCanvas]);

  // Redraw when partner active stroke updates
  useEffect(() => {
    scheduleMainRedraw();
  }, [partnerActiveStroke, scheduleMainRedraw]);

  // Handle high-DPI resize cleanly with ResizeObserver
  useEffect(() => {
    const updateSize = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      redrawBackingCanvas();
      redrawMainCanvas();
    };

    updateSize();
    window.addEventListener('resize', updateSize);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(() => {
        updateSize();
      });
      ro.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener('resize', updateSize);
      if (ro) ro.disconnect();
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [redrawBackingCanvas, redrawMainCanvas]);

  // Convert touch/pointer position into normalized 0.0 - 1.0 coordinates
  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): DrawingPoint | null => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const pt = getNormalizedPoint(e);
    if (!pt) return;

    const strokeId = `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    currentStrokeId.current = strokeId;
    currentStrokePoints.current = [pt];
    setIsDrawing(true);
    redrawMainCanvas();

    // Broadcast stroke start immediately
    onSendActiveStroke({
      id: strokeId,
      points: [pt],
      color: selectedColor,
      width: currentWidth,
      author: myIdentity,
      isEnd: false,
    });
    onSendCursor({ x: pt.x, y: pt.y, isDrawing: true, color: selectedColor });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    e.preventDefault();

    const pt = getNormalizedPoint(e);
    if (!pt) return;

    const pts = currentStrokePoints.current;
    const last = pts[pts.length - 1];

    // Filter out true duplicate points only, preserving micro dots & fine details
    const dx = pt.x - last.x;
    const dy = pt.y - last.y;
    if (dx === 0 && dy === 0) return;
    if (dx * dx + dy * dy < 0.0000002) return;

    pts.push(pt);
    scheduleMainRedraw();

    // Stream points live to partner at 60fps (~16ms) with zero dropped dots
    const now = Date.now();
    if (now - lastActiveStreamTime.current > 16) {
      lastActiveStreamTime.current = now;
      onSendActiveStroke({
        id: currentStrokeId.current,
        points: [...pts],
        color: selectedColor,
        width: currentWidth,
        author: myIdentity,
        isEnd: false,
      });
      onSendCursor({ x: pt.x, y: pt.y, isDrawing: true, color: selectedColor });
    }
  };

  const finishDrawing = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    if (e) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    setIsDrawing(false);

    const pts = currentStrokePoints.current;
    if (pts.length > 0) {
      const finalStroke: DrawingStroke = {
        id: currentStrokeId.current || `s-${Date.now()}`,
        points: [...pts],
        color: selectedColor,
        width: currentWidth,
        author: myIdentity,
        timestamp: Date.now(),
      };

      // Notify final commit to both active stream and permanent storage
      onSendActiveStroke({
        id: finalStroke.id,
        points: finalStroke.points,
        color: finalStroke.color,
        width: finalStroke.width,
        author: myIdentity,
        isEnd: true,
      });
      onSendStroke(finalStroke);
    }

    currentStrokePoints.current = [];
    currentStrokeId.current = '';
    onSendCursor({ x: -1, y: -1, isDrawing: false });
    redrawMainCanvas();
  };

  const handleCycleStrokeWidth = () => {
    setSelectedWidthIndex((prev) => (prev + 1) % STROKE_WIDTHS.length);
  };

  return (
    <div className="w-full flex-1 min-h-0 flex flex-col items-center justify-between gap-3.5 select-none">
      {/* Full-Height Etched Liquid Glass Drawing Slate */}
      <div
        ref={containerRef}
        className="relative w-full flex-1 min-h-[240px] rounded-[24px] overflow-hidden touch-none select-none"
        style={{
          backgroundColor: 'rgba(6, 6, 10, 0.56)',
          boxShadow:
            'inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -1px 0 rgba(0, 0, 0, 0.4), inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
          backgroundImage:
            'radial-gradient(circle, rgba(255, 255, 255, 0.10) 1.15px, transparent 1.15px)',
          backgroundSize: '24px 24px',
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrawing}
          onPointerCancel={finishDrawing}
          className="absolute inset-0 w-full h-full cursor-crosshair touch-none select-none"
          style={{ touchAction: 'none' }}
        />

        {/* Quiet live partner connection whisper in top-left corner when empty */}
        {strokes.length === 0 && !isDrawing && !partnerActiveStroke && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
            <p className="text-[13px] font-medium text-white/36">
              {partnerConnected
                ? `Draw anywhere — ${resolvedPartnerName} sees every stroke live`
                : `Sketch something for ${resolvedPartnerName}`}
            </p>
          </div>
        )}

        {/* Partner Live Floating Cursor */}
        {partnerCursor && partnerCursor.x >= 0 && partnerCursor.y >= 0 && (
          <div
            className="absolute pointer-events-none z-30 transition-transform duration-75 ease-out flex items-center gap-1.5"
            style={{
              left: `${partnerCursor.x * 100}%`,
              top: `${partnerCursor.y * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <div
              className="w-3 h-3 rounded-full border border-white/85"
              style={{
                backgroundColor: partnerCursor.color || 'var(--accent)',
                boxShadow: '0 0 10px var(--glow)',
              }}
            />
            <span className="liquid-glass-inner px-2.5 py-0.5 rounded-full text-[10px] font-medium text-white/92">
              {resolvedPartnerName}
            </span>
          </div>
        )}
      </div>

      {/* Apple PencilKit-Inspired Liquid Glass Tool Capsule */}
      <div className="liquid-glass-inner w-full max-w-[520px] px-3.5 py-2 rounded-full flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto py-0.5 px-0.5">
          {DRAWING_PALETTE.map((swatch) => {
            const isSelected = selectedColor === swatch.color;
            return (
              <button
                key={swatch.id}
                type="button"
                onClick={() => setSelectedColor(swatch.color)}
                aria-label={`Select ${swatch.label} color`}
                className={`w-7 h-7 rounded-full shrink-0 transition-transform active:scale-90 cursor-pointer ${
                  isSelected
                    ? 'scale-110 ring-2 ring-white/90 ring-offset-2 ring-offset-[#0a0a0e]'
                    : 'opacity-80 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: swatch.color,
                  boxShadow: isSelected
                    ? '0 4px 12px rgba(0,0,0,0.45), inset 0 1px 1px rgba(255,255,255,0.45)'
                    : 'inset 0 1px 1px rgba(255,255,255,0.3)',
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCycleStrokeWidth}
            aria-label={`Brush size: ${STROKE_WIDTHS[selectedWidthIndex].label}`}
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.10] flex items-center justify-center cursor-pointer glass-press"
          >
            <span
              className="rounded-full bg-white/92 block"
              style={{
                width: `${Math.max(4, currentWidth)}px`,
                height: `${Math.max(4, currentWidth)}px`,
              }}
            />
          </button>

          <button
            type="button"
            onClick={onUndo}
            aria-label="Undo last stroke"
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.10] text-white/75 hover:text-white/95 flex items-center justify-center cursor-pointer glass-press"
          >
            <Undo2 className="w-4 h-4 stroke-[1.75]" />
          </button>

          {confirmClear ? (
            <div className="flex items-center gap-1 pl-1">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2.5 py-1.5 min-h-[36px] rounded-full text-[11px] font-medium text-white/75 hover:bg-white/[0.10] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1.5 min-h-[36px] rounded-full text-[11px] font-medium bg-rose-500/80 text-white hover:bg-rose-500 cursor-pointer"
              >
                Clear
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              aria-label="Clear canvas"
              className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/[0.10] text-white/64 hover:text-white/95 flex items-center justify-center cursor-pointer glass-press"
            >
              <Trash2 className="w-4 h-4 stroke-[1.75]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
