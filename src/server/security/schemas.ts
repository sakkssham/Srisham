/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';

export const SlotSchema = z.enum(['SAKSHAM', 'HER']);

export const CreateRoomBodySchema = z.object({
  slot: SlotSchema.default('SAKSHAM'),
  customCode: z.string().trim().min(16).max(128).optional(),
  inviteKey: z.string().trim().max(256).optional(),
  deviceName: z.string().trim().max(64).optional(),
  spotifyEnabled: z.boolean().optional(),
});

export const JoinRoomBodySchema = z.object({
  code: z.string().trim().min(4).max(128),
  slot: SlotSchema.optional(),
  replaceDevice: z.boolean().optional(),
  deviceName: z.string().trim().max(64).optional(),
});

export const SyncBridgeBodySchema = z.object({
  roomId: z.string().trim().min(8).max(128).regex(/^room_[a-zA-Z0-9_-]+$/),
  roomCode: z.string().trim().min(16).max(128),
  slot: SlotSchema,
  inviteKey: z.string().trim().max(256).optional(),
  firebaseIdToken: z.string().trim().min(20).max(4096).optional(),
  listenerNames: z
    .object({
      SAKSHAM: z.string().trim().min(1).max(32),
      HER: z.string().trim().min(1).max(32),
    })
    .optional(),
  spotifyEnabled: z.boolean().optional(),
  deviceName: z.string().trim().max(64).optional(),
});

export const ChangeRoomCodeBodySchema = z.object({
  newCode: z.string().trim().min(16).max(128).optional(),
  signOutOtherDevices: z.boolean().optional(),
});

export const DeleteRoomBodySchema = z.object({
  confirmation: z.string().trim(),
});

export const CreateInviteBodySchema = z.object({
  targetSlot: SlotSchema.optional(),
});

export const ExchangeInviteBodySchema = z.object({
  token: z.string().trim().min(16).max(256),
  slot: SlotSchema.optional(),
  deviceName: z.string().trim().max(64).optional(),
});

export const UpdateRoomSettingsBodySchema = z.object({
  spotifyEnabled: z.boolean().optional(),
});

export const SpotifyPkceRegisterSchema = z.object({
  state: z.string().trim().min(8).max(128),
  verifier: z.string().trim().min(32).max(256),
});

export const SpotifyCallbackSchema = z.object({
  code: z.string().trim().min(1).max(2048),
  state: z.string().trim().min(8).max(128),
  redirectUri: z.string().trim().url().max(512),
});

export const SpotifyDeviceSelectSchema = z.object({
  deviceId: z.string().trim().min(1).max(128),
  deviceName: z.string().trim().max(128).optional(),
});

export const SourceSwitchSchema = z.object({
  sourceType: z.enum(['test', 'spotify']),
});

export const LibrarySearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(25).default(15),
});

export const AddLibraryTrackSchema = z.object({
  provider: z.enum(['jiosaavn', 'url']),
  externalId: z.string().trim().min(1).max(256).optional(),
  url: z.string().trim().url().max(2048).optional(),
  title: z.string().trim().min(1).max(140).optional(),
  artist: z.string().trim().min(1).max(140).optional(),
  durationMs: z.number().int().min(1000).max(3600000).optional(),
  albumArtUrl: z.string().trim().max(1024).optional(),
  genre: z.string().trim().max(64).optional(),
});

export const LikeToggleSchema = z.object({
  trackKey: z.string().trim().min(3).max(256),
  title: z.string().trim().min(1).max(140).optional(),
  artist: z.string().trim().min(1).max(140).optional(),
  durationMs: z.number().int().min(0).max(3600000).optional(),
  albumArtUrl: z.string().trim().max(1024).optional(),
});

export const VoiceNoteMetadataSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(60, 'Title must be 60 characters or less'),
  creditMode: z.enum(['SAKSHAM', 'HER', 'BOTH', 'CUSTOM']).default('SAKSHAM'),
  customCredit: z.string().trim().max(24, 'Credit must be 24 characters or less').optional(),
  durationMs: z.coerce.number().int().min(500).max(310_000).optional(),
});

const DrawingPointSchema = z.object({
  x: z.number().min(-0.1).max(1.1),
  y: z.number().min(-0.1).max(1.1),
});

const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'Invalid color');

export const WsAuthMsgSchema = z.object({
  type: z.literal('auth'),
  token: z.string().trim().min(10).max(2048).optional(),
});

export const WsPingMsgSchema = z.object({
  type: z.literal('ping'),
  t0: z.number().finite(),
});

export const WsSetChoiceSchema = z.object({
  type: z.literal('set_choice'),
  choice: SlotSchema,
});

export const WsTakeoverHostSchema = z.object({
  type: z.literal('takeover_host'),
});

