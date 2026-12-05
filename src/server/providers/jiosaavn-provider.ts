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

interface CachedSongMeta {
  externalId: string;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl: string;
  encryptedMediaUrl?: string;
  has320kbps: boolean;
  fallbackAudioUrl?: string;
}

const SEARCH_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const META_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const STREAM_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_SEARCH_CACHE = 400;
const MAX_META_CACHE = 1200;
const MAX_STREAM_CACHE = 800;
const REQUEST_TIMEOUT_MS = 6500;
const HEAD_TIMEOUT_MS = 3000;
const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_COOLDOWN_MS = 45_000;

const JIOSAAVN_DIRECT_API = 'https://www.jiosaavn.com/api.php';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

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

function upgradeArtworkUrl(rawUrl: string): string {
  const checked = validateExternalMediaUrl(rawUrl);
  if (!checked.valid || !checked.normalized) return '';
  return checked.normalized.replace(/-(\d+)x(\d+)\.(jpg|jpeg|png|webp)$/i, '-500x500.$3');
}

function pickBestImage(images: unknown): string {
  if (typeof images === 'string') return upgradeArtworkUrl(images);
  if (!Array.isArray(images) || images.length === 0) return '';
  for (let i = images.length - 1; i >= 0; i--) {
    const item = images[i] as Record<string, unknown>;
    const url =
      typeof item?.url === 'string'
        ? item.url
        : typeof item?.link === 'string'
        ? item.link
        : '';
    const upgraded = upgradeArtworkUrl(url);
    if (upgraded) return upgraded;
  }
  return '';
}

function pickBestAudioUrl(downloadUrls: unknown): string {
  if (typeof downloadUrls === 'string') {
    return validateExternalMediaUrl(downloadUrls).normalized || '';
  }
  if (!Array.isArray(downloadUrls) || downloadUrls.length === 0) return '';
  const preferred = ['160kbps', '320kbps', '96kbps', '48kbps'];
  for (const quality of preferred) {
    const match = downloadUrls.find(
      (u) => typeof u === 'object' && u !== null && (u as Record<string, unknown>).quality === quality
    ) as Record<string, unknown> | undefined;
    const raw =
      typeof match?.url === 'string'
        ? match.url
        : typeof match?.link === 'string'
        ? match.link
        : '';
    const checked = validateExternalMediaUrl(raw);
    if (checked.valid && checked.normalized) return checked.normalized;
  }
  for (let i = downloadUrls.length - 1; i >= 0; i--) {
    const item = downloadUrls[i] as Record<string, unknown>;
    const raw =
      typeof item?.url === 'string'
        ? item.url
        : typeof item?.link === 'string'
        ? item.link
        : '';
    const checked = validateExternalMediaUrl(raw);
    if (checked.valid && checked.normalized) return checked.normalized;
  }
  return '';
}

function extractArtistsFromDirect(raw: Record<string, unknown>): string {
  const more = (raw.more_info && typeof raw.more_info === 'object'
    ? raw.more_info
    : {}) as Record<string, unknown>;

  const artistMap = more.artistMap as Record<string, unknown> | undefined;
  const primary = artistMap?.primary_artists;
  if (Array.isArray(primary) && primary.length > 0) {
    const names = primary
      .map((a) =>
        typeof (a as Record<string, unknown>)?.name === 'string'
          ? ((a as Record<string, unknown>).name as string).trim()
          : ''
      )
      .filter(Boolean);
    if (names.length > 0) return decodeHtmlEntities(Array.from(new Set(names)).join(', '));
  }

  const allArtists = artistMap?.artists;
  if (Array.isArray(allArtists) && allArtists.length > 0) {
    const names = allArtists
      .slice(0, 3)
      .map((a) =>
        typeof (a as Record<string, unknown>)?.name === 'string'
          ? ((a as Record<string, unknown>).name as string).trim()
          : ''
      )
      .filter(Boolean);
    if (names.length > 0) return decodeHtmlEntities(Array.from(new Set(names)).join(', '));
  }

  if (typeof more.music === 'string' && more.music.trim()) {
    return decodeHtmlEntities(more.music);
  }
  if (typeof raw.primaryArtists === 'string' && raw.primaryArtists.trim()) {
    return decodeHtmlEntities(raw.primaryArtists);
  }
  const artistsObj = raw.artists as Record<string, unknown> | undefined;
  if (Array.isArray(artistsObj?.primary) && artistsObj.primary.length > 0) {
    const names = artistsObj.primary
      .map((a) =>
        typeof (a as Record<string, unknown>)?.name === 'string'
          ? ((a as Record<string, unknown>).name as string).trim()
          : ''
      )
      .filter(Boolean);
    if (names.length > 0) return decodeHtmlEntities(names.join(', '));
  }
  if (typeof raw.singers === 'string' && raw.singers.trim()) {
    return decodeHtmlEntities(raw.singers);
  }
  if (typeof raw.subtitle === 'string' && raw.subtitle.trim()) {
    const beforeDash = raw.subtitle.split(' - ')[0]?.trim();
    if (beforeDash) return decodeHtmlEntities(beforeDash);
  }
  return 'Unknown Artist';
}

