/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { SqliteStorage } from '../server/storage/sqlite-storage.js';
import { encryptSecret, hmacRoomCode } from '../server/security/crypto.js';
import { generateRoomCode } from './room-codes.js';
import { INITIAL_SESSION_STATE } from './session-state.js';

const storage = new SqliteStorage(':memory:');
const code = generateRoomCode(4);
const room = storage.createRoom({
  codeHash: hmacRoomCode(code),
  codeEncrypted: encryptSecret(code),
  createdAt: Date.now(),
  spotifyEnabled: true,
  listenerNames: { SAKSHAM: 'Him', HER: 'Her' },
  lastActive: { SAKSHAM: null, HER: null },
  sessionState: INITIAL_SESSION_STATE,
  playbackMode: { shuffle: false, repeat: 'off' },
});

test('listener names default to Him and Her or configured names', () => {
  const names = storage.getRoomById(room.id)!.listenerNames;
  assert.ok(names.SAKSHAM);
  assert.ok(names.HER);
});

test('listener names can be updated and retrieved', () => {
  storage.updateListenerNames(room.id, {
    SAKSHAM: 'Romeo',
    HER: 'Juliet',
  });

  const updated = storage.getRoomById(room.id)!.listenerNames;
  assert.equal(updated.SAKSHAM, 'Romeo');
  assert.equal(updated.HER, 'Juliet');
});

test('listener names can be safely reset to fixed defaults (Him & Her)', () => {
  storage.updateListenerNames(room.id, { SAKSHAM: 'Him', HER: 'Her' });
  const current = storage.getRoomById(room.id)!.listenerNames;
  assert.equal(current.SAKSHAM, 'Him');
  assert.equal(current.HER, 'Her');
});
