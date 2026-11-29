/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { UserIdentity } from './session-state.js';

export const MAX_NOTE_WORDS = 300;
export const MAX_NOTE_CHARS = 2400;
export const MAX_SESSION_NOTES = 50;

export interface SharedNoteTrackRef {
  id: string;
  title: string;
  artist: string;
}

export interface SharedNote {
  id: string;
  author: UserIdentity;
  text: string;
  wordCount: number;
  createdAt: number;
  dedicatedTrack?: SharedNoteTrackRef;
}

export interface NoteValidationResult {
  valid: boolean;
  sanitized: string;
  wordCount: number;
  error?: string;
}

/**
 * Counts whitespace-delimited words in a message.
 */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Normalizes line endings, collapses excessive blank lines, and trims outer whitespace.
 */
export function sanitizeNoteText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Validates and sanitizes an ephemeral shared note against the 300-word and character ceilings.
 */
export function validateSharedNote(
  rawText: string,
  maxWords: number = MAX_NOTE_WORDS,
  maxChars: number = MAX_NOTE_CHARS
): NoteValidationResult {
  if (typeof rawText !== 'string') {
    return { valid: false, sanitized: '', wordCount: 0, error: 'Message must be text.' };
  }

  const sanitized = sanitizeNoteText(rawText);
  const wordCount = countWords(sanitized);

  if (!sanitized || wordCount === 0) {
    return { valid: false, sanitized: '', wordCount: 0, error: 'Write a message before sending.' };
  }

  if (wordCount > maxWords) {
    return {
      valid: false,
      sanitized,
      wordCount,
      error: `Keep notes within ${maxWords} words (currently ${wordCount}).`,
    };
  }

  if (sanitized.length > maxChars) {
    return {
      valid: false,
      sanitized,
      wordCount,
      error: `Message exceeds the ${maxChars}-character limit.`,
    };
  }

  return {
    valid: true,
    sanitized,
    wordCount,
  };
}

/**
 * Formats a note timestamp into a subtle human-readable label.
 */
export function formatNoteTime(timestamp: number, now: number = Date.now()): string {
  const diffMs = Math.max(0, now - timestamp);
  const diffSec = Math.floor(diffMs / 1000);

  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
