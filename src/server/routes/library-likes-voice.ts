/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import fs from 'fs';
import { Router, Response, NextFunction } from 'express';
import multer from 'multer';
import { UserIdentity } from '../../lib/session-state.js';
import {
  AuthenticatedRequest,
  extractRawSessionToken,
  getClientIp,
} from '../security/middleware.js';
import {
  generateId,
  verifyMediaToken,
  verifySessionToken,
} from '../security/crypto.js';
import { safeLog } from '../security/env.js';
import { searchRateLimiter, uploadRateLimiter } from '../security/rate-limit.js';
import {
  AddLibraryTrackSchema,
  LibrarySearchQuerySchema,
  LikeToggleSchema,
  VoiceNoteMetadataSchema,
} from '../security/schemas.js';
import { validateAndResolveExternalUrl, validateExternalMediaUrl } from '../security/ssrf.js';
import {
  getMediaStore,
  getStorage,
  MAX_VOICE_STORAGE_BYTES_PER_ROOM,
} from '../storage/index.js';
import { jioSaavnProvider } from '../providers/jiosaavn-provider.js';
import { ProviderUnavailableError } from '../providers/music-provider.js';
import {
  getRoomPlaylist,
  resolveTrackByKey,
  voiceNoteToTrackMetadata,
} from '../providers/track-resolver.js';
import {
  detectAudioSignature,
  detectImageSignature,
  MAX_VOICE_AUDIO_BYTES,
  MAX_VOICE_COVER_BYTES,
  MAX_VOICE_DURATION_MS,
  transcodeVoiceNoteAudio,
} from '../media/audio-processor.js';
import type { SyncServer } from '../sync-server.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VOICE_AUDIO_BYTES,
    files: 2,
  },
});

function buildLikesResponse(roomId: string) {
  const storage = getStorage();
  const rows = storage.listLikes(roomId);
  const bySlot: Record<UserIdentity, typeof rows> = { SAKSHAM: [], HER: [] };
  const mapByTrack = new Map<
    string,
    {
      trackKey: string;
      title: string;
      artist: string;
      durationMs: number;
      albumArtUrl: string;
      likedBy: UserIdentity[];
      latestLikedAt: number;
    }
  >();

  for (const row of rows) {
    bySlot[row.slot].push(row);
    const existing = mapByTrack.get(row.trackKey);
    if (existing) {
      if (!existing.likedBy.includes(row.slot)) existing.likedBy.push(row.slot);
      existing.latestLikedAt = Math.max(existing.latestLikedAt, row.likedAt);
    } else {
      mapByTrack.set(row.trackKey, {
        trackKey: row.trackKey,
        title: row.title,
        artist: row.artist,
        durationMs: row.durationMs,
        albumArtUrl: row.albumArtUrl,
        likedBy: [row.slot],
        latestLikedAt: row.likedAt,
      });
    }
  }

  const both = Array.from(mapByTrack.values())
    .filter((entry) => entry.likedBy.includes('SAKSHAM') && entry.likedBy.includes('HER'))
    .sort((a, b) => b.latestLikedAt - a.latestLikedAt);

  return {
    likes: rows,
    bySlot,
    both,
  };
}

