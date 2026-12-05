/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { loadServerConfig, safeLog } from '../security/env.js';
import { validateExternalMediaUrl } from '../security/ssrf.js';
import {
  MusicProvider,
  ProviderResolvedStream,
  ProviderTrack,
  ProviderUnavailableError,
} from './music-provider.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const SEARCH_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STREAM_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_SEARCH_CACHE = 400;
const MAX_STREAM_CACHE = 800;
const REQUEST_TIMEOUT_MS = 5000;
const CIRCUIT_FAILURE_THRESHOLD = 4;
const CIRCUIT_COOLDOWN_MS = 60_000;

const JIOSAAVN_BASES = [
  'https://saavn.dev/api',
  'https://jiosaavn-api-privatecvc2.vercel.app',
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function pickBestImage(images: unknown): string {
  if (typeof images === 'string') return validateExternalMediaUrl(images).normalized || '';
  if (!Array.isArray(images) || images.length === 0) return '';
  // Prefer 500x500 or largest available
  for (let i = images.length - 1; i >= 0; i--) {
    const item = images[i] as Record<string, unknown>;
    const url = typeof item?.url === 'string' ? item.url : typeof item?.link === 'string' ? item.link : '';
    const checked = validateExternalMediaUrl(url);
    if (checked.valid && checked.normalized) return checked.normalized;
  }
  return '';
}

function pickBestAudioUrl(downloadUrls: unknown): string {
  if (typeof downloadUrls === 'string') return validateExternalMediaUrl(downloadUrls).normalized || '';
  if (!Array.isArray(downloadUrls) || downloadUrls.length === 0) return '';
  // Prefer 160kbps or 320kbps AAC/MP4
  const preferred = ['160kbps', '320kbps', '96kbps', '48kbps'];
  for (const quality of preferred) {
    const match = downloadUrls.find(
      (u) => typeof u === 'object' && u !== null && (u as Record<string, unknown>).quality === quality
    ) as Record<string, unknown> | undefined;
    const raw = typeof match?.url === 'string' ? match.url : typeof match?.link === 'string' ? match.link : '';
    const checked = validateExternalMediaUrl(raw);
    if (checked.valid && checked.normalized) return checked.normalized;
  }
  for (let i = downloadUrls.length - 1; i >= 0; i--) {
    const item = downloadUrls[i] as Record<string, unknown>;
    const raw = typeof item?.url === 'string' ? item.url : typeof item?.link === 'string' ? item.link : '';
    const checked = validateExternalMediaUrl(raw);
    if (checked.valid && checked.normalized) return checked.normalized;
  }
  return '';
}

function extractArtists(raw: Record<string, unknown>): string {
  if (typeof raw.primaryArtists === 'string' && raw.primaryArtists.trim()) {
    return decodeHtmlEntities(raw.primaryArtists);
  }
  const artistsObj = raw.artists as Record<string, unknown> | undefined;
  const primary = artistsObj?.primary;
  if (Array.isArray(primary) && primary.length > 0) {
    const names = primary
      .map((a) => (typeof (a as Record<string, unknown>)?.name === 'string' ? (a as Record<string, unknown>).name as string : ''))
      .filter(Boolean);
    if (names.length > 0) return decodeHtmlEntities(names.join(', '));
  }
  if (typeof raw.singers === 'string' && raw.singers.trim()) {
    return decodeHtmlEntities(raw.singers);
  }
  return 'Unknown Artist';
}

function normalizeSongItem(raw: Record<string, unknown>): ProviderTrack | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const rawTitle = typeof raw.name === 'string' ? raw.name : typeof raw.title === 'string' ? raw.title : '';
  if (!id || !rawTitle) return null;

  const durationSec = Number(raw.duration) || 180;
  const audioUrl = pickBestAudioUrl(raw.downloadUrl);
  const albumArtUrl = pickBestImage(raw.image);
  const albumObj = raw.album as Record<string, unknown> | undefined;
  const album = typeof albumObj?.name === 'string' ? decodeHtmlEntities(albumObj.name) : undefined;

  return {
    provider: 'jiosaavn',
    externalId: id,
    trackKey: `jiosaavn:${id}`,
    title: decodeHtmlEntities(rawTitle),
    artist: extractArtists(raw),
    durationMs: Math.max(1000, Math.round(durationSec * 1000)),
    albumArtUrl,
    album,
    year: typeof raw.year === 'string' || typeof raw.year === 'number' ? String(raw.year) : undefined,
    audioUrl: audioUrl || undefined,
  };
}

