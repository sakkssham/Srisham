/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
) as { firestore: Record<string, unknown>; entities: Record<string, unknown> };

test('firestore.rules enforces global default-deny safety net and rules_version 2', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces verified email, ID regex hardening, and server timestamp integrity', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
});

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  const expectedMatches = [
    'match /users/{userId}',
    'match /roomCodes/{codeHash}',
    'match /rooms/{roomId}',
    'match /notes/{noteId}',
    'match /strokes/{strokeId}',
    'match /addedTracks/{trackId}',
    'match /likes/{likeId}',
    'match /voiceNotes/{voiceNoteId}',
    'match /chunks/{chunkId}',
  ];
  for (const m of expectedMatches) {
    assert.ok(rulesText.includes(m), `Missing match block: ${m}`);
  }
  assert.equal(Object.keys(blueprint.firestore).length, expectedMatches.length);
});

test('firestore.rules blocks enumeration on users and roomCodes and enforces Master Gate on subcollections', () => {
  assert.match(rulesText, /match \/users\/\{userId\}[\s\S]*?allow list: if false;/);
  assert.match(rulesText, /match \/roomCodes\/\{codeHash\}[\s\S]*?allow list: if false;/);
  assert.match(rulesText, /allow list: if isVerifiedUser\(\)\s*&& request\.auth\.uid in resource\.data\.memberUids;/);
  assert.match(rulesText, /incoming\(\)\.joinProofHash == existing\(\)\.codeHash/);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/rooms\/\$\(incoming\(\)\.roomId\)\)/);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/rooms\/\$\(roomId\)\/voiceNotes\/\$\(voiceNoteId\)\)/);
});