function normalizeSongItem(raw: Record<string, unknown>): {
  track: ProviderTrack;
  meta: CachedSongMeta;
} | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const rawTitle =
    typeof raw.title === 'string'
      ? raw.title
      : typeof raw.name === 'string'
      ? raw.name
      : '';
  if (!id || !rawTitle) return null;

  const more = (raw.more_info && typeof raw.more_info === 'object'
    ? raw.more_info
    : {}) as Record<string, unknown>;

  const durationSec = Number(more.duration ?? raw.duration) || 180;
  const durationMs = Math.max(1000, Math.round(durationSec * 1000));
  const title = decodeHtmlEntities(rawTitle);
  const artist = extractArtistsFromDirect(raw);
  const albumArtUrl = pickBestImage(raw.image);

  const albumObj = raw.album as Record<string, unknown> | undefined;
  const album =
    typeof more.album === 'string' && more.album.trim()
      ? decodeHtmlEntities(more.album)
      : typeof albumObj?.name === 'string' && albumObj.name.trim()
      ? decodeHtmlEntities(albumObj.name)
      : undefined;

  const yearRaw = raw.year ?? more.release_date;
  const year =
    typeof yearRaw === 'string' && yearRaw.trim()
      ? yearRaw.trim().slice(0, 4)
      : typeof yearRaw === 'number'
      ? String(yearRaw)
      : undefined;

  const directAudioUrl = pickBestAudioUrl(raw.downloadUrl);
  const encryptedMediaUrl =
    typeof more.encrypted_media_url === 'string' && more.encrypted_media_url.trim()
      ? more.encrypted_media_url.trim()
      : typeof raw.encrypted_media_url === 'string' && raw.encrypted_media_url.trim()
      ? raw.encrypted_media_url.trim()
      : undefined;
  const has320kbps = String(more['320kbps'] ?? raw['320kbps'] ?? '').toLowerCase() === 'true';

  const vlinkRaw = typeof more.vlink === 'string' ? more.vlink : '';
  const vlinkChecked = vlinkRaw ? validateExternalMediaUrl(vlinkRaw) : { valid: false, normalized: '' };

  const track: ProviderTrack = {
    provider: 'jiosaavn',
    externalId: id,
    trackKey: `jiosaavn:${id}`,
    title,
    artist,
    durationMs,
    albumArtUrl,
    album,
    year,
    audioUrl: directAudioUrl || undefined,
  };

  const meta: CachedSongMeta = {
    externalId: id,
    title,
    artist,
    durationMs,
    albumArtUrl,
    encryptedMediaUrl,
    has320kbps,
    fallbackAudioUrl: directAudioUrl || (vlinkChecked.valid ? vlinkChecked.normalized : undefined),
  };

  return { track, meta };
}

function buildAacCandidatesFromAuthUrl(authUrl: string, has320kbps: boolean): string[] {
  const candidates: string[] = [];
  try {
    const parsed = new URL(authUrl);
    if (parsed.hostname.endsWith('.saavncdn.com') || parsed.hostname === 'saavncdn.com') {
      const cleanPath = parsed.pathname;
      const baseWithoutBitrate = cleanPath.replace(/_(48|96|160|320)\.mp4$/i, '');
      const hasMp4Bitrate = baseWithoutBitrate !== cleanPath;
      if (hasMp4Bitrate) {
        // 160kbps AAC loads instantaneously on mobile 4G/5G without stalls; fallback to 320/96
        candidates.push(`https://aac.saavncdn.com${baseWithoutBitrate}_160.mp4`);
        if (has320kbps) {
          candidates.push(`https://aac.saavncdn.com${baseWithoutBitrate}_320.mp4`);
        }
        candidates.push(`https://aac.saavncdn.com${baseWithoutBitrate}_96.mp4`);
      } else {
        candidates.push(`https://aac.saavncdn.com${cleanPath}`);
      }
    }
  } catch {
    // Ignore malformed authUrl
  }

  const checkedOriginal = validateExternalMediaUrl(authUrl);
  if (checkedOriginal.valid && checkedOriginal.normalized) {
    candidates.push(checkedOriginal.normalized);
  }
  return Array.from(new Set(candidates));
}

