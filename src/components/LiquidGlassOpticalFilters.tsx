/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

/**
 * Kept as a lightweight no-op wrapper because the Apple Liquid Glass bottom
 * tab bar now generates its own dimension-matched SDF displacement filters
 * directly on mount and resize, keeping all other pages crisp and flat.
 */
export const LiquidGlassOpticalFilters: React.FC = () => null;
