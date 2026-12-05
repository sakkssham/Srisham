/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { INITIAL_SESSION_STATE, SessionState, UserIdentity } from '../../lib/session-state.js';
import type { DrawingStroke } from '../../lib/drawing-types.js';
import type { SharedNote } from '../../lib/shared-notes.js';
import { generateId } from '../security/crypto.js';
import {
  AddedTrackRecord,
  MAX_CANVAS_STROKES_PER_ROOM,
  RoomDeviceRecord,
  RoomExportBundle,
  RoomInviteRecord,
  RoomRecord,
  RoomSpotifyUserRecord,
  Storage,
  TrackHealRecord,
  TrackLikeRecord,
  VoiceNoteRecord,
} from './types.js';

export class SqliteStorage implements Storage {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL UNIQUE,
        code_encrypted TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        spotify_enabled INTEGER NOT NULL DEFAULT 1,
        listener_names_json TEXT NOT NULL,
        last_active_json TEXT NOT NULL,
        session_state_json TEXT NOT NULL,
        playback_mode_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS room_devices (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        slot TEXT NOT NULL,
        device_name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_room_devices_room ON room_devices(room_id);
      CREATE INDEX IF NOT EXISTS idx_room_devices_room_slot ON room_devices(room_id, slot);

      CREATE TABLE IF NOT EXISTS room_invites (
        token_hash TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        target_slot TEXT,
        created_by_slot TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER,
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_room_invites_room ON room_invites(room_id);

      CREATE TABLE IF NOT EXISTS room_notes (
        id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        author TEXT NOT NULL,
        text TEXT NOT NULL,
        word_count INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        dedicated_track_json TEXT,
        PRIMARY KEY (room_id, id),
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_room_notes_room_created ON room_notes(room_id, created_at);

      CREATE TABLE IF NOT EXISTS room_strokes (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        author TEXT NOT NULL,
        color TEXT NOT NULL,
        width REAL NOT NULL,
        points_json TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        UNIQUE(room_id, id),
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_room_strokes_room_seq ON room_strokes(room_id, seq);

      CREATE TABLE IF NOT EXISTS room_spotify_users (
        room_id TEXT NOT NULL,
        slot TEXT NOT NULL,
        access_token_encrypted TEXT,
        refresh_token_encrypted TEXT,
        token_expiry INTEGER NOT NULL DEFAULT 0,
        display_name TEXT,
        is_premium INTEGER NOT NULL DEFAULT 0,
        device_id TEXT,
        device_name TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (room_id, slot),
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS room_added_tracks (
        id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        track_key TEXT NOT NULL,
        provider TEXT NOT NULL,
        external_id TEXT,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        album_art_url TEXT NOT NULL,
        audio_url TEXT NOT NULL,
        genre TEXT NOT NULL,
        added_by TEXT NOT NULL,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (room_id, track_key),
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_room_added_tracks_room ON room_added_tracks(room_id, added_at);

      CREATE TABLE IF NOT EXISTS track_heal_cache (
        builtin_track_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        external_id TEXT NOT NULL,
        audio_url TEXT NOT NULL,
        album_art_url TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        healed_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS room_likes (
        room_id TEXT NOT NULL,
        slot TEXT NOT NULL,
        track_key TEXT NOT NULL,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        album_art_url TEXT NOT NULL,
        liked_at INTEGER NOT NULL,
        PRIMARY KEY (room_id, slot, track_key),
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_room_likes_room ON room_likes(room_id, liked_at DESC);

      CREATE TABLE IF NOT EXISTS room_voice_notes (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        track_key TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        credit TEXT NOT NULL,
        credit_mode TEXT NOT NULL,
        uploaded_by TEXT NOT NULL,
        audio_media_id TEXT NOT NULL,
        audio_mime_type TEXT NOT NULL,
        audio_size_bytes INTEGER NOT NULL,
        cover_media_id TEXT,
        cover_mime_type TEXT,
        cover_size_bytes INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL,
        transcoded INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_room_voice_notes_room ON room_voice_notes(room_id, created_at DESC);
    `);
  }

  public ping(): boolean {
    try {
      const row = this.db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
      return row?.ok === 1;
    } catch {
      return false;
    }
  }

  public close(): void {
    this.db.close();
  }

  private mapRoomRow(row: Record<string, unknown>): RoomRecord {
    return {
      id: String(row.id),
      codeHash: String(row.code_hash),
      codeEncrypted: String(row.code_encrypted),
      createdAt: Number(row.created_at),
      spotifyEnabled: Number(row.spotify_enabled) === 1,
      listenerNames: JSON.parse(String(row.listener_names_json)),
      lastActive: JSON.parse(String(row.last_active_json)),
      sessionState: JSON.parse(String(row.session_state_json)),
      playbackMode: JSON.parse(String(row.playback_mode_json)),
    };
  }

  public createRoom(room: Omit<RoomRecord, 'id'> & { id?: string }): RoomRecord {
    const id = room.id || generateId('room');
    const record: RoomRecord = {
      id,
      codeHash: room.codeHash,
      codeEncrypted: room.codeEncrypted,
      createdAt: room.createdAt,
      spotifyEnabled: room.spotifyEnabled,
      listenerNames: room.listenerNames || { SAKSHAM: 'Him', HER: 'Her' },
      lastActive: room.lastActive || { SAKSHAM: null, HER: null },
      sessionState: room.sessionState || { ...INITIAL_SESSION_STATE, serverTime: Date.now() },
      playbackMode: room.playbackMode || { shuffle: false, repeat: 'off' },
    };

    this.db
      .prepare(
        `INSERT INTO rooms (
          id, code_hash, code_encrypted, created_at, spotify_enabled,
          listener_names_json, last_active_json, session_state_json, playback_mode_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.codeHash,
        record.codeEncrypted,
        record.createdAt,
        record.spotifyEnabled ? 1 : 0,
        JSON.stringify(record.listenerNames),
        JSON.stringify(record.lastActive),
        JSON.stringify(record.sessionState),
        JSON.stringify(record.playbackMode)
      );

    return record;
  }

  public getRoomById(roomId: string): RoomRecord | null {
    const row = this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapRoomRow(row) : null;
  }

  public getRoomByCodeHash(codeHash: string): RoomRecord | null {
    const row = this.db.prepare('SELECT * FROM rooms WHERE code_hash = ?').get(codeHash) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapRoomRow(row) : null;
  }

  public updateRoomCode(roomId: string, newCodeHash: string, newCodeEncrypted: string): void {
    this.db
      .prepare('UPDATE rooms SET code_hash = ?, code_encrypted = ? WHERE id = ?')
      .run(newCodeHash, newCodeEncrypted, roomId);
  }

  public updateRoomSettings(roomId: string, patch: { spotifyEnabled?: boolean }): void {
    if (patch.spotifyEnabled !== undefined) {
      this.db
        .prepare('UPDATE rooms SET spotify_enabled = ? WHERE id = ?')
        .run(patch.spotifyEnabled ? 1 : 0, roomId);
    }
  }

  public updateListenerNames(roomId: string, names: { SAKSHAM: string; HER: string }): void {
    this.db
      .prepare('UPDATE rooms SET listener_names_json = ? WHERE id = ?')
      .run(JSON.stringify(names), roomId);
  }

  public updateLastActive(roomId: string, slot: UserIdentity, ts: number): void {
    const room = this.getRoomById(roomId);
    if (!room) return;
    const next = { ...room.lastActive, [slot]: ts };
    this.db
      .prepare('UPDATE rooms SET last_active_json = ? WHERE id = ?')
      .run(JSON.stringify(next), roomId);
  }

  public saveSessionState(roomId: string, state: SessionState): void {
    this.db
      .prepare('UPDATE rooms SET session_state_json = ? WHERE id = ?')
      .run(JSON.stringify(state), roomId);
  }

  public updatePlaybackMode(roomId: string, mode: { shuffle: boolean; repeat: 'off' | 'all' | 'one' }): void {
    this.db
      .prepare('UPDATE rooms SET playback_mode_json = ? WHERE id = ?')
      .run(JSON.stringify(mode), roomId);
  }

  public deleteRoomCascade(roomId: string): string[] {
    const mediaRows = this.db
      .prepare('SELECT audio_media_id, cover_media_id FROM room_voice_notes WHERE room_id = ?')
      .all(roomId) as Array<{ audio_media_id: string; cover_media_id: string | null }>;

    const mediaIds: string[] = [];
    for (const r of mediaRows) {
      if (r.audio_media_id) mediaIds.push(r.audio_media_id);
      if (r.cover_media_id) mediaIds.push(r.cover_media_id);
    }

    this.db.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
    return mediaIds;
  }

  // Devices
  public upsertDevice(device: RoomDeviceRecord): RoomDeviceRecord {
    this.db
      .prepare(
        `INSERT INTO room_devices (id, room_id, slot, device_name, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           slot = excluded.slot,
           device_name = excluded.device_name,
           last_seen_at = excluded.last_seen_at`
      )
      .run(device.id, device.roomId, device.slot, device.deviceName, device.createdAt, device.lastSeenAt);
    return device;
  }

  public getDevice(roomId: string, deviceId: string): RoomDeviceRecord | null {
    const row = this.db
      .prepare('SELECT * FROM room_devices WHERE room_id = ? AND id = ?')
      .get(roomId, deviceId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      slot: String(row.slot) as UserIdentity,
      deviceName: String(row.device_name),
      createdAt: Number(row.created_at),
      lastSeenAt: Number(row.last_seen_at),
    };
  }

  public listDevices(roomId: string): RoomDeviceRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM room_devices WHERE room_id = ? ORDER BY created_at ASC')
      .all(roomId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      slot: String(row.slot) as UserIdentity,
      deviceName: String(row.device_name),
      createdAt: Number(row.created_at),
      lastSeenAt: Number(row.last_seen_at),
    }));
  }

  public touchDevice(roomId: string, deviceId: string, ts: number): void {
    this.db
      .prepare('UPDATE room_devices SET last_seen_at = ? WHERE room_id = ? AND id = ?')
      .run(ts, roomId, deviceId);
  }

  public removeDevice(roomId: string, deviceId: string): boolean {
    const result = this.db
      .prepare('DELETE FROM room_devices WHERE room_id = ? AND id = ?')
      .run(roomId, deviceId);
    return Number(result.changes) > 0;
  }

  public removeOtherDevices(roomId: string, keepDeviceId: string): number {
    const result = this.db
      .prepare('DELETE FROM room_devices WHERE room_id = ? AND id != ?')
      .run(roomId, keepDeviceId);
    return Number(result.changes);
  }

  public removeDevicesInSlot(roomId: string, slot: UserIdentity): number {
    const result = this.db
      .prepare('DELETE FROM room_devices WHERE room_id = ? AND slot = ?')
      .run(roomId, slot);
    return Number(result.changes);
  }

  // Invites
  public createInvite(invite: RoomInviteRecord): void {
    this.db
      .prepare(
        `INSERT INTO room_invites (token_hash, room_id, target_slot, created_by_slot, created_at, expires_at, used_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(
        invite.tokenHash,
        invite.roomId,
        invite.targetSlot,
        invite.createdBySlot,
        invite.createdAt,
        invite.expiresAt
      );
  }

  public consumeInvite(tokenHash: string, now: number): RoomInviteRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM room_invites
         WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`
      )
      .get(tokenHash, now) as Record<string, unknown> | undefined;
    if (!row) return null;

    const updated = this.db
      .prepare('UPDATE room_invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL')
      .run(now, tokenHash);
    if (Number(updated.changes) === 0) return null;

    return {
      tokenHash: String(row.token_hash),
      roomId: String(row.room_id),
      targetSlot: row.target_slot ? (String(row.target_slot) as UserIdentity) : null,
      createdBySlot: String(row.created_by_slot) as UserIdentity,
      createdAt: Number(row.created_at),
      expiresAt: Number(row.expires_at),
      usedAt: now,
    };
  }

  public pruneExpiredInvites(now: number): void {
    this.db.prepare('DELETE FROM room_invites WHERE expires_at <= ? OR used_at IS NOT NULL').run(now);
  }

  // Notes
  public listNotes(roomId: string): SharedNote[] {
    const rows = this.db
      .prepare('SELECT * FROM room_notes WHERE room_id = ? ORDER BY created_at ASC')
      .all(roomId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      author: String(row.author) as UserIdentity,
      text: String(row.text),
      wordCount: Number(row.word_count),
      createdAt: Number(row.created_at),
      dedicatedTrack: row.dedicated_track_json
        ? JSON.parse(String(row.dedicated_track_json))
        : undefined,
    }));
  }

  public addNote(roomId: string, note: SharedNote, maxNotes: number): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO room_notes (id, room_id, author, text, word_count, created_at, dedicated_track_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        note.id,
        roomId,
        note.author,
        note.text,
        note.wordCount,
        note.createdAt,
        note.dedicatedTrack ? JSON.stringify(note.dedicatedTrack) : null
      );

    // Prune oldest notes exceeding maxNotes
    const countRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM room_notes WHERE room_id = ?')
      .get(roomId) as { cnt: number };
    if (countRow.cnt > maxNotes) {
      const excess = countRow.cnt - maxNotes;
      this.db
        .prepare(
          `DELETE FROM room_notes WHERE room_id = ? AND id IN (
            SELECT id FROM room_notes WHERE room_id = ? ORDER BY created_at ASC LIMIT ?
          )`
        )
        .run(roomId, roomId, excess);
    }
  }

  public deleteNote(roomId: string, noteId: string, authorSlot?: UserIdentity): boolean {
    if (authorSlot) {
      const res = this.db
        .prepare('DELETE FROM room_notes WHERE room_id = ? AND id = ? AND author = ?')
        .run(roomId, noteId, authorSlot);
      return Number(res.changes) > 0;
    }
    const res = this.db
      .prepare('DELETE FROM room_notes WHERE room_id = ? AND id = ?')
      .run(roomId, noteId);
    return Number(res.changes) > 0;
  }

  public clearNotes(roomId: string): void {
    this.db.prepare('DELETE FROM room_notes WHERE room_id = ?').run(roomId);
  }

  // Canvas strokes
  public listStrokes(roomId: string): DrawingStroke[] {
    const rows = this.db
      .prepare('SELECT id, author, color, width, points_json, timestamp FROM room_strokes WHERE room_id = ? ORDER BY seq ASC')
      .all(roomId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      author: String(row.author) as UserIdentity,
      color: String(row.color),
      width: Number(row.width),
      points: JSON.parse(String(row.points_json)),
      timestamp: Number(row.timestamp),
    }));
  }

