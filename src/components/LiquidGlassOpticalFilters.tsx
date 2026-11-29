/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';

/**
 * Generates a smooth, physically inspired curved-bezel optical displacement map
 * encoded as an inline SVG data URI.
 *
 * Red channel = horizontal lens refraction vector (0x80 = neutral center)
 * Green channel = vertical lens refraction vector (0x80 = neutral center)
 *
 * Center remains crystal-clear neutral gray (#808080) while the outer curved
 * perimeter bends light smoothly to simulate thick, curved Apple Liquid Glass
 * edge magnification and lensing.
 */
function buildOpticalBezelMapUri(rx: number, ry: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" preserveAspectRatio="none">
    <defs>
      <linearGradient id="gx" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="rgb(255,128,128)"/>
        <stop offset="10%" stop-color="rgb(172,128,128)"/>
        <stop offset="22%" stop-color="rgb(128,128,128)"/>
        <stop offset="78%" stop-color="rgb(128,128,128)"/>
        <stop offset="90%" stop-color="rgb(84,128,128)"/>
        <stop offset="100%" stop-color="rgb(0,128,128)"/>
      </linearGradient>
      <linearGradient id="gy" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="rgb(128,255,128)"/>
        <stop offset="14%" stop-color="rgb(128,168,128)"/>
        <stop offset="28%" stop-color="rgb(128,128,128)"/>
        <stop offset="72%" stop-color="rgb(128,128,128)"/>
        <stop offset="86%" stop-color="rgb(128,88,128)"/>
        <stop offset="100%" stop-color="rgb(128,0,128)"/>
      </linearGradient>
    </defs>
    <rect width="200" height="200" rx="${rx}" ry="${ry}" fill="rgb(128,128,128)"/>
    <rect width="200" height="200" rx="${rx}" ry="${ry}" fill="url(#gx)" style="mix-blend-mode:overlay"/>
    <rect width="200" height="200" rx="${rx}" ry="${ry}" fill="url(#gy)" opacity="0.85"/>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Hidden global SVG optical filter bank providing real-time perimeter refraction,
 * micro chromatic dispersion, and fluid surface-tension morphing filters for
 * Apple iOS 26 / visionOS Liquid Glass surfaces.
 */
export const LiquidGlassOpticalFilters: React.FC = () => {
  const pillMapUri = useMemo(() => buildOpticalBezelMapUri(96, 96), []);
  const cardMapUri = useMemo(() => buildOpticalBezelMapUri(42, 42), []);

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none fixed w-0 h-0 opacity-0 overflow-hidden"
      style={{ position: 'absolute', width: 0, height: 0 }}
    >
      <defs>
        {/* Optical Lensing + Chromatic Dispersion Filter for Floating Pill Dock */}
        <filter
          id="liquid-glass-refract-dock"
          x="-6%"
          y="-10%"
          width="112%"
          height="120%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={pillMapUri}
            result="bezelMap"
            preserveAspectRatio="none"
          />
          {/* Primary curved glass displacement */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="bezelMap"
            scale="14"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispCenter"
          />
          {/* Red-shifted chromatic dispersion channel */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="bezelMap"
            scale="16.5"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispRedRaw"
          />
          <feColorMatrix
            in="dispRedRaw"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="redChan"
          />
          {/* Green neutral channel */}
          <feColorMatrix
            in="dispCenter"
            type="matrix"
            values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="greenChan"
          />
          {/* Blue-shifted chromatic dispersion channel */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="bezelMap"
            scale="11.5"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispBlueRaw"
          />
          <feColorMatrix
            in="dispBlueRaw"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
            result="blueChan"
          />
          <feBlend in="redChan" in2="greenChan" mode="screen" result="rg" />
          <feBlend in="rg" in2="blueChan" mode="screen" result="chromaticGlass" />
        </filter>

        {/* Subtle Curved Bezel Lensing Filter for Floating Glass Sheets */}
        <filter
          id="liquid-glass-refract-card"
          x="-4%"
          y="-4%"
          width="108%"
          height="108%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={cardMapUri}
            result="cardBezelMap"
            preserveAspectRatio="none"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="cardBezelMap"
            scale="9"
            xChannelSelector="R"
            yChannelSelector="G"
            result="cardRefracted"
          />
        </filter>
      </defs>
    </svg>
  );
};