async function isPlayableAudioUrl(url: string): Promise<boolean> {
  const checked = validateExternalMediaUrl(url);
  if (!checked.valid || !checked.normalized) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEAD_TIMEOUT_MS);
  try {
    const res = await fetch(checked.normalized, {
      method: 'HEAD',
      headers: { 'User-Agent': BROWSER_USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    return ct.startsWith('audio/') || ct.startsWith('video/mp4') || ct === 'application/octet-stream';
  } catch {
    clearTimeout(timer);
    return false;
  }
}

export class JioSaavnProvider implements MusicProvider {
  public readonly name = 'jiosaavn';
  private searchCache = new Map<string, CacheEntry<ProviderTrack[]>>();
  private metaCache = new Map<string, CacheEntry<CachedSongMeta>>();
  private streamCache = new Map<string, CacheEntry<ProviderResolvedStream>>();
  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;

  public isEnabled(): boolean {
    return loadServerConfig().enableUnofficialJioSaavn;
  }

  private getCustomApiBase(): string | null {
    const raw = (process.env.JIOSAAVN_API_BASE || '').trim().replace(/\/+$/, '');
    if (!raw) return null;
    const checked = validateExternalMediaUrl(raw);
    return checked.valid && checked.normalized ? checked.normalized.replace(/\/+$/, '') : null;
  }

  private setBoundedCache<T>(
    map: Map<string, CacheEntry<T>>,
    key: string,
    value: T,
    ttlMs: number,
    max: number
  ): void {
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
        'Search is temporarily cooling down. Try again in a moment or paste a direct link.',
        'CIRCUIT_OPEN'
      );
    }
  }

  private async fetchJson(url: string): Promise<any> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json, text/plain, */*',
            'User-Agent': BROWSER_USER_AGENT,
            Referer: 'https://www.jiosaavn.com/',
          },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          lastError = new Error(`HTTP ${res.status}`);
          continue;
        }
        const text = await res.text();
        const json = JSON.parse(text);
        this.consecutiveFailures = 0;
        return json;
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 180));
        }
      }
    }
    throw lastError || new Error('Upstream request failed');
  }

  private recordFailure(): never {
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

  private async fetchDirectSearch(query: string, limit: number): Promise<unknown[]> {
    const params = new URLSearchParams({
      __call: 'search.getResults',
      _format: 'json',
      _marker: '0',
      api_version: '4',
      ctx: 'web6dot0',
      p: '1',
      n: String(limit),
      q: query,
    });
    const data = await this.fetchJson(`${JIOSAAVN_DIRECT_API}?${params.toString()}`);
    if (Array.isArray(data?.results)) return data.results;
    if (Array.isArray(data?.data?.results)) return data.data.results;
    return [];
  }

  private async fetchDirectSongDetails(externalId: string): Promise<Record<string, unknown> | null> {
    const params = new URLSearchParams({
      __call: 'song.getDetails',
      _format: 'json',
      _marker: '0',
      api_version: '4',
      ctx: 'web6dot0',
      pids: externalId,
    });
    const data = await this.fetchJson(`${JIOSAAVN_DIRECT_API}?${params.toString()}`);
    if (Array.isArray(data?.songs) && data.songs[0] && typeof data.songs[0] === 'object') {
      return data.songs[0] as Record<string, unknown>;
    }
    if (data && typeof data[externalId] === 'object' && data[externalId] !== null) {
      return data[externalId] as Record<string, unknown>;
    }
    return null;
  }

  private async resolveEncryptedMediaUrl(
    encryptedMediaUrl: string,
    has320kbps: boolean
  ): Promise<string | null> {
    const params = new URLSearchParams({
      __call: 'song.generateAuthToken',
      url: encryptedMediaUrl,
      bitrate: has320kbps ? '320' : '160',
      api_version: '4',
      _format: 'json',
      ctx: 'web6dot0',
      _marker: '0',
    });
    const data = await this.fetchJson(`${JIOSAAVN_DIRECT_API}?${params.toString()}`);
    const authUrl = typeof data?.auth_url === 'string' ? data.auth_url.trim() : '';
    if (!authUrl) return null;

    const candidates = buildAacCandidatesFromAuthUrl(authUrl, has320kbps);
    for (const candidate of candidates) {
      if (await isPlayableAudioUrl(candidate)) {
        return candidate;
      }
    }
    return candidates[0] || null;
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

    this.assertAvailable();

    let resultsRaw: unknown[] | null = null;
    const customBase = this.getCustomApiBase();
    if (customBase) {
      try {
        const data = await this.fetchJson(
          `${customBase}/search/songs?query=${encodeURIComponent(query.trim())}&limit=${safeLimit}`
        );
        resultsRaw =
          data?.data?.results || data?.results || (Array.isArray(data?.data) ? data.data : []);
      } catch {
        resultsRaw = null;
      }
    }

    if (!resultsRaw) {
      try {
        resultsRaw = await this.fetchDirectSearch(query.trim(), safeLimit);
      } catch {
        this.recordFailure();
      }
    }

    const tracks: ProviderTrack[] = [];
    for (const item of resultsRaw) {
      if (!item || typeof item !== 'object') continue;
      const norm = normalizeSongItem(item as Record<string, unknown>);
      if (!norm) continue;

      tracks.push(norm.track);
      this.setBoundedCache(this.metaCache, norm.meta.externalId, norm.meta, META_CACHE_TTL_MS, MAX_META_CACHE);

      if (norm.track.audioUrl) {
        this.setBoundedCache(
          this.streamCache,
          norm.track.externalId,
          {
            externalId: norm.track.externalId,
            audioUrl: norm.track.audioUrl,
            albumArtUrl: norm.track.albumArtUrl,
            title: norm.track.title,
            artist: norm.track.artist,
            durationMs: norm.track.durationMs,
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          },
          STREAM_CACHE_TTL_MS,
          MAX_STREAM_CACHE
        );
      }

      if (tracks.length >= safeLimit) break;
    }

    this.setBoundedCache(this.searchCache, cacheKey, tracks, SEARCH_CACHE_TTL_MS, MAX_SEARCH_CACHE);
    return tracks;
  }

  public async resolveStream(
    externalId: string,
    forceRefresh = false
  ): Promise<ProviderResolvedStream | null> {
    const cleanId = externalId.trim();
    if (!cleanId) return null;

    if (!forceRefresh) {
      const cached = this.streamCache.get(cleanId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
      }
    }

    this.assertAvailable();

    // Optional custom proxy first if explicitly configured
    const customBase = this.getCustomApiBase();
    if (customBase) {
      try {
        const data = await this.fetchJson(`${customBase}/songs/${encodeURIComponent(cleanId)}`);
        const list: unknown[] = Array.isArray(data?.data)
          ? data.data
          : data?.data
          ? [data.data]
          : [];
        const first = list[0];
        if (first && typeof first === 'object') {
          const norm = normalizeSongItem(first as Record<string, unknown>);
          if (norm?.track.audioUrl) {
            const resolved: ProviderResolvedStream = {
              externalId: norm.track.externalId,
              audioUrl: norm.track.audioUrl,
              albumArtUrl: norm.track.albumArtUrl,
              title: norm.track.title,
              artist: norm.track.artist,
              durationMs: norm.track.durationMs,
              expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
            };
            this.setBoundedCache(this.streamCache, cleanId, resolved, STREAM_CACHE_TTL_MS, MAX_STREAM_CACHE);
            return resolved;
          }
        }
      } catch {
        // Fall through to direct first-party JioSaavn API
      }
    }

    try {
      let meta = !forceRefresh ? this.metaCache.get(cleanId)?.value : undefined;
      if (!meta || !meta.encryptedMediaUrl) {
        const rawSong = await this.fetchDirectSongDetails(cleanId);
        if (!rawSong) return null;
        const norm = normalizeSongItem(rawSong);
        if (!norm) return null;
        meta = norm.meta;
        this.setBoundedCache(this.metaCache, cleanId, meta, META_CACHE_TTL_MS, MAX_META_CACHE);
      }

      let audioUrl: string | null = null;
      if (meta.encryptedMediaUrl) {
        audioUrl = await this.resolveEncryptedMediaUrl(meta.encryptedMediaUrl, meta.has320kbps);
      }
      if (!audioUrl && meta.fallbackAudioUrl) {
        audioUrl = meta.fallbackAudioUrl;
      }
      if (!audioUrl) return null;

      const resolved: ProviderResolvedStream = {
        externalId: meta.externalId,
        audioUrl,
        albumArtUrl: meta.albumArtUrl,
        title: meta.title,
        artist: meta.artist,
        durationMs: meta.durationMs,
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
      };
      this.setBoundedCache(this.streamCache, cleanId, resolved, STREAM_CACHE_TTL_MS, MAX_STREAM_CACHE);
      return resolved;
    } catch {
      this.recordFailure();
    }
  }

  public resetForTests(): void {
    this.searchCache.clear();
    this.metaCache.clear();
    this.streamCache.clear();
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
  }
}

export const jioSaavnProvider = new JioSaavnProvider();
