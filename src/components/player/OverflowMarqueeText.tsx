/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface OverflowMarqueeTextProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
  as?: 'h1' | 'h2' | 'p' | 'span';
}

/**
 * Clean single-line truncated heading/label without distracting infinite marquee loops.
 */
export const OverflowMarqueeText: React.FC<OverflowMarqueeTextProps> = ({
  text,
  className = '',
  style,
  as: Tag = 'p',
}) => {
  return (
    <div className="w-full overflow-hidden">
      <Tag className={`m-0 truncate ${className}`} style={style} title={text}>
        {text}
      </Tag>
    </div>
  );
};