export const WsMutatePlaybackSchema = z.object({
  type: z.literal('mutate_playback'),
  mutation: z.object({
    type: z.enum(['play', 'pause', 'seek', 'change_track']),
    positionMs: z.number().finite().min(0).max(86_400_000).optional(),
    trackKey: z.string().trim().min(3).max(256).optional(),
    // Server resolves built-in/jiosaavn/spotify tracks strictly by trackKey;
    // cloud-stored voice notes (server constructs room-scoped firestore-voice:// URI)
    // and SSRF-validated https stream URLs can pass bounded metadata after container restarts.
    track: z
      .object({
        id: z.string().trim().min(1).max(200),
        sourceType: z.enum(['test', 'spotify', 'stream', 'voice']).optional(),
        spotifyUri: z.string().trim().max(200).optional(),
        title: z.string().trim().min(1).max(160).optional(),
        artist: z.string().trim().min(1).max(160).optional(),
        durationMs: z.number().int().min(500).max(86_400_000).optional(),
        audioUrl: z.string().trim().max(1024).optional(),
        albumArtUrl: z.string().trim().max(1024).optional(),
        voiceNoteId: z.string().trim().max(120).optional(),
      })
      .optional(),
  }),
});

export const WsTrackResolveSchema = z.object({
  type: z.literal('resolve_track'),
  trackKey: z.string().trim().min(3).max(256),
  forceRefresh: z.boolean().optional(),
});

export const WsTrackFailedSchema = z.object({
  type: z.literal('track_playback_failed'),
  trackId: z.string().trim().min(1).max(200),
  trackKey: z.string().trim().max(256).optional(),
  reason: z.string().trim().max(200).optional(),
});

export const WsUpdateBatterySchema = z.object({
  type: z.literal('update_battery'),
  battery: z.object({
    level: z.number().min(0).max(100).optional(),
    charging: z.boolean().optional(),
    isManual: z.boolean().optional(),
  }),
});

export const WsDrawStrokeSchema = z.object({
  type: z.literal('draw_stroke'),
  stroke: z.object({
    id: z.string().trim().min(1).max(100),
    points: z.array(DrawingPointSchema).min(1).max(2000),
    color: HexColorSchema,
    width: z.number().min(1).max(40),
    timestamp: z.number().finite().optional(),
  }),
});

export const WsDrawActiveStrokeSchema = z.object({
  type: z.literal('draw_active_stroke'),
  stroke: z.object({
    id: z.string().trim().min(1).max(100),
    points: z.array(DrawingPointSchema).min(1).max(2000),
    color: HexColorSchema,
    width: z.number().min(1).max(40),
    isEnd: z.boolean(),
  }),
});

export const WsDrawCursorSchema = z.object({
  type: z.literal('draw_cursor'),
  cursor: z.object({
    x: z.number().min(-2).max(2),
    y: z.number().min(-2).max(2),
    isDrawing: z.boolean(),
    color: HexColorSchema.optional(),
  }),
});

export const WsDrawUndoSchema = z.object({ type: z.literal('draw_undo') });
export const WsDrawClearSchema = z.object({ type: z.literal('draw_clear') });

export const WsSendHeartSchema = z.object({
  type: z.literal('send_heart'),
  count: z.number().int().min(1).max(12).optional(),
});

export const WsHeartbeatStartSchema = z.object({
  type: z.literal('heartbeat_start'),
  bpm: z.number().int().min(40).max(180).optional(),
});

export const WsHeartbeatStopSchema = z.object({ type: z.literal('heartbeat_stop') });

export const WsUpdateListenerNamesSchema = z.object({
  type: z.literal('update_listener_names'),
  names: z.object({
    SAKSHAM: z.string().trim().min(1).max(24).optional(),
    HER: z.string().trim().min(1).max(24).optional(),
  }),
});

export const WsResetListenerNamesSchema = z.object({ type: z.literal('reset_listener_names') });

export const WsNoteCreateSchema = z.object({
  type: z.literal('note_create'),
  id: z.string().trim().min(1).max(100).optional(),
  text: z.string().min(1).max(2500),
  dedicateToCurrentTrack: z.boolean().optional(),
});

export const WsNoteDeleteSchema = z.object({
  type: z.literal('note_delete'),
  id: z.string().trim().min(1).max(100),
});

export const WsNoteClearSchema = z.object({ type: z.literal('note_clear') });

export const WsQueueModeSchema = z.object({
  type: z.literal('set_playback_mode'),
  shuffle: z.boolean().optional(),
  repeat: z.enum(['off', 'all', 'one']).optional(),
});

export const WsClientMessageSchema = z.discriminatedUnion('type', [
  WsAuthMsgSchema,
  WsPingMsgSchema,
  WsSetChoiceSchema,
  WsTakeoverHostSchema,
  WsMutatePlaybackSchema,
  WsTrackResolveSchema,
  WsTrackFailedSchema,
  WsUpdateBatterySchema,
  WsDrawStrokeSchema,
  WsDrawActiveStrokeSchema,
  WsDrawCursorSchema,
  WsDrawUndoSchema,
  WsDrawClearSchema,
  WsSendHeartSchema,
  WsHeartbeatStartSchema,
  WsHeartbeatStopSchema,
  WsUpdateListenerNamesSchema,
  WsResetListenerNamesSchema,
  WsNoteCreateSchema,
  WsNoteDeleteSchema,
  WsNoteClearSchema,
  WsQueueModeSchema,
]);

export type WsClientMessage = z.infer<typeof WsClientMessageSchema>;
