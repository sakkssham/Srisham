/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DrawingStroke, DrawingPoint, ActiveStrokeUpdate } from './drawing-types.js';

export interface KeepsakePostcardOptions {
  strokes: DrawingStroke[];
  partnerActiveStroke?: ActiveStrokeUpdate | null;
  trackTitle: string;
  trackArtist: string;
  albumArtUrl?: string;
  accentColor: string;
  secondaryColor: string;
  listenerNames: { SAKSHAM: string; HER: string };
  partnerConnected: boolean;
  timestamp?: Date;
}

export function formatKeepsakeTimestamp(date: Date = new Date()): string {
  const datePart = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

export function buildKeepsakeFilename(trackTitle: string, date: Date = new Date()): string {
  const slug = (trackTitle || 'moment')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'moment';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `srisham-${slug}-${yyyy}${mm}${dd}.png`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: DrawingPoint[],
  color: string,
  width: number,
  offsetX: number,
  offsetY: number,
  w: number,
  h: number
) {
  if (!points || points.length === 0) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(width, 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    const r = Math.max(width / 2, 3);
    ctx.beginPath();
    ctx.arc(offsetX + points[0].x * w, offsetY + points[0].y * h, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (points.length === 2) {
    ctx.beginPath();
    ctx.moveTo(offsetX + points[0].x * w, offsetY + points[0].y * h);
    ctx.lineTo(offsetX + points[1].x * w, offsetY + points[1].y * h);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(offsetX + points[0].x * w, offsetY + points[0].y * h);
  for (let i = 1; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const midX = offsetX + ((p1.x + p2.x) / 2) * w;
    const midY = offsetY + ((p1.y + p2.y) / 2) * h;
    ctx.quadraticCurveTo(offsetX + p1.x * w, offsetY + p1.y * h, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(offsetX + last.x * w, offsetY + last.y * h);
  ctx.stroke();
  ctx.restore();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped.trimEnd()}…`;
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url || !url.trim()) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const timeout = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Composites the live shared drawing, currently playing album art, song title,
 * listener names, and timestamp into a crisp 1080x1440 Dark Apple Liquid Glass postcard PNG.
 */
export async function renderKeepsakePostcard(options: KeepsakePostcardOptions): Promise<Blob> {
  const {
    strokes,
    partnerActiveStroke,
    trackTitle,
    trackArtist,
    albumArtUrl,
    accentColor,
    secondaryColor,
    listenerNames,
    partnerConnected,
    timestamp = new Date(),
  } = options;

  const W = 1080;
  const H = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context for keepsake export');
  }

  const coverImg = albumArtUrl ? await loadCorsImage(albumArtUrl) : null;

  // 1. Deep near-black atmospheric base
  ctx.fillStyle = '#050506';
  ctx.fillRect(0, 0, W, H);

  // Soft blurred album art ambient backdrop (if CORS-readable)
  if (coverImg) {
    ctx.save();
    ctx.filter = 'blur(72px) saturate(165%)';
    ctx.globalAlpha = 0.34;
    ctx.drawImage(coverImg, -140, -140, W + 280, H + 280);
    ctx.restore();
  }

  // Dynamic accent + secondary ambient glows
  const glow1 = ctx.createRadialGradient(W * 0.22, H * 0.16, 20, W * 0.22, H * 0.16, W * 0.85);
  glow1.addColorStop(0, accentColor || '#d8a7a7');
  glow1.addColorStop(1, 'rgba(5, 5, 6, 0)');
  ctx.save();
  ctx.globalAlpha = 0.26;
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  const glow2 = ctx.createRadialGradient(W * 0.82, H * 0.84, 20, W * 0.82, H * 0.84, W * 0.78);
  glow2.addColorStop(0, secondaryColor || '#8b7ca8');
  glow2.addColorStop(1, 'rgba(5, 5, 6, 0)');
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // Soft cinema vignette
  const vignette = ctx.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, H * 0.72);
  vignette.addColorStop(0, 'rgba(5, 5, 6, 0)');
  vignette.addColorStop(1, 'rgba(5, 5, 6, 0.74)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  // 2. Outer Liquid Glass Postcard Frame
  const cardX = 64;
  const cardY = 68;
  const cardW = W - 128;
  const cardH = H - 136;
  const cardR = 52;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 28;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  const cardFill = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  cardFill.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
  cardFill.addColorStop(0.48, 'rgba(255, 255, 255, 0.04)');
  cardFill.addColorStop(1, 'rgba(255, 255, 255, 0.07)');
  ctx.fillStyle = cardFill;
  ctx.fill();
  ctx.restore();

  // Internal overhead caustic sheen inside glass postcard
  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.clip();
  const caustic = ctx.createRadialGradient(cardX + cardW * 0.24, cardY + 20, 10, cardX + cardW * 0.24, cardY + 120, cardW * 0.8);
  caustic.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  caustic.addColorStop(0.5, 'rgba(255, 255, 255, 0.025)');
  caustic.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = caustic;
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.restore();

  // Specular 1.5px curved rim highlight
  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  const rimGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  rimGrad.addColorStop(0.2, 'rgba(196, 232, 255, 0.24)');
  rimGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
  rimGrad.addColorStop(0.84, 'rgba(255, 206, 224, 0.22)');
  rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.36)');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 3. Header row inside postcard: Brand wordmark + Listeners & Date
  const padX = cardX + 54;
  const headerY = cardY + 64;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.font = '300 38px Fraunces, Georgia, serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Srisham', padX, headerY);

  const coupleText = `${listenerNames.SAKSHAM || 'Him'} & ${listenerNames.HER || 'Her'}`;
  const timeText = formatKeepsakeTimestamp(timestamp);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.80)';
  ctx.font = '500 22px Inter, -apple-system, sans-serif';
  ctx.fillText(coupleText, cardX + cardW - 54, headerY - 12);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
  ctx.font = '500 18px Inter, -apple-system, sans-serif';
  ctx.fillText(timeText, cardX + cardW - 54, headerY + 18);
  ctx.textAlign = 'left';

  // 4. Etched Glass Drawing Slate
  const slateX = cardX + 48;
  const slateY = cardY + 126;
  const slateW = cardW - 96;
  const slateH = 870;
  const slateR = 36;

  ctx.save();
  drawRoundedRectPath(ctx, slateX, slateY, slateW, slateH, slateR);
  ctx.fillStyle = 'rgba(7, 7, 11, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.clip();

  // Subtle dot grid inside etched glass slate
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  const step = 42;
  for (let gx = slateX + step; gx < slateX + slateW; gx += step) {
    for (let gy = slateY + step; gy < slateY + slateH; gy += step) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Render all committed strokes at full high-DPI resolution
  const widthScale = slateW / 340;
  for (const stroke of strokes) {
    drawSmoothStroke(
      ctx,
      stroke.points,
      stroke.color,
      stroke.width * widthScale,
      slateX,
      slateY,
      slateW,
      slateH
    );
  }
  if (
    partnerActiveStroke &&
    partnerActiveStroke.points?.length > 0 &&
    !strokes.some((s) => s.id === partnerActiveStroke.id)
  ) {
    drawSmoothStroke(
      ctx,
      partnerActiveStroke.points,
      partnerActiveStroke.color,
      partnerActiveStroke.width * widthScale,
      slateX,
      slateY,
      slateW,
      slateH
    );
  }

  if (strokes.length === 0 && !partnerActiveStroke?.points?.length) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
    ctx.font = '400 26px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('A quiet moment together', slateX + slateW / 2, slateY + slateH / 2);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  // 5. Bottom Liquid Glass "Now Playing" Strip
  const footX = cardX + 48;
  const footY = slateY + slateH + 40;
  const footW = cardW - 96;
  const footH = 216;
  const footR = 36;

  ctx.save();
  drawRoundedRectPath(ctx, footX, footY, footW, footH, footR);
  const footGrad = ctx.createLinearGradient(footX, footY, footX + footW, footY + footH);
  footGrad.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
  footGrad.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
  ctx.fillStyle = footGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Album artwork square thumbnail
  const artSize = 152;
  const artX = footX + 32;
  const artY = footY + (footH - artSize) / 2;
  const artR = 26;

  ctx.save();
  drawRoundedRectPath(ctx, artX, artY, artSize, artSize, artR);
  ctx.clip();

  if (coverImg) {
    // Center-crop square
    const imgMin = Math.min(coverImg.naturalWidth || artSize, coverImg.naturalHeight || artSize);
    const sx = ((coverImg.naturalWidth || imgMin) - imgMin) / 2;
    const sy = ((coverImg.naturalHeight || imgMin) - imgMin) / 2;
    ctx.drawImage(coverImg, sx, sy, imgMin, imgMin, artX, artY, artSize, artSize);
  } else {
    const artGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    artGrad.addColorStop(0, accentColor || '#d8a7a7');
    artGrad.addColorStop(1, '#14141a');
    ctx.fillStyle = artGrad;
    ctx.fillRect(artX, artY, artSize, artSize);

    // Subtle music note silhouette
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '500 54px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♪', artX + artSize / 2, artY + artSize / 2 + 4);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  // Album art inner hairline rim
  ctx.save();
  drawRoundedRectPath(ctx, artX, artY, artSize, artSize, artR);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Track typography
  const textX = artX + artSize + 36;
  const maxTextW = footX + footW - textX - 34;

  // Quiet status label + accent dot
  ctx.save();
  ctx.fillStyle = accentColor || '#d8a7a7';
  ctx.beginPath();
  ctx.arc(textX + 6, footY + 58, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.54)';
  ctx.font = '600 18px Inter, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(partnerConnected ? 'LISTENING TOGETHER' : 'NOW PLAYING', textX + 22, footY + 59);
  ctx.restore();

  // Song Title (Fraunces Display)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.font = '300 42px Fraunces, Georgia, serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, trackTitle || 'Untitled Track', maxTextW), textX, footY + 114);

  // Artist Line
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.font = '500 24px Inter, -apple-system, sans-serif';
  ctx.fillText(truncateText(ctx, trackArtist || 'Unknown Artist', maxTextW), textX, footY + 162);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode keepsake PNG'));
      },
      'image/png',
      1
    );
  });
}

/**
 * Triggers native mobile Share Sheet ("Save Image" on iOS/Android) when supported,
 * or falls back seamlessly to a direct PNG download.
 */
export async function saveKeepsakeBlob(blob: Blob, filename: string, trackTitle: string): Promise<'shared' | 'downloaded'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      const navWithCanShare = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (navWithCanShare.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Srisham — ${trackTitle}`,
        });
        return 'shared';
      }
    } catch (err: any) {
      // If user dismissed share sheet intentionally, stop without forcing a duplicate download
      if (err?.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
