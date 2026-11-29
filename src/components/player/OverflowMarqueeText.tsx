/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';

interface OverflowMarqueeTextProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
  as?: 'h1' | 'h2' | 'p' | 'span';
}

/**
 * Displays single-line text calmly when it fits; smoothly applies a gentle edge fade
 * and slow marquee drift ONLY when the text actually overflows its container.
 */
export const OverflowMarqueeText: React.FC<OverflowMarqueeTextProps> = ({
  text,
  className = '',
  style,
  as: Tag = 'p',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState<number>(0);

  useEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const inner = textRef.current;
      if (!container || !inner) return;
      const diff = Math.ceil(inner.scrollWidth - container.clientWidth);
      setOverflowPx(diff > 4 ? diff + 12 : 0);
    };

    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [text]);

  const isOverflowing = overflowPx > 0;
  const durationSec = Math.max(9, Math.min(20, Math.round(overflowPx / 14) + 7));

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden ${isOverflowing ? 'text-fade-edge' : ''}`}
    >
      <Tag className={`m-0 whitespace-nowrap ${className}`} style={style}>
        <span
          ref={textRef}
          className={`inline-block ${isOverflowing ? 'marquee-active' : ''}`}
          style={
            isOverflowing
              ? ({
                  '--marquee-offset': `${overflowPx}px`,
                  '--marquee-duration': `${durationSec}s`,
                } as React.CSSProperties)
              : undefined
          }
        >
          {text}
        </span>
      </Tag>
    </div>
  );
};
