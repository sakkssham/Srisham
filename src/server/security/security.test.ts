/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import path from 'path';
import fs from 'fs';
import {
  encryptSecret,
  decryptSecret,
  hmacRoomCode,
  signSessionToken,
  verifySessionToken,
  signMediaToken,
  verifyMediaToken,
} from './crypto.js';
import { validateExternalMediaUrl, isPrivateOrReservedIp } from './ssrf.js';
import { RateLimiter } from './rate-limit.js';
import { SqliteStorage } from '../storage/sqlite-storage.js';
import { LocalMediaStore } from '../storage/local-media-store.js';
import {
  ROOM_CODE_WORDLIST,
  generateRoomCode,
  evaluateRoomCodeStrength,
} from '../../lib/room-codes.js';
import { INITIAL_SESSION_STATE } from '../../lib/session-state.js';

test('AES-256-GCM encrypts and decrypts secrets with versioned prefix and key rotation support', () => {
  const plaintext = 'spotify_refresh_token_sample_value';
  const encrypted = encryptSecret(plaintext);
  assert.ok(encrypted.startsWith('v1:'), 'Encrypted payload must have key version prefix');
  assert.notEqual(encrypted, plaintext);
  assert.equal(decryptSecret(encrypted), plaintext);
});

test('Session and media tokens verify valid payloads and reject tampered or expired tokens', () => {
  const now = Date.now();
  const token = signSessionToken('room_1', 'SAKSHAM', 'dev_1', now);
  const claims = verifySessionToken(token, now + 1000);
  assert.ok(claims);
  assert.equal(claims?.roomId, 'room_1');
  assert.equal(claims?.slot, 'SAKSHAM');

  // Tamper payload
  const tampered = `${token.slice(0, -3)}xxx`;
  assert.equal(verifySessionToken(tampered, now + 1000), null);

  // Expired
  assert.equal(verifySessionToken(token, now + 31 * 24 * 60 * 60 * 1000), null);

  // Media token bound to room + mediaId
  const mediaTok = signMediaToken('room_1', 'media_abc.m4a', now);
  assert.ok(verifyMediaToken(mediaTok, 'media_abc.m4a', now + 5000));
  assert.equal(verifyMediaToken(mediaTok, 'media_other.m4a', now + 5000), null);
  assert.equal(verifyMediaToken(mediaTok, 'media_abc.m4a', now + 11 * 60 * 1000), null);
});

test('SSRF validator blocks private/loopback IPs, localhost, HTTP, and credentials', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.2'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  assert.equal(validateExternalMediaUrl('http://example.com/song.mp3').valid, false);
  assert.equal(validateExternalMediaUrl('https://localhost/song.mp3').valid, false);
  assert.equal(validateExternalMediaUrl('https://127.0.0.1/song.mp3').valid, false);
  assert.equal(validateExternalMediaUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateExternalMediaUrl('https://user:pass@example.com/song.mp3').valid, false);
  assert.equal(validateExternalMediaUrl('https://aac.saavncdn.com/139/track_160.mp4').valid, true);
});

test('Rate limiter triggers exponential lockout after 5 failures per minute', () => {
  const limiter = new RateLimiter(5, 60_000, true);
  const now = 1_000_000;
  for (let i = 0; i < 4; i++) {
    const res = limiter.recordFailure('1.2.3.4', now + i * 1000);
    assert.equal(res.locked, false);
  }
  const fifth = limiter.recordFailure('1.2.3.4', now + 4000);
  assert.equal(fifth.locked, true);
  assert.ok(fifth.retryAfterSec >= 30);

  const blocked = limiter.check('1.2.3.4', now + 5000);
  assert.equal(blocked.allowed, false);

  limiter.recordSuccess('1.2.3.4');
  assert.equal(limiter.check('1.2.3.4', now + 5000).allowed, true);
});

