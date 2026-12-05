/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFile } from 'child_process';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { loadServerConfig, safeLog } from '../security/env.js';

const execFileAsync = promisify(execFile);

export const MAX_VOICE_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VOICE_COVER_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_VOICE_DURATION_MS = 5 * 60 * 1000; // 5 minutes

export interface DetectedAudioFormat {
  ext: string;
  mimeType: string;
  iosNativeSafe: boolean;
}

/**
 * Validates audio buffer by inspecting real magic-byte signatures (never trusting MIME header alone).
 */
export function detectAudioSignature(buf: Buffer): DetectedAudioFormat | null {
  if (!buf || buf.length < 12) return null;

  // MP4 / M4A: bytes 4..7 == 'ftyp'
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { ext: 'm4a', mimeType: 'audio/mp4', iosNativeSafe: true };
  }

  // WebM / Matroska (Opus/Vorbis): 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: 'webm', mimeType: 'audio/webm', iosNativeSafe: false };
  }

  // Ogg (Opus/Vorbis): 'OggS'
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return { ext: 'ogg', mimeType: 'audio/ogg', iosNativeSafe: false };
  }

  // WAV: 'RIFF' ... 'WAVE'
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') {
    return { ext: 'wav', mimeType: 'audio/wav', iosNativeSafe: true };
  }

  // FLAC: 'fLaC'
  if (buf.subarray(0, 4).toString('ascii') === 'fLaC') {
    return { ext: 'flac', mimeType: 'audio/flac', iosNativeSafe: false };
  }

  // MP3: 'ID3' tag or MPEG frame sync (0xFF 0xE0..0xFF)
  if (
    buf.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return { ext: 'mp3', mimeType: 'audio/mpeg', iosNativeSafe: true };
  }

  return null;
}

export function detectImageSignature(buf: Buffer): { ext: string; mimeType: string } | null {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

export interface TranscodeResult {
  buffer: Buffer;
  ext: string;
  mimeType: string;
  transcoded: boolean;
  durationMs?: number;
  warning?: string;
}

/**
 * Transcodes validated audio to iOS/Android-universal AAC .m4a with faststart moov atom and metadata stripped.
 * Uses execFile (zero shell injection) and falls back gracefully if ffmpeg is unavailable.
 */
export async function transcodeVoiceNoteAudio(
  inputBuffer: Buffer,
  detected: DetectedAudioFormat
): Promise<TranscodeResult> {
  const cfg = loadServerConfig();
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'synctwo-voice-'));
  const inPath = path.join(tmpDir, `in.${detected.ext}`);
  const outPath = path.join(tmpDir, 'out.m4a');

  try {
    await fsp.writeFile(inPath, inputBuffer, { mode: 0o600 });

    await execFileAsync(
      cfg.ffmpegPath,
      [
        '-y',
        '-i',
        inPath,
        '-t',
        '305', // cap at 5 min + 5s safety margin
        '-vn', // strip any video/embedded cover streams
        '-map_metadata',
        '-1', // strip EXIF/device metadata
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ac',
        '1',
        '-ar',
        '44100',
        '-movflags',
        '+faststart',
        outPath,
      ],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );

    const outBuffer = await fsp.readFile(outPath);
    if (outBuffer.length > 0) {
      return {
        buffer: outBuffer,
        ext: 'm4a',
        mimeType: 'audio/mp4',
        transcoded: true,
      };
    }
    throw new Error('Transcoded file was empty');
  } catch (err) {
    safeLog('warn', 'Voice note ffmpeg transcode fell back to original audio', {
      reason: err instanceof Error ? err.message : 'ffmpeg unavailable',
      originalExt: detected.ext,
    });
    return {
      buffer: inputBuffer,
      ext: detected.ext,
      mimeType: detected.mimeType,
      transcoded: false,
      warning: detected.iosNativeSafe
        ? undefined
        : 'Stored in original format because ffmpeg transcoding was unavailable; iPhone playback may vary.',
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
