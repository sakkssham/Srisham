/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SessionState, TrackMetadata, UserIdentity } from '../../lib/session-state.js';
import type { DrawingStroke } from '../../lib/drawing-types.js';
import type { SharedNote } from '../../lib/shared-notes.js';

export const MAX_CANVAS_STROKES_PER_ROOM = 5000;
export const MAX_VOICE_STORAGE_BYTES_PER_ROOM = 200 * 1024 * 1024; // 200 MB

export interface RoomRecord {
  id: string;
  codeHash: string;
  codeEncrypted: string; // AES-256-GCM encrypted so members can tap-to-reveal in Settings
  createdAt: number;
  spotifyEnabled: boolean;
  listenerNames: { SAKSHAM: string; HER: string };
  lastActive: { SAKSHAM: number | null; HER: number | null };
  sessionState: SessionState;
  playbackMode: {
    shuffle: boolean;
    repeat: 'off' | 'all' | 'one';
  };
}

export interface RoomDeviceRecord {
  id: string;
  roomId: string;
  slot: UserIdentity;
  deviceName: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface RoomInviteRecord {
  tokenHash: string;
  roomId: string;
  targetSlot: UserIdentity | null;
  createdBySlot: UserIdentity;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
}

export interface RoomSpotifyUserRecord {
  roomId: string;
  slot: UserIdentity;
  accessTokenEncrypted: string | null;
  refreshTokenEncrypted: string | null;
  tokenExpiry: number;
  displayName: string | null;
  isPremium: boolean;
  deviceId: string | null;
  deviceName: string | null;
  updatedAt: number;
}

export interface AddedTrackRecord {
  id: string;
  roomId: string;
  trackKey: string;
  provider: 'jiosaavn' | 'url';
  externalId: string | null;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl: string;
  audioUrl: string;
  genre: string;
  addedBy: UserIdentity;
  addedAt: number;
}

export interface TrackHealRecord {
  builtinTrackId: string;
  provider: string;
  externalId: string;
  audioUrl: string;
  albumArtUrl: string;
  durationMs: number;
  healedAt: number;
}

export interface TrackLikeRecord {
  roomId: string;
  slot: UserIdentity;
  trackKey: string;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl: string;
  likedAt: number;
}

export interface VoiceNoteRecord {
  id: string;
  roomId: string;
  trackKey: string;
  title: string;
  credit: string;
  creditMode: 'SAKSHAM' | 'HER' | 'BOTH' | 'CUSTOM';
  uploadedBy: UserIdentity;
  audioMediaId: string;
  audioMimeType: string;
  audioSizeBytes: number;
  coverMediaId: string | null;
  coverMimeType: string | null;
  coverSizeBytes: number;
  durationMs: number;
  transcoded: boolean;
  createdAt: number;
}

export interface RoomExportBundle {
  exportedAt: string;
  room: {
    id: string;
    createdAt: number;
    spotifyEnabled: boolean;
    listenerNames: { SAKSHAM: string; HER: string };
    playbackMode: { shuffle: boolean; repeat: 'off' | 'all' | 'one' };
  };
  devices: Omit<RoomDeviceRecord, 'roomId'>[];
  sessionState: SessionState;
  addedTracks: AddedTrackRecord[];
  likes: TrackLikeRecord[];
  voiceNotes: VoiceNoteRecord[];
  notes: SharedNote[];
  strokes: DrawingStroke[];
}

export interface Storage {
  ping(): boolean;
  close(): void;

  // Rooms
  createRoom(room: Omit<RoomRecord, 'id'> & { id?: string }): RoomRecord;
  getRoomById(roomId: string): RoomRecord | null;
  getRoomByCodeHash(codeHash: string): RoomRecord | null;
  updateRoomCode(roomId: string, newCodeHash: string, newCodeEncrypted: string): void;
  updateRoomSettings(roomId: string, patch: { spotifyEnabled?: boolean }): void;
  updateListenerNames(roomId: string, names: { SAKSHAM: string; HER: string }): void;
  updateLastActive(roomId: string, slot: UserIdentity, ts: number): void;
  saveSessionState(roomId: string, state: SessionState): void;
  updatePlaybackMode(roomId: string, mode: { shuffle: boolean; repeat: 'off' | 'all' | 'one' }): void;
  deleteRoomCascade(roomId: string): string[]; // returns mediaIds to delete from MediaStore

