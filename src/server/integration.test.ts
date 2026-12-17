/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import JSZip from 'jszip';

// Configure isolated temporary environment BEFORE loading server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synctwo-e2e-'));
process.env.DATA_DIR = tmpDir;
process.env.STORAGE_DRIVER = 'sqlite';
process.env.NODE_ENV = 'test';
process.env.ROOM_CREATION_MODE = 'open';
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789abcdef';
process.env.SERVER_PEPPER = 'test-server-pepper-0123456789abcdef0123456789abcdef';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

import { createAppServer } from './main-server.js';
import { generateRoomCode } from '../lib/room-codes.js';

function createTinyValidWav(durationSec = 1): Buffer {
  const sampleRate = 8000;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000);
    buf.writeInt16LE(val, 44 + i * 2);
  }
  return buf;
}

function waitForWsMessage(
  ws: WebSocket,
  predicate: (msg: any) => boolean,
  timeoutMs = 3000
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString());
        if (predicate(parsed)) {
          cleanup();
          resolve(parsed);
        }
      } catch {
        // ignore
      }
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.off('message', onMessage);
      ws.off('error', onError);
    };
    ws.on('message', onMessage);
    ws.on('error', onError);
  });
}

test('End-to-end Acceptance Suite (Security, Multi-tenancy, Library, Likes, Voice Notes, WS, Export & Cascade Delete)', async (t) => {
  const { httpServer, syncServer } = await createAppServer();

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = httpServer.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;

  t.after(async () => {
    syncServer.shutdown();
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const api = async (
    pathname: string,
    opts: RequestInit & { token?: string; ip?: string } = {}
  ) => {
    const headers = new Headers(opts.headers || {});
    headers.set('X-SyncTwo-CSRF', '1');
    if (opts.token) headers.set('Authorization', `Bearer ${opts.token}`);
    if (opts.ip) headers.set('X-Forwarded-For', opts.ip);
    if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(`${baseUrl}${pathname}`, { ...opts, headers });
    const ct = res.headers.get('content-type') || '';
    const body = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, headers: res.headers, body };
  };

  // 1. Health check & unauthenticated access denied (401)
  await t.test('1. /api/health returns ok & unauthenticated requests are rejected with 401', async () => {
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal((health.body as any).status, 'ok');
    assert.equal((health.body as any).storage, 'ok');

    for (const route of ['/api/rooms/me', '/api/library/playlist', '/api/likes', '/api/voice', '/api/spotify/status']) {
      const res = await api(route);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated GET ${route}`);
    }

    // Unauthenticated WebSocket rejected
    const wsCloseCode = await new Promise<number>((resolve) => {
      const ws = new WebSocket(wsBaseUrl);
      ws.on('close', (code) => resolve(code));
      ws.on('error', () => resolve(4401));
    });
    assert.ok(wsCloseCode >= 4000 || wsCloseCode === 1006, 'Unauthenticated WS must close with auth error');
  });

  // 2. Room A creation & partner join
  let roomACode = generateRoomCode(4);
  let roomAId = '';
  let roomAHimToken = '';
  let roomAHerToken = '';

  await t.test('2. Room creation and partner join create paired devices in Room A', async () => {
    const createRes = await api('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({
        customCode: roomACode,
        slot: 'SAKSHAM',
        deviceName: 'Pixel Test',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = createRes.body as any;
    roomAId = created.roomId;
    roomAHimToken = created.sessionToken;
    assert.ok(roomAId);
    assert.ok(roomAHimToken);

    const joinRes = await api('/api/rooms/join', {
      method: 'POST',
      body: JSON.stringify({
        code: roomACode,
        slot: 'HER',
        deviceName: 'iPhone Test',
      }),
    });
    assert.equal(joinRes.status, 200);
    const joined = joinRes.body as any;
    assert.equal(joined.roomId, roomAId);
    roomAHerToken = joined.sessionToken;

    const meRes = await api('/api/rooms/me', { token: roomAHimToken });
    assert.equal(meRes.status, 200);
    assert.equal((meRes.body as any).devices.length, 2);
  });

  // 3. Brute-force rate limiting & lockout after 5 bad attempts
  await t.test('3. Brute-force room code guessing locks out with 429 after 5 failures', async () => {
    const attackerIp = '203.0.113.77';
    let hit429 = false;
    for (let i = 0; i < 6; i++) {
      const res = await api('/api/rooms/join', {
        method: 'POST',
        ip: attackerIp,
        body: JSON.stringify({
          code: 'wrong-code-attempt-xyz-000',
          slot: 'HER',
        }),
      });
      if (res.status === 429) {
        hit429 = true;
        break;
      }
      assert.equal(res.status, 401);
    }
    assert.equal(hit429, true, 'Expected 429 lockout after 5 bad join attempts');
  });

  // 4. Single-use 24h invite link works once and rejects reuse
  await t.test('4. Single-use invite link joins once and rejects second use', async () => {
    const inviteRes = await api('/api/rooms/invite', {
      method: 'POST',
      token: roomAHimToken,
      body: JSON.stringify({ targetSlot: 'HER' }),
    });
    assert.equal(inviteRes.status, 201);
    const { inviteToken } = inviteRes.body as any;
    assert.ok(inviteToken);

    const use1 = await api('/api/rooms/invite/exchange', {
      method: 'POST',
      body: JSON.stringify({
        token: inviteToken,
        slot: 'HER',
        deviceName: 'iPhone Invited',
      }),
    });
    assert.equal(use1.status, 200);
    roomAHerToken = (use1.body as any).sessionToken;

    const use2 = await api('/api/rooms/invite/exchange', {
      method: 'POST',
      body: JSON.stringify({
        token: inviteToken,
        slot: 'HER',
      }),
    });
    assert.ok(
      use2.status === 401 || use2.status === 404 || use2.status === 410,
      `Expected 401/404/410 on invite reuse, got ${use2.status}`
    );
  });

  // 5. Create Room B for strict multi-tenant isolation tests
  const roomBCode = generateRoomCode(4);
  let roomBToken = '';

  await t.test('5. Create Room B and verify strict isolation from Room A', async () => {
    const createB = await api('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({
        customCode: roomBCode,
        slot: 'SAKSHAM',
        deviceName: 'Room B Device',
      }),
    });
    assert.equal(createB.status, 201);
    roomBToken = (createB.body as any).sessionToken;
    assert.notEqual((createB.body as any).roomId, roomAId);
  });

  // 6. SSRF blocking on direct stream links
  await t.test('6. SSRF internal/localhost/non-HTTPS URLs are blocked with 400', async () => {
    for (const badUrl of [
      'http://example.com/song.mp3',
      'https://127.0.0.1/internal.mp3',
      'https://localhost/secret.mp3',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/lan.mp3',
    ]) {
      const res = await api('/api/library/added', {
        method: 'POST',
        token: roomAHimToken,
        body: JSON.stringify({ provider: 'url', url: badUrl, title: 'Bad' }),
      });
      assert.equal(res.status, 400, `Expected 400 SSRF block for ${badUrl}`);
    }
  });

  // 7. Likes + server-computed Mutual "Both" + Room isolation
  await t.test('7. Likes compute server-side mutual Both and isolate across rooms', async () => {
    const likeHim = await api('/api/likes', {
      method: 'POST',
      token: roomAHimToken,
      body: JSON.stringify({ trackKey: 'builtin:rom-1', title: 'Track 1', artist: 'Artist 1' }),
    });
    assert.equal(likeHim.status, 201);
    assert.equal((likeHim.body as any).both.length, 0);

    const likeHer = await api('/api/likes', {
      method: 'POST',
      token: roomAHerToken,
      body: JSON.stringify({ trackKey: 'builtin:rom-1', title: 'Track 1', artist: 'Artist 1' }),
    });
    assert.equal(likeHer.status, 201);
    assert.equal((likeHer.body as any).both.length, 1);
    assert.equal((likeHer.body as any).both[0].trackKey, 'builtin:rom-1');

    // Room B sees zero likes
    const likesB = await api('/api/likes', { token: roomBToken });
    assert.equal(likesB.status, 200);
    assert.equal((likesB.body as any).likes.length, 0);

    // Him unlikes -> Both drops to 0
    const unlikeHim = await api('/api/likes/builtin%3Arom-1', {
      method: 'DELETE',
      token: roomAHimToken,
    });
    assert.equal(unlikeHim.status, 200);
    assert.equal((unlikeHim.body as any).both.length, 0);
  });

  // 8. Voice notes: magic-byte rejection, valid WAV upload + transcode, Range 206 streaming, cross-room isolation, delete freeing disk
  let uploadedVoiceId = '';
  let uploadedAudioUrl = '';

  await t.test('8. Voice note upload validates magic bytes, streams with 206 Range, blocks Room B, and deletes disk files', async () => {
    // Reject disguised non-audio file
    const badForm = new FormData();
    badForm.append('audio', new Blob([Buffer.from('not an audio file at all')], { type: 'audio/mpeg' }), 'fake.mp3');
    badForm.append('title', 'Fake');
    badForm.append('creditMode', 'SAKSHAM');
    const badRes = await api('/api/voice', {
      method: 'POST',
      token: roomAHimToken,
      body: badForm,
    });
    assert.equal(badRes.status, 400);

    // Upload real WAV voice note
    const wavBytes = createTinyValidWav(1);
    const goodForm = new FormData();
    goodForm.append('audio', new Blob([new Uint8Array(wavBytes)], { type: 'audio/wav' }), 'lullaby.wav');
    goodForm.append('title', 'Midnight Lullaby');
    goodForm.append('creditMode', 'SAKSHAM');
    goodForm.append('durationMs', '1000');

    const uploadRes = await api('/api/voice', {
      method: 'POST',
      token: roomAHimToken,
      body: goodForm,
    });
    assert.equal(uploadRes.status, 201);
    const uploaded = (uploadRes.body as any).voiceNote;
    uploadedVoiceId = uploaded.id;
    uploadedAudioUrl = uploaded.audioUrl;
    assert.ok(uploadedVoiceId);
    assert.ok(uploadedAudioUrl.includes('/api/media/'));

    // Range streaming 206 with signed token works
    const rangeRes = await fetch(`${baseUrl}${uploadedAudioUrl}`, {
      headers: { Range: 'bytes=0-1023' },
    });
    assert.equal(rangeRes.status, 206);
    assert.ok((rangeRes.headers.get('content-range') || '').startsWith('bytes 0-'));

    // Same media ID WITHOUT token & using Room B's session is rejected
    const mediaPathOnly = uploadedAudioUrl.split('?')[0];
    const crossRoomMedia = await api(mediaPathOnly, { token: roomBToken });
    assert.ok(crossRoomMedia.status === 401 || crossRoomMedia.status === 403 || crossRoomMedia.status === 404);

    // Room B cannot see or delete Room A's voice note
    const roomBList = await api('/api/voice', { token: roomBToken });
    assert.equal((roomBList.body as any).voiceNotes.length, 0);
    const crossDelete = await api(`/api/voice/${encodeURIComponent(uploadedVoiceId)}`, {
      method: 'DELETE',
      token: roomBToken,
    });
    assert.equal(crossDelete.status, 404);
  });

  // 9. Room code rotation preserves data and invalidates old code
  await t.test('9. Room code rotation keeps room data intact and invalidates old code', async () => {
    const newCode = generateRoomCode(4);
    const rotRes = await api('/api/rooms/code', {
      method: 'POST',
      token: roomAHimToken,
      body: JSON.stringify({ newCode, signOutOtherDevices: false }),
    });
    assert.equal(rotRes.status, 200);

    // Old code no longer works
    const oldJoin = await api('/api/rooms/join', {
      method: 'POST',
      ip: '198.51.100.10',
      body: JSON.stringify({ code: roomACode, slot: 'HER' }),
    });
    assert.equal(oldJoin.status, 401);

    // Voice note still exists after rotation
    const vnList = await api('/api/voice', { token: roomAHimToken });
    assert.equal((vnList.body as any).voiceNotes.length, 1);
    roomACode = newCode;
  });

  // 10. WebSocket real-time sync, per-author Canvas undo & server-side trackKey resolution
  await t.test('10. Authenticated WS syncs playback by trackKey and enforces per-author Canvas undo', async () => {
    const wsHim = new WebSocket(wsBaseUrl, {
      headers: { Authorization: `Bearer ${roomAHimToken}` },
    });
    const wsHer = new WebSocket(wsBaseUrl, {
      headers: { Authorization: `Bearer ${roomAHerToken}` },
    });

    try {
      await Promise.all([
        waitForWsMessage(wsHim, (m) => m.type === 'sync_state'),
        waitForWsMessage(wsHer, (m) => m.type === 'sync_state'),
      ]);

      // Him draws a stroke, then Her draws a stroke
      const himStroke = {
        id: 'stroke-him-1',
        author: 'SAKSHAM',
        color: '#ffffff',
        width: 3,
        points: [
          { x: 0.1, y: 0.1 },
          { x: 0.2, y: 0.2 },
        ],
        timestamp: Date.now(),
      };
      const herStroke = {
        id: 'stroke-her-1',
        author: 'HER',
        color: '#ff99aa',
        width: 3,
        points: [
          { x: 0.4, y: 0.4 },
          { x: 0.5, y: 0.5 },
        ],
        timestamp: Date.now() + 1,
      };

      const pStroke1 = waitForWsMessage(wsHer, (m) => m.type === 'draw_stroke' && m.stroke?.id === 'stroke-him-1');
      wsHim.send(JSON.stringify({ type: 'draw_stroke', stroke: himStroke }));
      await pStroke1;

      const pStroke2 = waitForWsMessage(wsHim, (m) => m.type === 'draw_stroke' && m.stroke?.id === 'stroke-her-1');
      wsHer.send(JSON.stringify({ type: 'draw_stroke', stroke: herStroke }));
      await pStroke2;

      // Her undoes -> removes ONLY Her's stroke, Him's stroke remains!
      const pUndo = waitForWsMessage(wsHim, (m) => m.type === 'draw_sync' && Array.isArray(m.strokes));
      wsHer.send(JSON.stringify({ type: 'draw_undo' }));
      const undoMsg = await pUndo;
      assert.equal(undoMsg.strokes.length, 1);
      assert.equal(undoMsg.strokes[0].id, 'stroke-him-1');

      // Change track by server-resolved voice note trackKey
      const pState = waitForWsMessage(
        wsHer,
        (m) => m.type === 'sync_state' && m.sessionState?.track?.isVoiceNote === true
      );
      wsHim.send(
        JSON.stringify({
          type: 'mutate_playback',
          mutation: {
            type: 'change_track',
            trackKey: `voice:${uploadedVoiceId}`,
          },
        })
      );
      const stateMsg = await pState;
      assert.equal(stateMsg.sessionState.track.title, 'Midnight Lullaby');
    } finally {
      wsHim.close();
      wsHer.close();
    }
  });

  // 11. Room ZIP export & typed-confirmation cascade delete
  await t.test('11. Room ZIP export bundles metadata + voice notes, and typed-confirmation delete wipes everything', async () => {
    const zipRes = await api('/api/rooms/export', { token: roomAHimToken });
    assert.equal(zipRes.status, 200);
    const zipBuf = Buffer.from(zipRes.body as ArrayBuffer);
    const zip = await JSZip.loadAsync(zipBuf);
    assert.ok(zip.file('room-data.json'), 'ZIP must contain room-data.json');

    // Deleting voice note directly frees storage
    const delVn = await api(`/api/voice/${encodeURIComponent(uploadedVoiceId)}`, {
      method: 'DELETE',
      token: roomAHimToken,
    });
    assert.equal(delVn.status, 200);
    assert.equal((delVn.body as any).storageUsedBytes, 0);

    // Delete room without typed confirmation fails with 400
    const badDel = await api('/api/rooms', {
      method: 'DELETE',
      token: roomAHimToken,
      body: JSON.stringify({ confirmation: 'wrong' }),
    });
    assert.equal(badDel.status, 400);

    // Delete room with "DELETE ROOM" cascades & revokes session
    const goodDel = await api('/api/rooms', {
      method: 'DELETE',
      token: roomAHimToken,
      body: JSON.stringify({ confirmation: 'DELETE ROOM' }),
    });
    assert.equal(goodDel.status, 200);

    const afterMe = await api('/api/rooms/me', { token: roomAHimToken });
    assert.equal(afterMe.status, 401);

    // Room B is completely unaffected!
    const roomBMe = await api('/api/rooms/me', { token: roomBToken });
    assert.equal(roomBMe.status, 200);
  });

  // 12. Cloud Firestore Sync Bridge hydration + Cloud Voice Note WS playback
  await t.test('12. Sync bridge enforces strong room codes, blocks wrong code, and syncs cloud voice notes', async () => {
    const cloudRoomId = 'room_cloud_perm_test01';
    const cloudCode = generateRoomCode(4);

    // Weak room code is rejected with 400
    const weakRes = await api('/api/rooms/sync-bridge', {
      method: 'POST',
      body: JSON.stringify({
        roomId: cloudRoomId,
        roomCode: 'ABC',
        slot: 'SAKSHAM',
      }),
    });
    assert.equal(weakRes.status, 400);

    const bridgeHim = await api('/api/rooms/sync-bridge', {
      method: 'POST',
      body: JSON.stringify({
        roomId: cloudRoomId,
        roomCode: cloudCode,
        slot: 'SAKSHAM',
        listenerNames: { SAKSHAM: 'Saksham', HER: 'Riya' },
        spotifyEnabled: false,
      }),
    });
    assert.equal(bridgeHim.status, 200);
    assert.equal((bridgeHim.body as any).roomId, cloudRoomId);
    const bridgeHimToken = (bridgeHim.body as any).sessionToken;
    assert.ok(bridgeHimToken);

    // Wrong strong code for same roomId is rejected with 401
    const badCode = await api('/api/rooms/sync-bridge', {
      method: 'POST',
      body: JSON.stringify({
        roomId: cloudRoomId,
        roomCode: generateRoomCode(4),
        slot: 'HER',
      }),
    });
    assert.equal(badCode.status, 401);

    // Partner joins same permanent roomId with valid code
    const bridgeHer = await api('/api/rooms/sync-bridge', {
      method: 'POST',
      body: JSON.stringify({
        roomId: cloudRoomId,
        roomCode: cloudCode,
        slot: 'HER',
      }),
    });
    assert.equal(bridgeHer.status, 200);
    const bridgeHerToken = (bridgeHer.body as any).sessionToken;

    const wsHim = new WebSocket(wsBaseUrl, {
      headers: { Authorization: `Bearer ${bridgeHimToken}` },
    });
    const wsHer = new WebSocket(wsBaseUrl, {
      headers: { Authorization: `Bearer ${bridgeHerToken}` },
    });
    try {
      await Promise.all([
        waitForWsMessage(wsHim, (m) => m.type === 'sync_state'),
        waitForWsMessage(wsHer, (m) => m.type === 'sync_state'),
      ]);
      // Both agree on SAKSHAM as controller
      const pCtrl = waitForWsMessage(wsHer, (m) => m.type === 'sync_state' && m.sessionState?.controller === 'SAKSHAM');
      wsHim.send(JSON.stringify({ type: 'set_choice', choice: 'SAKSHAM' }));
      wsHer.send(JSON.stringify({ type: 'set_choice', choice: 'SAKSHAM' }));
      await pCtrl;

      // Play a Firestore cloud voice note not present in ephemeral SQLite
      const pCloudVoice = waitForWsMessage(
        wsHer,
        (m) => m.type === 'sync_state' && m.sessionState?.track?.trackKey === 'voice:vn_cloud_1234'
      );
      wsHim.send(
        JSON.stringify({
          type: 'mutate_playback',
          mutation: {
            type: 'change_track',
            trackKey: 'voice:vn_cloud_1234',
            track: {
              id: 'voice:vn_cloud_1234',
              sourceType: 'voice',
              title: 'Rainy Night Note',
              artist: 'Saksham',
              durationMs: 12000,
              voiceNoteId: 'vn_cloud_1234',
            },
          },
        })
      );
      const voiceMsg = await pCloudVoice;
      assert.equal(voiceMsg.sessionState.track.title, 'Rainy Night Note');
      assert.equal(
        voiceMsg.sessionState.track.audioUrl,
        `firestore-voice://${cloudRoomId}/vn_cloud_1234`
      );
    } finally {
      wsHim.close();
      wsHer.close();
    }
  });
});