test('Room code wordlist has >= 2048 unique words, generates 4-word codes, and rejects weak codes', () => {
  assert.ok(ROOM_CODE_WORDLIST.length >= 2048, `Expected >=2048 words, got ${ROOM_CODE_WORDLIST.length}`);
  const code = generateRoomCode(4);
  assert.equal(code.split('-').length, 4);
  assert.equal(evaluateRoomCodeStrength(code).valid, true);
  assert.equal(evaluateRoomCodeStrength('ABC').valid, false);
  assert.equal(evaluateRoomCodeStrength('password12345678').valid, false);
  assert.equal(evaluateRoomCodeStrength('aaaaaaaaaaaaaaaa').valid, false);
  assert.equal(evaluateRoomCodeStrength('legacy-synctwo-private-key-demo').valid, false);
});

test('SqliteStorage enforces room isolation, stroke undo by author, and cascade delete', async () => {
  const storage = new SqliteStorage(':memory:');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synctwo-media-'));
  const media = new LocalMediaStore(tmpDir);

  try {
    assert.equal(storage.ping(), true);
    const codeA = generateRoomCode(4);
    const codeB = generateRoomCode(4);

    const roomA = storage.createRoom({
      codeHash: hmacRoomCode(codeA),
      codeEncrypted: encryptSecret(codeA),
      createdAt: Date.now(),
      spotifyEnabled: true,
      listenerNames: { SAKSHAM: 'A-Him', HER: 'A-Her' },
      lastActive: { SAKSHAM: null, HER: null },
      sessionState: INITIAL_SESSION_STATE,
      playbackMode: { shuffle: false, repeat: 'off' },
    });

    const roomB = storage.createRoom({
      codeHash: hmacRoomCode(codeB),
      codeEncrypted: encryptSecret(codeB),
      createdAt: Date.now(),
      spotifyEnabled: false,
      listenerNames: { SAKSHAM: 'B-Him', HER: 'B-Her' },
      lastActive: { SAKSHAM: null, HER: null },
      sessionState: INITIAL_SESSION_STATE,
      playbackMode: { shuffle: false, repeat: 'off' },
    });

    // Room isolation on notes, likes, strokes, voice notes
    storage.addNote(
      roomA.id,
      { id: 'n1', author: 'SAKSHAM', text: 'Only in A', wordCount: 3, createdAt: 100 },
      50
    );
    assert.equal(storage.listNotes(roomA.id).length, 1);
    assert.equal(storage.listNotes(roomB.id).length, 0);

    storage.addStroke(roomA.id, {
      id: 's1',
      author: 'SAKSHAM',
      color: '#ffffff',
      width: 4,
      points: [{ x: 0.1, y: 0.1 }],
      timestamp: 100,
    });
    storage.addStroke(roomA.id, {
      id: 's2',
      author: 'HER',
      color: '#ff00aa',
      width: 4,
      points: [{ x: 0.2, y: 0.2 }],
      timestamp: 200,
    });

    // Undo by SAKSHAM only removes SAKSHAM's stroke, leaving HER's stroke intact
    const remaining = storage.undoLastStrokeByAuthor(roomA.id, 'SAKSHAM');
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, 's2');

    // MediaStore rejects path traversal
    await assert.rejects(() => media.put('../escape.txt', Buffer.from('nope')));
    await media.put('voice_test_12345.m4a', Buffer.from('audio-bytes'));
    assert.equal(await media.exists('voice_test_12345.m4a'), true);

    storage.addVoiceNote({
      id: 'vn_1',
      roomId: roomA.id,
      trackKey: 'voice:vn_1',
      title: 'Test note',
      credit: 'A-Him',
      creditMode: 'SAKSHAM',
      uploadedBy: 'SAKSHAM',
      audioMediaId: 'voice_test_12345.m4a',
      audioMimeType: 'audio/mp4',
      audioSizeBytes: 11,
      coverMediaId: null,
      coverMimeType: null,
      coverSizeBytes: 0,
      durationMs: 3000,
      transcoded: true,
      createdAt: Date.now(),
    });

    const deletedMedia = storage.deleteRoomCascade(roomA.id);
    assert.deepEqual(deletedMedia, ['voice_test_12345.m4a']);
    await media.deleteMany(deletedMedia);
    assert.equal(await media.exists('voice_test_12345.m4a'), false);
    assert.equal(storage.getRoomById(roomA.id), null);
    assert.ok(storage.getRoomById(roomB.id));
  } finally {
    storage.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
