/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { INITIAL_SESSION_STATE, SessionState, UserIdentity } from '../../lib/session-state.js';
import { ROMANTIC_55_PLAYLIST } from '../../lib/romantic-playlist.js';
import { MAX_SESSION_NOTES, validateSharedNote } from '../../lib/shared-notes.js';
import { evaluateRoomCodeStrength, generateRoomCode } from '../../lib/room-codes.js';
import { loadServerConfig, safeLog } from '../security/env.js';
import { encryptSecret, hmacRoomCode } from '../security/crypto.js';
import type { Storage } from '../storage/types.js';
import type { DrawingStroke } from '../../lib/drawing-types.js';

interface LegacyStoreShape {
  listenerNames?: { SAKSHAM?: string; HER?: string };
  lastSessionState?: Partial<SessionState>;
  lastDrawingStrokes?: DrawingStroke[];
  lastSharedNotes?: Array<{
    id?: string;
    author?: UserIdentity;
    text?: string;
    createdAt?: number;
    dedicatedTrack?: { id: string; title: string; artist: string };
  }>;
  lastActive?: { SAKSHAM?: number | null; HER?: number | null };
}

/**
 * One-time migration from `.data/synctwo_store.json` when LEGACY_IMPORT=true.
 * Discards old pairingSecret and Spotify tokens for security.
 */
export function runLegacyImportIfEnabled(storage: Storage): { imported: boolean; roomId?: string } {
  const cfg = loadServerConfig();
  if (!cfg.legacyImport) return { imported: false };

  const legacyPath = path.join(cfg.dataDir, 'synctwo_store.json');
  if (!fs.existsSync(legacyPath)) {
    return { imported: false };
  }

  try {
    const raw = fs.readFileSync(legacyPath, 'utf8');
    const parsed = JSON.parse(raw) as LegacyStoreShape;

    let roomCode = cfg.legacyImportRoomCode;
    if (!roomCode || !evaluateRoomCodeStrength(roomCode).valid) {
      roomCode = generateRoomCode(4);
    }

    const codeHash = hmacRoomCode(roomCode);
    const existing = storage.getRoomByCodeHash(codeHash);
    if (existing) {
      safeLog('warn', 'Legacy import skipped: a room with that code already exists.');
      return { imported: false };
    }

    const sakshamName = (parsed.listenerNames?.SAKSHAM || 'Him').trim().slice(0, 24) || 'Him';
    const herName = (parsed.listenerNames?.HER || 'Her').trim().slice(0, 24) || 'Her';

    // Validate last track against built-in playlist; fall back to default track if unrecognized
    let sessionState: SessionState = {
      ...INITIAL_SESSION_STATE,
      serverTime: Date.now(),
    };
    const legacyTrackId = parsed.lastSessionState?.track?.id;
    const knownTrack = legacyTrackId
      ? ROMANTIC_55_PLAYLIST.find((t) => t.id === legacyTrackId)
      : undefined;
    if (knownTrack) {
      sessionState = {
        ...sessionState,
        track: knownTrack,
        playing: false,
        positionMs: Math.max(
          0,
          Math.min(knownTrack.durationMs, Number(parsed.lastSessionState?.positionMs) || 0)
        ),
        rev: Math.max(1, Number(parsed.lastSessionState?.rev) || 1),
      };
    }

    const room = storage.createRoom({
      codeHash,
      codeEncrypted: encryptSecret(roomCode),
      createdAt: Date.now(),
      spotifyEnabled: true,
      listenerNames: { SAKSHAM: sakshamName, HER: herName },
      lastActive: {
        SAKSHAM: parsed.lastActive?.SAKSHAM ?? null,
        HER: parsed.lastActive?.HER ?? null,
      },
      sessionState,
      playbackMode: { shuffle: false, repeat: 'off' },
    });

    // Migrate notes safely
    if (Array.isArray(parsed.lastSharedNotes)) {
      for (const n of parsed.lastSharedNotes.slice(-MAX_SESSION_NOTES)) {
        if (!n.text || (n.author !== 'SAKSHAM' && n.author !== 'HER')) continue;
        const val = validateSharedNote(n.text);
        if (!val.valid) continue;
        storage.addNote(
          room.id,
          {
            id: n.id || `legacy-note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            author: n.author,
            text: val.sanitized,
            wordCount: val.wordCount,
            createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
            dedicatedTrack: n.dedicatedTrack,
          },
          MAX_SESSION_NOTES
        );
      }
    }

    // Migrate canvas strokes safely
    if (Array.isArray(parsed.lastDrawingStrokes)) {
      for (const s of parsed.lastDrawingStrokes.slice(-5000)) {
        if (!s?.id || !Array.isArray(s.points) || s.points.length === 0) continue;
        const author: UserIdentity = s.author === 'HER' ? 'HER' : 'SAKSHAM';
        storage.addStroke(room.id, {
          id: s.id,
          author,
          color: typeof s.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.color) ? s.color : '#60a5fa',
          width: Math.max(1, Math.min(40, Number(s.width) || 4)),
          points: s.points.slice(0, 2000),
          timestamp: typeof s.timestamp === 'number' ? s.timestamp : Date.now(),
        });
      }
    }

    fs.renameSync(legacyPath, `${legacyPath}.imported`);
    safeLog('info', 'Legacy data migrated into new multi-tenant room. Old secrets and Spotify tokens were discarded.', {
      roomId: room.id,
    });
    console.log(`[SyncTwo] Legacy migration created room ${room.id}. One-time room code: ${roomCode}`);
    return { imported: true, roomId: room.id };
  } catch (err) {
    safeLog('error', 'Legacy import failed', {
      error: err instanceof Error ? err.message : 'unknown error',
    });
    return { imported: false };
  }
}