export class JioSaavnProvider implements MusicProvider {
  public readonly name = 'jiosaavn';
  private searchCache = new Map<string, CacheEntry<ProviderTrack[]>>();
  private streamCache = new Map<string, CacheEntry<ProviderResolvedStream>>();
  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;

  public isEnabled(): boolean {
    return loadServerConfig().enableUnofficialJioSaavn;
  }

  private setBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number, max: number): void {
    if (map.size >= max) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  private assertAvailable(): void {
    if (!this.isEnabled()) {
      throw new ProviderUnavailableError('Music search is disabled on this server.', 'DISABLED');
    }
    if (Date.now() < this.circuitOpenUntil) {
      throw new ProviderUnavailableError(
        'Search is temporarily unavailable. Try again in a minute or paste a direct link.',
        'CIRCUIT_OPEN'
      );
    }
  }

  private async fetchJsonWithRetry(pathSuffix: string): Promise<any> {
    this.assertAvailable();
    let lastError: unknown = null;

    for (const base of JIOSAAVN_BASES) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
          const res = await fetch(`${base}${pathSuffix}`, {
            method: 'GET',
            headers: { Accept: 'application/json', 'User-Agent': 'SyncTwo/1.0' },
            signal: controller.signal,
          });
          clearTimeout(timer);
          if (!res.ok) {
            lastError = new Error(`HTTP ${res.status}`);
            continue;
          }
          const json = await res.json();
          this.consecutiveFailures = 0;
          return json;
        } catch (err) {
          clearTimeout(timer);
          lastError = err;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 200));
          }
        }
      }
    }

    this.consecutiveFailures++;
    if (this.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
      this.circuitOpenUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
      safeLog('warn', 'JioSaavn circuit breaker opened after repeated upstream failures');
    }
    throw new ProviderUnavailableError(
      'Music search is temporarily unreachable. Try again shortly or paste a direct audio link.',
      'UPSTREAM_ERROR'
    );
  }

  public async search(query: string, limit = 15): Promise<ProviderTrack[]> {
    const clean = query.trim().toLowerCase();
    if (!clean) return [];
    const safeLimit = Math.max(1, Math.min(25, limit));
    const cacheKey = `${clean}:${safeLimit}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const encoded = encodeURIComponent(query.trim());
    const data = await this.fetchJsonWithRetry(`/search/songs?query=${encoded}&limit=${safeLimit}`);
    const resultsRaw: unknown[] =
      data?.data?.results || data?.results || (Array.isArray(data?.data) ? data.data : []);

    const tracks: ProviderTrack[] = [];
    for (const item of resultsRaw) {
      if (!item || typeof item !== 'object') continue;
      const norm = normalizeSongItem(item as Record<string, unknown>);
      if (norm) {
        tracks.push(norm);
        if (norm.audioUrl) {
          this.setBoundedCache(
            this.streamCache,
            norm.externalId,
            {
              externalId: norm.externalId,
              audioUrl: norm.audioUrl,
              albumArtUrl: norm.albumArtUrl,
              title: norm.title,
              artist: norm.artist,
              durationMs: norm.durationMs,
              expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
            },
            STREAM_CACHE_TTL_MS,
            MAX_STREAM_CACHE
          );
        }
      }
    }

    this.setBoundedCache(this.searchCache, cacheKey, tracks, SEARCH_CACHE_TTL_MS, MAX_SEARCH_CACHE);
    return tracks;
  }

  public async resolveStream(externalId: string, forceRefresh = false): Promise<ProviderResolvedStream | null> {
    const cleanId = externalId.trim();
    if (!cleanId) return null;

    if (!forceRefresh) {
      const cached = this.streamCache.get(cleanId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
      }
    }

    const encoded = encodeURIComponent(cleanId);
    const data = await this.fetchJsonWithRetry(`/songs/${encoded}`);
    const list: unknown[] = Array.isArray(data?.data)
      ? data.data
      : data?.data
      ? [data.data]
      : [];
    const first = list[0];
    if (!first || typeof first !== 'object') return null;

    const norm = normalizeSongItem(first as Record<string, unknown>);
    if (!norm || !norm.audioUrl) return null;

    const resolved: ProviderResolvedStream = {
      externalId: norm.externalId,
      audioUrl: norm.audioUrl,
      albumArtUrl: norm.albumArtUrl,
      title: norm.title,
      artist: norm.artist,
      durationMs: norm.durationMs,
      expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
    };
    this.setBoundedCache(this.streamCache, cleanId, resolved, STREAM_CACHE_TTL_MS, MAX_STREAM_CACHE);
    return resolved;
  }

  public resetForTests(): void {
    this.searchCache.clear();
    this.streamCache.clear();
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
  }
}

export const jioSaavnProvider = new JioSaavnProvider();
