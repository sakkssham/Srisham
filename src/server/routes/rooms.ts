/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Router, Request, Response } from 'express';
import JSZip from 'jszip';
import { INITIAL_SESSION_STATE, UserIdentity } from '../../lib/session-state.js';
import { evaluateRoomCodeStrength, generateRoomCode } from '../../lib/room-codes.js';
import {
  decryptSecret,
  encryptSecret,
  generateId,
  generateRandomToken,
  hmacRoomCode,
  INVITE_TTL_MS,
  signSessionToken,
  timingSafeEqualStr,
} from '../security/crypto.js';
import { loadServerConfig, safeLog } from '../security/env.js';
import { verifyFirebaseIdToken } from '../security/firebase-id-token.js';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  getClientIp,
  setSessionCookie,
} from '../security/middleware.js';
import { roomCreateLimiter, roomJoinLimiter } from '../security/rate-limit.js';
import {
  ChangeRoomCodeBodySchema,
  CreateInviteBodySchema,
  CreateRoomBodySchema,
  DeleteRoomBodySchema,
  ExchangeInviteBodySchema,
  JoinRoomBodySchema,
  SyncBridgeBodySchema,
  UpdateRoomSettingsBodySchema,
} from '../security/schemas.js';
import {
  getMediaStore,
  getStorage,
  MAX_VOICE_STORAGE_BYTES_PER_ROOM,
} from '../storage/index.js';
import type { SyncServer } from '../sync-server.js';
import { spotifyService } from '../spotify-client.js';