export function createLibraryLikesVoiceRouter(
  requireSession: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void,
  getSyncServer: () => SyncServer | null
): Router {
  const router = Router();

  // ========================
  // LIBRARY ROUTES
  // ========================

  router.get('/library/playlist', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const storage = getStorage();
    const addedTracks = storage.listAddedTracks(session.roomId).map((a) => ({
      id: a.trackKey,
      trackKey: a.trackKey,
      provider: a.provider,
      externalId: a.externalId,
      title: a.title,
      artist: a.artist,
      durationMs: a.durationMs,
      albumArtUrl: a.albumArtUrl,
      sourceType: 'stream' as const,
      audioUrl: a.audioUrl,
      genre: a.genre,
      isAdded: true,
      addedBy: a.addedBy,
      addedAt: a.addedAt,
    }));
    const fullPlaylist = getRoomPlaylist(storage, session.roomId);
    res.json({
      addedTracks,
      totalCount: fullPlaylist.length,
    });
  });

  router.get('/library/search', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const limitCheck = searchRateLimiter.consume(`${session.roomId}:${session.deviceId}`);
    if (!limitCheck.allowed) {
      res.status(429).json({ error: `Search rate limit reached. Wait ${limitCheck.retryAfterSec}s.` });
      return;
    }

    const parsed = LibrarySearchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a search query' });
      return;
    }

    try {
      const results = await jioSaavnProvider.search(parsed.data.q, parsed.data.limit);
      res.json({
        provider: jioSaavnProvider.name,
        results,
      });
    } catch (err) {
      if (err instanceof ProviderUnavailableError) {
        res.status(503).json({
          error: err.message,
          code: err.code,
          results: [],
        });
        return;
      }
      res.status(503).json({
        error: 'Music search is temporarily unavailable.',
        results: [],
      });
    }
  });

  router.post('/library/added', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = AddLibraryTrackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid track payload' });
      return;
    }

    const storage = getStorage();
    const data = parsed.data;
    const now = Date.now();

    if (data.provider === 'jiosaavn') {
      if (!data.externalId) {
        res.status(400).json({ error: 'Missing song ID' });
        return;
      }
      try {
        const resolved = await jioSaavnProvider.resolveStream(data.externalId);
        if (!resolved || !resolved.audioUrl) {
          res.status(404).json({ error: 'Could not resolve playable stream for this song' });
          return;
        }
        const trackKey = `jiosaavn:${resolved.externalId}`;
        const saved = storage.addLibraryTrack({
          id: generateId('trk'),
          roomId: session.roomId,
          trackKey,
          provider: 'jiosaavn',
          externalId: resolved.externalId,
          title: resolved.title,
          artist: resolved.artist,
          durationMs: resolved.durationMs,
          albumArtUrl: resolved.albumArtUrl,
          audioUrl: resolved.audioUrl,
          genre: 'Added',
          addedBy: session.slot,
          addedAt: now,
        });
        getSyncServer()?.broadcastToRoom(session.roomId, {
          type: 'library_updated',
          addedTrackKey: saved.trackKey,
        });
        res.status(201).json({ success: true, track: saved });
      } catch (err) {
        res.status(503).json({
          error: err instanceof ProviderUnavailableError ? err.message : 'Could not add song right now',
        });
      }
      return;
    }

    // Direct HTTPS link with SSRF validation
    if (!data.url) {
      res.status(400).json({ error: 'Audio URL is required' });
      return;
    }
    const urlCheck = await validateAndResolveExternalUrl(data.url);
    if (!urlCheck.valid || !urlCheck.normalized) {
      res.status(400).json({ error: urlCheck.error || 'Invalid or restricted audio URL' });
      return;
    }

    const urlHash = crypto.createHash('sha256').update(urlCheck.normalized).digest('hex').slice(0, 16);
    const trackKey = `url:${urlHash}`;
    const artCheck = data.albumArtUrl ? validateExternalMediaUrl(data.albumArtUrl) : { valid: false };
    const saved = storage.addLibraryTrack({
      id: generateId('trk'),
      roomId: session.roomId,
      trackKey,
      provider: 'url',
      externalId: null,
      title: (data.title || 'Direct Audio Link').slice(0, 140),
      artist: (data.artist || 'Direct Stream').slice(0, 140),
      durationMs: data.durationMs || 180_000,
      albumArtUrl: artCheck.valid && artCheck.normalized ? artCheck.normalized : '',
      audioUrl: urlCheck.normalized,
      genre: (data.genre || 'Direct Link').slice(0, 64),
      addedBy: session.slot,
      addedAt: now,
    });

    getSyncServer()?.broadcastToRoom(session.roomId, {
      type: 'library_updated',
      addedTrackKey: saved.trackKey,
    });

    res.status(201).json({ success: true, track: saved });
  });

  router.delete('/library/added/:trackKey', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const trackKey = decodeURIComponent(String(req.params.trackKey || '')).trim();
    if (!trackKey) {
      res.status(400).json({ error: 'Missing track key' });
      return;
    }
    const removed = getStorage().removeLibraryTrack(session.roomId, trackKey);
    if (!removed) {
      res.status(404).json({ error: 'Track not found in room library' });
      return;
    }
    getSyncServer()?.broadcastToRoom(session.roomId, {
      type: 'library_updated',
      removedTrackKey: trackKey,
    });
    res.json({ success: true });
  });

  // ========================
  // LIKES ROUTES (Phase 6)
  // ========================

  router.get('/likes', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    res.json(buildLikesResponse(session.roomId));
  });

  router.post('/likes', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const parsed = LikeToggleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid like request' });
      return;
    }

    const storage = getStorage();
    const { trackKey, title, artist, durationMs, albumArtUrl } = parsed.data;
    const resolved = await resolveTrackByKey(storage, session.roomId, trackKey).catch(() => null);

    storage.upsertLike({
      roomId: session.roomId,
      slot: session.slot,
      trackKey,
      title: resolved?.title || title || 'Saved Song',
      artist: resolved?.artist || artist || 'Unknown Artist',
      durationMs: resolved?.durationMs || durationMs || 180_000,
      albumArtUrl: resolved?.albumArtUrl || albumArtUrl || '',
      likedAt: Date.now(),
    });

    const summary = buildLikesResponse(session.roomId);
    getSyncServer()?.broadcastToRoom(session.roomId, {
      type: 'likes_updated',
      slot: session.slot,
      trackKey,
      liked: true,
    });
    res.status(201).json({ success: true, ...summary });
  });

  router.delete('/likes/:trackKey', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const trackKey = decodeURIComponent(String(req.params.trackKey || '')).trim();
    if (!trackKey) {
      res.status(400).json({ error: 'Missing track key' });
      return;
    }

    getStorage().removeLike(session.roomId, session.slot, trackKey);
    const summary = buildLikesResponse(session.roomId);
    getSyncServer()?.broadcastToRoom(session.roomId, {
      type: 'likes_updated',
      slot: session.slot,
      trackKey,
      liked: false,
    });
    res.json({ success: true, ...summary });
  });

  // ========================
  // VOICE NOTES ROUTES (Phase 7)
  // ========================

  router.get('/voice', requireSession, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const storage = getStorage();
    const records = storage.listVoiceNotes(session.roomId);
    const voiceNotes = records.map((vn) => {
      const track = voiceNoteToTrackMetadata(session.roomId, vn);
      return {
        id: vn.id,
        trackKey: vn.trackKey,
        title: vn.title,
        credit: vn.credit,
        creditMode: vn.creditMode,
        uploadedBy: vn.uploadedBy,
        durationMs: vn.durationMs,
        audioSizeBytes: vn.audioSizeBytes,
        coverSizeBytes: vn.coverSizeBytes,
        transcoded: vn.transcoded,
        createdAt: vn.createdAt,
        audioUrl: track.audioUrl,
        albumArtUrl: track.albumArtUrl,
        track,
      };
    });

    res.json({
      voiceNotes,
      storageUsedBytes: storage.getRoomMediaUsageBytes(session.roomId),
      storageLimitBytes: MAX_VOICE_STORAGE_BYTES_PER_ROOM,
    });
  });

  router.post(
    '/voice',
    requireSession,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const session = req.session!;
      const limitCheck = uploadRateLimiter.consume(`${session.roomId}:${getClientIp(req)}`);
      if (!limitCheck.allowed) {
        res.status(429).json({ error: `Upload limit reached. Try again in ${limitCheck.retryAfterSec}s.` });
        return;
      }
      upload.fields([
        { name: 'audio', maxCount: 1 },
        { name: 'cover', maxCount: 1 },
      ])(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: 'Upload too large or malformed (max 15 MB audio).' });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res: Response) => {
      const session = req.session!;
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const audioFile = files?.audio?.[0];
      const coverFile = files?.cover?.[0];

      if (!audioFile || !audioFile.buffer || audioFile.buffer.length === 0) {
        res.status(400).json({ error: 'Audio recording or file is required' });
        return;
      }
      if (audioFile.buffer.length > MAX_VOICE_AUDIO_BYTES) {
        res.status(413).json({ error: 'Audio exceeds the 15 MB limit' });
        return;
      }

      const detectedAudio = detectAudioSignature(audioFile.buffer);
      if (!detectedAudio) {
        res.status(400).json({ error: 'Unsupported audio file format' });
        return;
      }

      const metaParsed = VoiceNoteMetadataSchema.safeParse(req.body || {});
      if (!metaParsed.success) {
        res.status(400).json({ error: metaParsed.error.issues[0]?.message || 'Invalid voice note metadata' });
        return;
      }

      let coverBuf: Buffer | null = null;
      let coverMeta: { ext: string; mimeType: string } | null = null;
      if (coverFile && coverFile.buffer.length > 0) {
        if (coverFile.buffer.length > MAX_VOICE_COVER_BYTES) {
          res.status(413).json({ error: 'Cover image exceeds 3 MB limit' });
          return;
        }
        coverMeta = detectImageSignature(coverFile.buffer);
        if (!coverMeta) {
          res.status(400).json({ error: 'Unsupported cover image format (use JPEG, PNG, or WebP)' });
          return;
        }
        coverBuf = coverFile.buffer;
      }

      const storage = getStorage();
      const media = getMediaStore();
      const room = storage.getRoomById(session.roomId);
      if (!room) {
        res.status(404).json({ error: 'Room not found' });
        return;
      }

      const existingUsage = storage.getRoomMediaUsageBytes(session.roomId);
      const transcode = await transcodeVoiceNoteAudio(audioFile.buffer, detectedAudio);
      const addedBytes = transcode.buffer.length + (coverBuf?.length || 0);
      if (existingUsage + addedBytes > MAX_VOICE_STORAGE_BYTES_PER_ROOM) {
        res.status(413).json({
          error: 'Room voice-note storage limit (200 MB) reached. Delete an older note to free space.',
        });
        return;
      }

      const voiceId = generateId('vn');
      const audioMediaId = `${voiceId}_audio.${transcode.ext}`;
      const coverMediaId = coverBuf && coverMeta ? `${voiceId}_cover.${coverMeta.ext}` : null;

      try {
        await media.put(audioMediaId, transcode.buffer);
        if (coverMediaId && coverBuf) {
          await media.put(coverMediaId, coverBuf);
        }

        const names = room.listenerNames;
        let credit = names[session.slot] || (session.slot === 'HER' ? 'Her' : 'Him');
        if (metaParsed.data.creditMode === 'SAKSHAM') credit = names.SAKSHAM || 'Him';
        else if (metaParsed.data.creditMode === 'HER') credit = names.HER || 'Her';
        else if (metaParsed.data.creditMode === 'BOTH') credit = `${names.SAKSHAM || 'Him'} & ${names.HER || 'Her'}`;
        else if (metaParsed.data.creditMode === 'CUSTOM' && metaParsed.data.customCredit) {
          credit = metaParsed.data.customCredit;
        }

        const durationMs = Math.min(
          MAX_VOICE_DURATION_MS,
          Math.max(1000, metaParsed.data.durationMs || 15_000)
        );

        const record = storage.addVoiceNote({
          id: voiceId,
          roomId: session.roomId,
          trackKey: `voice:${voiceId}`,
          title: metaParsed.data.title,
          credit,
          creditMode: metaParsed.data.creditMode,
          uploadedBy: session.slot,
          audioMediaId,
          audioMimeType: transcode.mimeType,
          audioSizeBytes: transcode.buffer.length,
          coverMediaId,
          coverMimeType: coverMeta?.mimeType || null,
          coverSizeBytes: coverBuf?.length || 0,
          durationMs,
          transcoded: transcode.transcoded,
          createdAt: Date.now(),
        });

        const track = voiceNoteToTrackMetadata(session.roomId, record);

        getSyncServer()?.broadcastToRoom(session.roomId, {
          type: 'voice_notes_updated',
          action: 'added',
          voiceNote: {
            id: record.id,
            trackKey: record.trackKey,
            title: record.title,
            credit: record.credit,
            uploadedBy: record.uploadedBy,
            durationMs: record.durationMs,
            createdAt: record.createdAt,
            audioUrl: track.audioUrl,
            albumArtUrl: track.albumArtUrl,
            track,
          },
        });

        res.status(201).json({
          success: true,
          voiceNote: {
            ...record,
            audioUrl: track.audioUrl,
            albumArtUrl: track.albumArtUrl,
            track,
          },
          warning: transcode.warning,
        });
      } catch (err) {
        await media.deleteMany([audioMediaId, ...(coverMediaId ? [coverMediaId] : [])]);
        safeLog('error', 'Failed saving voice note', {
          error: err instanceof Error ? err.message : 'save error',
        });
        res.status(500).json({ error: 'Could not save voice note' });
      }
    }
  );

  router.delete('/voice/:id', requireSession, async (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const voiceId = String(req.params.id || '').trim();
    if (!voiceId) {
      res.status(400).json({ error: 'Missing voice note id' });
      return;
    }

    const storage = getStorage();
    const deleted = storage.deleteVoiceNote(session.roomId, voiceId);
    if (!deleted) {
      res.status(404).json({ error: 'Voice note not found' });
      return;
    }

    const mediaIds = [deleted.audioMediaId, ...(deleted.coverMediaId ? [deleted.coverMediaId] : [])];
    await getMediaStore().deleteMany(mediaIds);

    getSyncServer()?.broadcastToRoom(session.roomId, {
      type: 'voice_notes_updated',
      action: 'deleted',
      voiceNoteId: voiceId,
    });

    res.json({
      success: true,
      storageUsedBytes: storage.getRoomMediaUsageBytes(session.roomId),
    });
  });

  // ========================
  // PRIVATE MEDIA STREAMING WITH RANGE SUPPORT
  // ========================

  router.get('/media/:id', async (req: AuthenticatedRequest, res: Response) => {
    const mediaId = String(req.params.id || '').trim();
    if (!mediaId) {
      res.status(400).json({ error: 'Missing media id' });
      return;
    }

    let authorizedRoomId: string | null = null;
    const signedToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';

    if (signedToken) {
      const mediaClaims = verifyMediaToken(signedToken, mediaId);
      if (mediaClaims) {
        authorizedRoomId = mediaClaims.roomId;
      }
    }

    if (!authorizedRoomId) {
      const rawSession = extractRawSessionToken(req);
      const sessionClaims = rawSession ? verifySessionToken(rawSession) : null;
      if (sessionClaims && getStorage().getDevice(sessionClaims.roomId, sessionClaims.deviceId)) {
        authorizedRoomId = sessionClaims.roomId;
      }
    }

    if (!authorizedRoomId) {
      res.status(401).json({ error: 'Media token expired or unauthorized' });
      return;
    }

    const storage = getStorage();
    const meta = storage.findVoiceNoteByMediaId(authorizedRoomId, mediaId);
    if (!meta) {
      res.status(404).json({ error: 'Media not found' });
      return;
    }

    const mediaStore = getMediaStore();
    const filePath = mediaStore.getPath(mediaId);
    const fileSize = await mediaStore.statSize(mediaId);
    if (!filePath || fileSize === null) {
      res.status(404).json({ error: 'Media file missing' });
      return;
    }

    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(fileSize - 1, parseInt(match[2], 10)) : fileSize - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  });

  return router;
}