  // Devices
  upsertDevice(device: RoomDeviceRecord): RoomDeviceRecord;
  getDevice(roomId: string, deviceId: string): RoomDeviceRecord | null;
  listDevices(roomId: string): RoomDeviceRecord[];
  touchDevice(roomId: string, deviceId: string, ts: number): void;
  removeDevice(roomId: string, deviceId: string): boolean;
  removeOtherDevices(roomId: string, keepDeviceId: string): number;
  removeDevicesInSlot(roomId: string, slot: UserIdentity): number;

  // Invites
  createInvite(invite: RoomInviteRecord): void;
  consumeInvite(tokenHash: string, now: number): RoomInviteRecord | null;
  pruneExpiredInvites(now: number): void;

  // Notes
  listNotes(roomId: string): SharedNote[];
  addNote(roomId: string, note: SharedNote, maxNotes: number): void;
  deleteNote(roomId: string, noteId: string, authorSlot?: UserIdentity): boolean;
  clearNotes(roomId: string): void;

  // Canvas strokes (capped at MAX_CANVAS_STROKES_PER_ROOM)
  listStrokes(roomId: string): DrawingStroke[];
  addStroke(roomId: string, stroke: DrawingStroke): void;
  undoLastStrokeByAuthor(roomId: string, author: UserIdentity): DrawingStroke[];
  clearStrokes(roomId: string): void;

  // Spotify per room + slot
  getSpotifyUser(roomId: string, slot: UserIdentity): RoomSpotifyUserRecord | null;
  upsertSpotifyUser(record: RoomSpotifyUserRecord): void;
  clearSpotifyUser(roomId: string, slot: UserIdentity): void;

  // Added library tracks
  listAddedTracks(roomId: string): AddedTrackRecord[];
  getAddedTrackByKey(roomId: string, trackKey: string): AddedTrackRecord | null;
  addLibraryTrack(record: AddedTrackRecord): AddedTrackRecord;
  removeLibraryTrack(roomId: string, trackKey: string): boolean;

  // Self-healing cache for built-in tracks
  getTrackHeal(builtinTrackId: string): TrackHealRecord | null;
  saveTrackHeal(record: TrackHealRecord): void;

  // Likes
  listLikes(roomId: string): TrackLikeRecord[];
  upsertLike(record: TrackLikeRecord): void;
  removeLike(roomId: string, slot: UserIdentity, trackKey: string): boolean;

  // Voice Notes
  listVoiceNotes(roomId: string): VoiceNoteRecord[];
  getVoiceNoteById(roomId: string, id: string): VoiceNoteRecord | null;
  addVoiceNote(record: VoiceNoteRecord): VoiceNoteRecord;
  deleteVoiceNote(roomId: string, id: string): VoiceNoteRecord | null;
  getRoomMediaUsageBytes(roomId: string): number;
  findVoiceNoteByMediaId(roomId: string, mediaId: string): { mimeType: string; sizeBytes: number } | null;

  // Export
  buildRoomExport(roomId: string): RoomExportBundle | null;
}

export interface MediaStore {
  put(mediaId: string, data: Buffer): Promise<number>;
  getPath(mediaId: string): string | null;
  exists(mediaId: string): Promise<boolean>;
  statSize(mediaId: string): Promise<number | null>;
  readBuffer(mediaId: string): Promise<Buffer | null>;
  delete(mediaId: string): Promise<void>;
  deleteMany(mediaIds: string[]): Promise<void>;
}

export type ResolvedTrack = TrackMetadata & {
  trackKey: string;
  isAdded?: boolean;
  isVoiceNote?: boolean;
  voiceNoteId?: string;
  credit?: string;
};