function defaultDeviceName(req: Request, slot: UserIdentity): string {
  const ua = String(req.headers['user-agent'] || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone';
  if (/Android/i.test(ua)) return 'Android';
  if (/Macintosh/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows';
  return slot === 'HER' ? 'iPhone' : 'Phone';
}

export function createRoomsRouter(
  requireSession: (req: AuthenticatedRequest, res: Response, next: () => void) => void,
  getSyncServer: () => SyncServer | null
): Router {
  const router = Router();

  // Public non-secret room creation configuration
  router.get('/config', (_req: Request, res: Response) => {
    const cfg = loadServerConfig();
    res.json({
      roomCreationMode: cfg.roomCreationMode,
      requiresInviteKey: cfg.roomCreationMode === 'invite',
      spotifyConfigured: spotifyService.isConfigured(),
      searchEnabled: cfg.enableUnofficialJioSaavn,
    });
  });

  // Create a new permanent room
  router.post('/', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const limit = roomCreateLimiter.consume(ip);
    if (!limit.allowed) {
      res.status(429).json({ error: `Too many room creations. Try again in ${limit.retryAfterSec}s.` });
      return;
    }

    const parsed = CreateRoomBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room creation request' });
      return;
    }

    const cfg = loadServerConfig();
    const { slot, customCode, inviteKey, deviceName, spotifyEnabled } = parsed.data;

    if (cfg.roomCreationMode === 'invite') {
      if (!cfg.inviteKey || !inviteKey || !timingSafeEqualStr(inviteKey, cfg.inviteKey)) {
        res.status(403).json({ error: 'Valid invite key is required to create a room' });
        return;
      }
    }

    const storage = getStorage();
    let roomCode = customCode ? customCode.trim() : generateRoomCode(4);
    const strength = evaluateRoomCodeStrength(roomCode);
    if (!strength.valid) {
      res.status(400).json({ error: strength.reason || 'Room code is too weak' });
      return;
    }

    const codeHash = hmacRoomCode(roomCode);
    if (storage.getRoomByCodeHash(codeHash)) {
      if (customCode) {
        res.status(409).json({ error: 'That room code is already in use. Choose another.' });
        return;
      }
      roomCode = generateRoomCode(4);
    }

    const now = Date.now();
    const room = storage.createRoom({
      codeHash: hmacRoomCode(roomCode),
      codeEncrypted: encryptSecret(roomCode),
      createdAt: now,
      spotifyEnabled: spotifyEnabled ?? spotifyService.isConfigured(),
      listenerNames: { SAKSHAM: 'Him', HER: 'Her' },
      lastActive: { SAKSHAM: slot === 'SAKSHAM' ? now : null, HER: slot === 'HER' ? now : null },
      sessionState: { ...INITIAL_SESSION_STATE, serverTime: now },
      playbackMode: { shuffle: false, repeat: 'off' },
    });

    const deviceId = generateId('dev');
    const cleanDeviceName = (deviceName || defaultDeviceName(req, slot)).slice(0, 64);
    storage.upsertDevice({
      id: deviceId,
      roomId: room.id,
      slot,
      deviceName: cleanDeviceName,
      createdAt: now,
      lastSeenAt: now,
    });

    const sessionToken = signSessionToken(room.id, slot, deviceId, now);
    setSessionCookie(req, res, sessionToken);

    safeLog('info', 'Created new private room', { roomId: room.id, slot });

    res.status(201).json({
      success: true,
      roomId: room.id,
      slot,
      deviceId,
      roomCode, // returned once on creation
      sessionToken,
      listenerNames: room.listenerNames,
      spotifyEnabled: room.spotifyEnabled,
    });
  });

  // Join an existing room with its room code
  router.post('/join', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const check = roomJoinLimiter.check(ip);
    if (!check.allowed) {
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${check.retryAfterSec}s.`,
        retryAfterSec: check.retryAfterSec,
      });
      return;
    }

    const parsed = JoinRoomBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid room code' });
      return;
    }

    const storage = getStorage();
    const { code, slot: requestedSlot, replaceDevice, deviceName } = parsed.data;
    const codeHash = hmacRoomCode(code);
    const room = storage.getRoomByCodeHash(codeHash);

    if (!room) {
      const fail = roomJoinLimiter.recordFailure(ip);
      res.status(fail.locked ? 429 : 401).json({
        error: fail.locked
          ? `Incorrect room code. Locked for ${fail.retryAfterSec}s.`
          : 'Room code not found. Check spelling and try again.',
      });
      return;
    }

    roomJoinLimiter.recordSuccess(ip);

    const devices = storage.listDevices(room.id);
    const sakshamDevices = devices.filter((d) => d.slot === 'SAKSHAM');
    const herDevices = devices.filter((d) => d.slot === 'HER');

    let targetSlot: UserIdentity;
    if (requestedSlot) {
      targetSlot = requestedSlot;
    } else if (sakshamDevices.length === 0) {
      targetSlot = 'SAKSHAM';
    } else if (herDevices.length === 0) {
      targetSlot = 'HER';
    } else {
      targetSlot = 'HER';
    }

    const occupied = devices.filter((d) => d.slot === targetSlot);
    if (occupied.length > 0 && !replaceDevice) {
      res.status(409).json({
        error: 'That slot already has a paired device. Confirm to replace the previous device.',
        code: 'SLOT_OCCUPIED',
        slot: targetSlot,
        existingDeviceName: occupied[0].deviceName,
      });
      return;
    }

    if (occupied.length > 0 && replaceDevice) {
      const syncServer = getSyncServer();
      for (const old of occupied) {
        syncServer?.disconnectDevice(room.id, old.id, 'Replaced by new device');
      }
      storage.removeDevicesInSlot(room.id, targetSlot);
    }

    const now = Date.now();
    const deviceId = generateId('dev');
    const cleanDeviceName = (deviceName || defaultDeviceName(req, targetSlot)).slice(0, 64);
    storage.upsertDevice({
      id: deviceId,
      roomId: room.id,
      slot: targetSlot,
      deviceName: cleanDeviceName,
      createdAt: now,
      lastSeenAt: now,
    });
    storage.updateLastActive(room.id, targetSlot, now);

    const sessionToken = signSessionToken(room.id, targetSlot, deviceId, now);
    setSessionCookie(req, res, sessionToken);

    res.json({
      success: true,
      roomId: room.id,
      slot: targetSlot,
      deviceId,
      sessionToken,
      listenerNames: room.listenerNames,
      spotifyEnabled: room.spotifyEnabled,
    });
  });

  // Hydrate or reconnect a permanent Firestore room on the real-time WebSocket sync server.
  // Enforces room-code strength, rate limits, and invite-key or verified Firebase ID token when hydrating a cold room.
  router.post('/sync-bridge', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const check = roomJoinLimiter.check(ip);
    if (!check.allowed) {
      res.status(429).json({
        error: `Too many requests. Try again in ${check.retryAfterSec}s.`,
        retryAfterSec: check.retryAfterSec,
      });
      return;
    }

    const parsed = SyncBridgeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room sync bridge payload' });
      return;
    }

    const cfg = loadServerConfig();
    const storage = getStorage();
    const {
      roomId,
      roomCode,
      slot,
      inviteKey,
      firebaseIdToken,
      listenerNames,
      spotifyEnabled,
      deviceName,
    } = parsed.data;

    const strength = evaluateRoomCodeStrength(roomCode);
    if (!strength.valid) {
      res.status(400).json({ error: strength.reason || 'Room code is too weak' });
      return;
    }

    const codeHash = hmacRoomCode(roomCode);
    const now = Date.now();

    let room = storage.getRoomById(roomId);
    let hydrated = false;

    if (room) {
      if (!timingSafeEqualStr(room.codeHash, codeHash)) {
        const fail = roomJoinLimiter.recordFailure(ip);
        res.status(fail.locked ? 429 : 401).json({
          error: fail.locked
            ? `Room verification failed. Locked for ${fail.retryAfterSec}s.`
            : 'Room code mismatch for this room.',
        });
        return;
      }
      roomJoinLimiter.recordSuccess(ip);
      if (listenerNames) {
        storage.updateListenerNames(room.id, listenerNames);
        room = { ...room, listenerNames };
      }
    } else {
      const createLimit = roomCreateLimiter.consume(ip);
      if (!createLimit.allowed) {
        res.status(429).json({
          error: `Too many room hydrations. Try again in ${createLimit.retryAfterSec}s.`,
        });
        return;
      }

      if (cfg.roomCreationMode === 'invite') {
        const hasValidInviteKey = Boolean(
          cfg.inviteKey && inviteKey && timingSafeEqualStr(inviteKey, cfg.inviteKey)
        );
        if (!hasValidInviteKey) {
          const headerToken =
            typeof req.headers['x-firebase-id-token'] === 'string'
              ? req.headers['x-firebase-id-token'].trim()
              : undefined;
          const verifiedUser = await verifyFirebaseIdToken(headerToken || firebaseIdToken);
          if (!verifiedUser || !verifiedUser.emailVerified) {
            res.status(403).json({
              error: 'Valid invite key or verified account token is required to hydrate a room.',
            });
            return;
          }
        }
      }

      roomJoinLimiter.recordSuccess(ip);
      room = storage.createRoom({
        id: roomId,
        codeHash,
        codeEncrypted: encryptSecret(roomCode),
        createdAt: now,
        spotifyEnabled: spotifyEnabled ?? spotifyService.isConfigured(),
        listenerNames: listenerNames || { SAKSHAM: 'Him', HER: 'Her' },
        lastActive: { SAKSHAM: slot === 'SAKSHAM' ? now : null, HER: slot === 'HER' ? now : null },
        sessionState: { ...INITIAL_SESSION_STATE, serverTime: now },
        playbackMode: { shuffle: false, repeat: 'off' },
      });
      hydrated = true;
    }

    // Replace any stale device entry for this slot on seamless rejoin
    const existingDevices = storage.listDevices(room.id).filter((d) => d.slot === slot);
    if (existingDevices.length > 0) {
      const syncServer = getSyncServer();
      for (const old of existingDevices) {
        syncServer?.disconnectDevice(room.id, old.id, 'Reconnected from device');
      }
      storage.removeDevicesInSlot(room.id, slot);
    }

    const deviceId = generateId('dev');
    const cleanDeviceName = (deviceName || defaultDeviceName(req, slot)).slice(0, 64);
    storage.upsertDevice({
      id: deviceId,
      roomId: room.id,
      slot,
      deviceName: cleanDeviceName,
      createdAt: now,
      lastSeenAt: now,
    });
    storage.updateLastActive(room.id, slot, now);

    const sessionToken = signSessionToken(room.id, slot, deviceId, now);
    setSessionCookie(req, res, sessionToken);

    res.json({
      success: true,
      hydrated,
      roomId: room.id,
      slot,
      deviceId,
      sessionToken,
      listenerNames: room.listenerNames,
      spotifyEnabled: room.spotifyEnabled,
    });
  });

  // Create a single-use 24-hour invite token (keeps room code out of URLs)
  router.post('/invite', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = CreateInviteBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invite options' });
      return;
    }

    const storage = getStorage();
    const now = Date.now();
    storage.pruneExpiredInvites(now);

    const rawToken = generateRandomToken(24);
    const tokenHash = hmacRoomCode(rawToken);
    const defaultPartnerSlot: UserIdentity = session.slot === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
    const targetSlot = parsed.data.targetSlot || defaultPartnerSlot;
    const expiresAt = now + INVITE_TTL_MS;

    storage.createInvite({
      tokenHash,
      roomId: session.roomId,
      targetSlot,
      createdBySlot: session.slot,
      createdAt: now,
      expiresAt,
      usedAt: null,
    });

    res.status(201).json({
      success: true,
      inviteToken: rawToken,
      targetSlot,
      expiresAt,
    });
  });

  // Exchange a single-use invite token for a room session
  router.post('/invite/exchange', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const check = roomJoinLimiter.check(ip);
    if (!check.allowed) {
      res.status(429).json({ error: `Too many attempts. Try again in ${check.retryAfterSec}s.` });
      return;
    }

    const parsed = ExchangeInviteBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invite link' });
      return;
    }

    const storage = getStorage();
    const now = Date.now();
    const tokenHash = hmacRoomCode(parsed.data.token);
    const invite = storage.consumeInvite(tokenHash, now);

    if (!invite) {
      roomJoinLimiter.recordFailure(ip);
      res.status(401).json({ error: 'This invite link has expired or was already used.' });
      return;
    }

    const room = storage.getRoomById(invite.roomId);
    if (!room) {
      res.status(404).json({ error: 'Room no longer exists' });
      return;
    }

    roomJoinLimiter.recordSuccess(ip);
    const slot: UserIdentity = parsed.data.slot || invite.targetSlot || 'HER';

    // Replace existing device in target slot cleanly when accepting a fresh invite
    const existingInSlot = storage.listDevices(room.id).filter((d) => d.slot === slot);
    if (existingInSlot.length > 0) {
      const syncServer = getSyncServer();
      for (const old of existingInSlot) {
        syncServer?.disconnectDevice(room.id, old.id, 'Replaced via invite');
      }
      storage.removeDevicesInSlot(room.id, slot);
    }

    const deviceId = generateId('dev');
    const cleanDeviceName = (parsed.data.deviceName || defaultDeviceName(req, slot)).slice(0, 64);
    storage.upsertDevice({
      id: deviceId,
      roomId: room.id,
      slot,
      deviceName: cleanDeviceName,
      createdAt: now,
      lastSeenAt: now,
    });
    storage.updateLastActive(room.id, slot, now);

    const sessionToken = signSessionToken(room.id, slot, deviceId, now);
    setSessionCookie(req, res, sessionToken);

    res.json({
      success: true,
      roomId: room.id,
      slot,
      deviceId,
      sessionToken,
      listenerNames: room.listenerNames,
      spotifyEnabled: room.spotifyEnabled,
    });
  });

  // Current room metadata, paired devices, storage usage, optional tap-to-reveal room code
  router.get('/me', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const storage = getStorage();
    const room = storage.getRoomById(session.roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    const reveal = req.query.reveal === '1' || req.query.reveal === 'true';
    let roomCode: string | undefined;
    if (reveal) {
      try {
        roomCode = decryptSecret(room.codeEncrypted);
      } catch {
        roomCode = undefined;
      }
    }

    const devices = storage.listDevices(room.id).map((d) => ({
      id: d.id,
      slot: d.slot,
      deviceName: d.deviceName,
      createdAt: d.createdAt,
      lastSeenAt: d.lastSeenAt,
      isCurrent: d.id === session.deviceId,
    }));

    const storageUsedBytes = storage.getRoomMediaUsageBytes(room.id);

    res.json({
      roomId: room.id,
      slot: session.slot,
      deviceId: session.deviceId,
      createdAt: room.createdAt,
      spotifyEnabled: room.spotifyEnabled,
      spotifyConfigured: spotifyService.isConfigured(),
      listenerNames: room.listenerNames,
      playbackMode: room.playbackMode,
      devices,
      storageUsedBytes,
      storageLimitBytes: MAX_VOICE_STORAGE_BYTES_PER_ROOM,
      ...(reveal && roomCode ? { roomCode } : {}),
    });
  });

  // Change or regenerate room code while keeping all room data
  router.post('/code', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = ChangeRoomCodeBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room code change request' });
      return;
    }

    const storage = getStorage();
    const nextCode = parsed.data.newCode ? parsed.data.newCode.trim() : generateRoomCode(4);
    const strength = evaluateRoomCodeStrength(nextCode);
    if (!strength.valid) {
      res.status(400).json({ error: strength.reason || 'New room code is too weak' });
      return;
    }

    const nextHash = hmacRoomCode(nextCode);
    const conflict = storage.getRoomByCodeHash(nextHash);
    if (conflict && conflict.id !== session.roomId) {
      res.status(409).json({ error: 'That room code is already taken' });
      return;
    }

    storage.updateRoomCode(session.roomId, nextHash, encryptSecret(nextCode));

    let signedOutCount = 0;
    if (parsed.data.signOutOtherDevices) {
      const others = storage.listDevices(session.roomId).filter((d) => d.id !== session.deviceId);
      const syncServer = getSyncServer();
      for (const dev of others) {
        syncServer?.disconnectDevice(session.roomId, dev.id, 'Room code changed');
      }
      signedOutCount = storage.removeOtherDevices(session.roomId, session.deviceId);
    }

    res.json({
      success: true,
      roomCode: nextCode,
      signedOutCount,
    });
  });

  // Update room settings (e.g., spotifyEnabled)
  router.patch('/settings', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = UpdateRoomSettingsBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room settings' });
      return;
    }

    const storage = getStorage();
    storage.updateRoomSettings(session.roomId, parsed.data);
    void getSyncServer()?.broadcastRoomState(session.roomId);
    res.json({ success: true, ...parsed.data });
  });

  // Leave room on this device only
  router.post('/leave', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const storage = getStorage();
    storage.removeDevice(session.roomId, session.deviceId);
    getSyncServer()?.disconnectDevice(session.roomId, session.deviceId, 'Left room');
    clearSessionCookie(req, res);
    res.json({ success: true });
  });

  // Remove a paired device from the room
  router.delete('/devices/:id', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const targetId = String(req.params.id || '').trim();
    if (!targetId) {
      res.status(400).json({ error: 'Missing device id' });
      return;
    }
    const storage = getStorage();
    const removed = storage.removeDevice(session.roomId, targetId);
    if (!removed) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    getSyncServer()?.disconnectDevice(session.roomId, targetId, 'Device removed');
    if (targetId === session.deviceId) {
      clearSessionCookie(req, res);
    }
    res.json({ success: true });
  });

  // Export all room data + media files as a downloadable ZIP archive
  router.get('/export', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const storage = getStorage();
    const media = getMediaStore();
    const bundle = storage.buildRoomExport(session.roomId);
    if (!bundle) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    try {
      const zip = new JSZip();
      zip.file('room-data.json', JSON.stringify(bundle, null, 2));
      const mediaFolder = zip.folder('media');
      for (const vn of bundle.voiceNotes) {
        const audioBuf = await media.readBuffer(vn.audioMediaId);
        if (audioBuf && mediaFolder) {
          mediaFolder.file(vn.audioMediaId, audioBuf);
        }
        if (vn.coverMediaId) {
          const coverBuf = await media.readBuffer(vn.coverMediaId);
          if (coverBuf && mediaFolder) {
            mediaFolder.file(vn.coverMediaId, coverBuf);
          }
        }
      }

      const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="synctwo-room-${stamp}.zip"`);
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch (err) {
      safeLog('error', 'Room export failed', {
        error: err instanceof Error ? err.message : 'export error',
      });
      res.status(500).json({ error: 'Could not generate room export archive' });
    }
  });

  // Delete room permanently (cascades DB + deletes all media files)
  router.delete('/', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = DeleteRoomBodySchema.safeParse(req.body || {});
    if (!parsed.success || parsed.data.confirmation !== 'DELETE ROOM') {
      res.status(400).json({ error: 'Type "DELETE ROOM" to confirm permanent room deletion.' });
      return;
    }

    const storage = getStorage();
    const media = getMediaStore();
    const mediaIds = storage.deleteRoomCascade(session.roomId);
    await media.deleteMany(mediaIds);
    getSyncServer()?.disconnectRoom(session.roomId, 'Room permanently deleted');
    clearSessionCookie(req, res);

    safeLog('info', 'Permanently deleted room and associated media', {
      roomId: session.roomId,
      deletedMediaCount: mediaIds.length,
    });
    res.json({ success: true });
  });

  return router;
}