  public addStroke(roomId: string, stroke: DrawingStroke): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO room_strokes (id, room_id, author, color, width, points_json, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        stroke.id,
        roomId,
        stroke.author,
        stroke.color,
        stroke.width,
        JSON.stringify(stroke.points),
        stroke.timestamp
      );

    const countRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM room_strokes WHERE room_id = ?')
      .get(roomId) as { cnt: number };
    if (countRow.cnt > MAX_CANVAS_STROKES_PER_ROOM) {
      const excess = countRow.cnt - MAX_CANVAS_STROKES_PER_ROOM;
      this.db
        .prepare(
          `DELETE FROM room_strokes WHERE seq IN (
            SELECT seq FROM room_strokes WHERE room_id = ? ORDER BY seq ASC LIMIT ?
          )`
        )
        .run(roomId, excess);
    }
  }

  public undoLastStrokeByAuthor(roomId: string, author: UserIdentity): DrawingStroke[] {
    const lastRow = this.db
      .prepare(
        'SELECT seq FROM room_strokes WHERE room_id = ? AND author = ? ORDER BY seq DESC LIMIT 1'
      )
      .get(roomId, author) as { seq: number } | undefined;
    if (lastRow) {
      this.db.prepare('DELETE FROM room_strokes WHERE seq = ?').run(lastRow.seq);
    }
    return this.listStrokes(roomId);
  }

  public clearStrokes(roomId: string): void {
    this.db.prepare('DELETE FROM room_strokes WHERE room_id = ?').run(roomId);
  }

  // Spotify per room+slot
  public getSpotifyUser(roomId: string, slot: UserIdentity): RoomSpotifyUserRecord | null {
    const row = this.db
      .prepare('SELECT * FROM room_spotify_users WHERE room_id = ? AND slot = ?')
      .get(roomId, slot) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      roomId: String(row.room_id),
      slot: String(row.slot) as UserIdentity,
      accessTokenEncrypted: row.access_token_encrypted ? String(row.access_token_encrypted) : null,
      refreshTokenEncrypted: row.refresh_token_encrypted ? String(row.refresh_token_encrypted) : null,
      tokenExpiry: Number(row.token_expiry),
      displayName: row.display_name ? String(row.display_name) : null,
      isPremium: Number(row.is_premium) === 1,
      deviceId: row.device_id ? String(row.device_id) : null,
      deviceName: row.device_name ? String(row.device_name) : null,
      updatedAt: Number(row.updated_at),
    };
  }

  public upsertSpotifyUser(record: RoomSpotifyUserRecord): void {
    this.db
      .prepare(
        `INSERT INTO room_spotify_users (
          room_id, slot, access_token_encrypted, refresh_token_encrypted,
          token_expiry, display_name, is_premium, device_id, device_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(room_id, slot) DO UPDATE SET
          access_token_encrypted = excluded.access_token_encrypted,
          refresh_token_encrypted = excluded.refresh_token_encrypted,
          token_expiry = excluded.token_expiry,
          display_name = excluded.display_name,
          is_premium = excluded.is_premium,
          device_id = excluded.device_id,
          device_name = excluded.device_name,
          updated_at = excluded.updated_at`
      )
      .run(
        record.roomId,
        record.slot,
        record.accessTokenEncrypted,
        record.refreshTokenEncrypted,
        record.tokenExpiry,
        record.displayName,
        record.isPremium ? 1 : 0,
        record.deviceId,
        record.deviceName,
        record.updatedAt
      );
  }

  public clearSpotifyUser(roomId: string, slot: UserIdentity): void {
    this.db
      .prepare('DELETE FROM room_spotify_users WHERE room_id = ? AND slot = ?')
      .run(roomId, slot);
  }

  // Added library tracks
  public listAddedTracks(roomId: string): AddedTrackRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM room_added_tracks WHERE room_id = ? ORDER BY added_at ASC')
      .all(roomId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      trackKey: String(row.track_key),
      provider: String(row.provider) as 'jiosaavn' | 'url',
      externalId: row.external_id ? String(row.external_id) : null,
      title: String(row.title),
      artist: String(row.artist),
      durationMs: Number(row.duration_ms),
      albumArtUrl: String(row.album_art_url),
      audioUrl: String(row.audio_url),
      genre: String(row.genre),
      addedBy: String(row.added_by) as UserIdentity,
      addedAt: Number(row.added_at),
    }));
  }

  public getAddedTrackByKey(roomId: string, trackKey: string): AddedTrackRecord | null {
    const row = this.db
      .prepare('SELECT * FROM room_added_tracks WHERE room_id = ? AND track_key = ?')
      .get(roomId, trackKey) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      trackKey: String(row.track_key),
      provider: String(row.provider) as 'jiosaavn' | 'url',
      externalId: row.external_id ? String(row.external_id) : null,
      title: String(row.title),
      artist: String(row.artist),
      durationMs: Number(row.duration_ms),
      albumArtUrl: String(row.album_art_url),
      audioUrl: String(row.audio_url),
      genre: String(row.genre),
      addedBy: String(row.added_by) as UserIdentity,
      addedAt: Number(row.added_at),
    };
  }

  public addLibraryTrack(record: AddedTrackRecord): AddedTrackRecord {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO room_added_tracks (
          id, room_id, track_key, provider, external_id, title, artist,
          duration_ms, album_art_url, audio_url, genre, added_by, added_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.roomId,
        record.trackKey,
        record.provider,
        record.externalId,
        record.title,
        record.artist,
        record.durationMs,
        record.albumArtUrl,
        record.audioUrl,
        record.genre,
        record.addedBy,
        record.addedAt
      );
    return record;
  }

  public removeLibraryTrack(roomId: string, trackKey: string): boolean {
    const res = this.db
      .prepare('DELETE FROM room_added_tracks WHERE room_id = ? AND track_key = ?')
      .run(roomId, trackKey);
    return Number(res.changes) > 0;
  }

  // Self-healing cache
  public getTrackHeal(builtinTrackId: string): TrackHealRecord | null {
    const row = this.db
      .prepare('SELECT * FROM track_heal_cache WHERE builtin_track_id = ?')
      .get(builtinTrackId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      builtinTrackId: String(row.builtin_track_id),
      provider: String(row.provider),
      externalId: String(row.external_id),
      audioUrl: String(row.audio_url),
      albumArtUrl: String(row.album_art_url),
      durationMs: Number(row.duration_ms),
      healedAt: Number(row.healed_at),
    };
  }

  public saveTrackHeal(record: TrackHealRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO track_heal_cache (
          builtin_track_id, provider, external_id, audio_url, album_art_url, duration_ms, healed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.builtinTrackId,
        record.provider,
        record.externalId,
        record.audioUrl,
        record.albumArtUrl,
        record.durationMs,
        record.healedAt
      );
  }

  // Likes
  public listLikes(roomId: string): TrackLikeRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM room_likes WHERE room_id = ? ORDER BY liked_at DESC')
      .all(roomId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      roomId: String(row.room_id),
      slot: String(row.slot) as UserIdentity,
      trackKey: String(row.track_key),
      title: String(row.title),
      artist: String(row.artist),
      durationMs: Number(row.duration_ms),
      albumArtUrl: String(row.album_art_url),
      likedAt: Number(row.liked_at),
    }));
  }

  public upsertLike(record: TrackLikeRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO room_likes (
          room_id, slot, track_key, title, artist, duration_ms, album_art_url, liked_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.roomId,
        record.slot,
        record.trackKey,
        record.title,
        record.artist,
        record.durationMs,
        record.albumArtUrl,
        record.likedAt
      );
  }

  public removeLike(roomId: string, slot: UserIdentity, trackKey: string): boolean {
    const res = this.db
      .prepare('DELETE FROM room_likes WHERE room_id = ? AND slot = ? AND track_key = ?')
      .run(roomId, slot, trackKey);
    return Number(res.changes) > 0;
  }

  // Voice Notes
  private mapVoiceNoteRow(row: Record<string, unknown>): VoiceNoteRecord {
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      trackKey: String(row.track_key),
      title: String(row.title),
      credit: String(row.credit),
      creditMode: String(row.credit_mode) as VoiceNoteRecord['creditMode'],
      uploadedBy: String(row.uploaded_by) as UserIdentity,
      audioMediaId: String(row.audio_media_id),
      audioMimeType: String(row.audio_mime_type),
      audioSizeBytes: Number(row.audio_size_bytes),
      coverMediaId: row.cover_media_id ? String(row.cover_media_id) : null,
      coverMimeType: row.cover_mime_type ? String(row.cover_mime_type) : null,
      coverSizeBytes: Number(row.cover_size_bytes),
      durationMs: Number(row.duration_ms),
      transcoded: Number(row.transcoded) === 1,
      createdAt: Number(row.created_at),
    };
  }

  public listVoiceNotes(roomId: string): VoiceNoteRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM room_voice_notes WHERE room_id = ? ORDER BY created_at DESC')
      .all(roomId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapVoiceNoteRow(r));
  }

  public getVoiceNoteById(roomId: string, id: string): VoiceNoteRecord | null {
    const row = this.db
      .prepare('SELECT * FROM room_voice_notes WHERE room_id = ? AND id = ?')
      .get(roomId, id) as Record<string, unknown> | undefined;
    return row ? this.mapVoiceNoteRow(row) : null;
  }

  public addVoiceNote(record: VoiceNoteRecord): VoiceNoteRecord {
    this.db
      .prepare(
        `INSERT INTO room_voice_notes (
          id, room_id, track_key, title, credit, credit_mode, uploaded_by,
          audio_media_id, audio_mime_type, audio_size_bytes,
          cover_media_id, cover_mime_type, cover_size_bytes,
          duration_ms, transcoded, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.roomId,
        record.trackKey,
        record.title,
        record.credit,
        record.creditMode,
        record.uploadedBy,
        record.audioMediaId,
        record.audioMimeType,
        record.audioSizeBytes,
        record.coverMediaId,
        record.coverMimeType,
        record.coverSizeBytes,
        record.durationMs,
        record.transcoded ? 1 : 0,
        record.createdAt
      );
    return record;
  }

  public deleteVoiceNote(roomId: string, id: string): VoiceNoteRecord | null {
    const existing = this.getVoiceNoteById(roomId, id);
    if (!existing) return null;
    this.db
      .prepare('DELETE FROM room_voice_notes WHERE room_id = ? AND id = ?')
      .run(roomId, id);
    return existing;
  }

  public getRoomMediaUsageBytes(roomId: string): number {
    const row = this.db
      .prepare(
        'SELECT COALESCE(SUM(audio_size_bytes + cover_size_bytes), 0) AS total FROM room_voice_notes WHERE room_id = ?'
      )
      .get(roomId) as { total: number };
    return Number(row?.total || 0);
  }

  public findVoiceNoteByMediaId(
    roomId: string,
    mediaId: string
  ): { mimeType: string; sizeBytes: number } | null {
    const audioRow = this.db
      .prepare(
        'SELECT audio_mime_type AS mime, audio_size_bytes AS size FROM room_voice_notes WHERE room_id = ? AND audio_media_id = ?'
      )
      .get(roomId, mediaId) as { mime: string; size: number } | undefined;
    if (audioRow) return { mimeType: audioRow.mime, sizeBytes: Number(audioRow.size) };

    const coverRow = this.db
      .prepare(
        'SELECT cover_mime_type AS mime, cover_size_bytes AS size FROM room_voice_notes WHERE room_id = ? AND cover_media_id = ?'
      )
      .get(roomId, mediaId) as { mime: string; size: number } | undefined;
    if (coverRow) return { mimeType: coverRow.mime, sizeBytes: Number(coverRow.size) };

    return null;
  }

  public buildRoomExport(roomId: string): RoomExportBundle | null {
    const room = this.getRoomById(roomId);
    if (!room) return null;
    return {
      exportedAt: new Date().toISOString(),
      room: {
        id: room.id,
        createdAt: room.createdAt,
        spotifyEnabled: room.spotifyEnabled,
        listenerNames: room.listenerNames,
        playbackMode: room.playbackMode,
      },
      devices: this.listDevices(roomId).map(({ roomId: _r, ...rest }) => rest),
      sessionState: room.sessionState,
      addedTracks: this.listAddedTracks(roomId),
      likes: this.listLikes(roomId),
      voiceNotes: this.listVoiceNotes(roomId),
      notes: this.listNotes(roomId),
      strokes: this.listStrokes(roomId),
    };
  }
}
