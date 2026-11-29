/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserIdentity } from './session-state.js';

export interface DrawingPoint {
  x: number; // Normalized coordinate: 0.0 to 1.0
  y: number; // Normalized coordinate: 0.0 to 1.0
}

export interface DrawingStroke {
  id: string;
  points: DrawingPoint[];
  color: string;
  width: number;
  author: UserIdentity;
  timestamp: number;
}

export interface ActiveStrokeUpdate {
  id: string;
  points: DrawingPoint[];
  color: string;
  width: number;
  author: UserIdentity;
  isEnd?: boolean;
}

export interface LiveCursor {
  x: number;
  y: number;
  author: UserIdentity;
  isDrawing: boolean;
  color?: string;
  timestamp: number;
}

export const DRAWING_PALETTE = [
  { id: 'white', color: '#ffffff', label: 'White' },
  { id: 'coral', color: '#f87171', label: 'Coral Rose' },
  { id: 'blue', color: '#60a5fa', label: 'Electric Blue' },
  { id: 'green', color: '#4ade80', label: 'Mint Green' },
  { id: 'yellow', color: '#facc15', label: 'Warm Yellow' },
];

export const STROKE_WIDTHS = [
  { id: 'thin', size: 3, label: 'Fine' },
  { id: 'medium', size: 6, label: 'Medium' },
  { id: 'thick', size: 10, label: 'Bold' },
];
