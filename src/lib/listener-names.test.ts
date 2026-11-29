/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { appStorage } from '../server/storage.js';

test('listener names default to Him and Her or configured names', () => {
  const names = appStorage.getListenerNames();
  assert.ok(names.SAKSHAM);
  assert.ok(names.HER);
});

test('listener names can be updated and retrieved', () => {
  appStorage.setListenerNames({
    SAKSHAM: 'Romeo',
    HER: 'Juliet',
  });

  const updated = appStorage.getListenerNames();
  assert.equal(updated.SAKSHAM, 'Romeo');
  assert.equal(updated.HER, 'Juliet');
});

test('listener names can be safely reset to fixed defaults (Him & Her)', () => {
  const resetNames = appStorage.resetListenerNames();
  assert.equal(resetNames.SAKSHAM, 'Him');
  assert.equal(resetNames.HER, 'Her');

  const current = appStorage.getListenerNames();
  assert.equal(current.SAKSHAM, 'Him');
  assert.equal(current.HER, 'Her');
});
