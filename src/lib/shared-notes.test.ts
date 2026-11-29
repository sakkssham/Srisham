/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_NOTE_WORDS,
  MAX_NOTE_CHARS,
  countWords,
  sanitizeNoteText,
  validateSharedNote,
  formatNoteTime,
} from './shared-notes.js';

test('countWords accurately counts whitespace-delimited words', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords('   \n\t  '), 0);
  assert.equal(countWords('Listening to this with you'), 5);
  assert.equal(countWords('Line one\n\nLine two   with   gaps'), 6);
});

test('sanitizeNoteText normalizes line endings and collapses excess blank lines', () => {
  const raw = '  Hello\r\n\r\n\r\n\r\nWorld  ';
  assert.equal(sanitizeNoteText(raw), 'Hello\n\nWorld');
});

test('validateSharedNote accepts messages up to 300 words and rejects empty or oversized messages', () => {
  const emptyResult = validateSharedNote('   ');
  assert.equal(emptyResult.valid, false);
  assert.equal(emptyResult.wordCount, 0);

  const exactLimitWords = Array.from({ length: MAX_NOTE_WORDS }, (_, i) => `word${i}`).join(' ');
  const exactResult = validateSharedNote(exactLimitWords);
  assert.equal(exactResult.valid, true);
  assert.equal(exactResult.wordCount, MAX_NOTE_WORDS);

  const overLimitWords = Array.from({ length: MAX_NOTE_WORDS + 1 }, (_, i) => `word${i}`).join(' ');
  const overResult = validateSharedNote(overLimitWords);
  assert.equal(overResult.valid, false);
  assert.equal(overResult.wordCount, MAX_NOTE_WORDS + 1);
  assert.match(overResult.error || '', /300 words/);

  const hugeSingleWord = 'a'.repeat(MAX_NOTE_CHARS + 10);
  const charLimitResult = validateSharedNote(hugeSingleWord);
  assert.equal(charLimitResult.valid, false);
  assert.match(charLimitResult.error || '', /character limit/);
});

test('formatNoteTime formats recent and older timestamps cleanly', () => {
  const base = 1_700_000_000_000;
  assert.equal(formatNoteTime(base - 10_000, base), 'Just now');
  assert.equal(formatNoteTime(base - 5 * 60_000, base), '5m ago');
  const older = formatNoteTime(base - 3 * 3600_000, base);
  assert.ok(older.length > 0 && older !== 'Just now');
});
