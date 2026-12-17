# SyncTwo / Srisham — Architecture Map

## 1. Runtime & Stack
- **Client**: React 19, Vite 8, Tailwind CSS v4, TypeScript, Lucide Icons (`strokeWidth={1.6}`), Motion (`LayoutGroup` shared-element transitions), restrained dark design system (`#09090B` canvas, `#111114` flat surfaces, `DM Sans` + `Gelasio`, strictly 3 radii `12px`/`20px`/`9999px`, blur restricted to the bottom tab bar, sheets, and mini-player).
- **Server**: Node.js 22 (`tsx server.ts`), Express 4, `ws` WebSockets, `node:sqlite` (WAL mode), `zod` validation on every REST body/query and WS message.
- **Cloud Persistence**: Firebase Auth (Google + anonymous fallback) and Cloud Firestore (`firestore.rules` with per-room membership & slot checks) persist rooms, voice notes, shared notes, likes, and canvas strokes permanently across server restarts and when both listeners leave.
- **PWA**: `public/manifest.json`, `public/sw.js`, iOS Safari + Android Chrome standalone support.

## 2. File Map
### Server (`server.ts`, `src/server/*`)
- `server.ts`: Entrypoint invoking `startServer()` and listening on `PORT` (default `3000`).
- `src/server/main-server.ts`: Express app, HTTP server, Vite middleware in dev / `dist/` static serving in prod, security headers + CORS/origin checks + rate limiting, REST routes (`/api/health`, `/api/test-tone.wav`, `/api/rooms/*`, `/api/spotify/*`, `/api/library/*`, `/api/likes/*`, `/api/voice/*`, `/api/media/*`, `/auth/spotify/callback`).
- `src/server/sync-server.ts`: Room-scoped WebSocket server (`/ws`) managing real-time synchronized playback, clock ping/pong, presence, battery telemetry, shared canvas strokes/cursors, shared session notes, heart/heartbeat pulses, likes, and voice notes.
- `src/server/storage/*`: SQLite (`node:sqlite` WAL) persistence + `MediaStorage` interface for private room audio/cover files + `.zip` backup export.
- `src/server/security/*`: HMAC-SHA256 room code hashing, `HttpOnly`/`SameSite=Lax` signed session cookies, AES-256-GCM token encryption with key rotation (`ENCRYPTION_KEY_PREV`), SSRF-safe URL validation, Firebase ID token verification (`firebase-id-token.ts`) for `/api/rooms/sync-bridge`.
- `src/server/jiosaavn-client.ts`: First-party JioSaavn search (`https://www.jiosaavn.com/api.php`) with DES-ECB stream URL decryption and self-healing resolution.
- `src/server/spotify-client.ts`: Official Spotify Web API Connect client (PKCE OAuth, token refresh, device listing, play/pause/seek, search).
- `src/server/test-tone-generator.ts`: Synthesized 60-second calibrated audio test tone generator.

### Shared Libraries (`src/lib/*`)
- `session-state.ts`: Authoritative playback state model (`SessionState`, `TrackMetadata`, `PlaybackMutation`, `applyPlaybackMutation`, `resolveController`, `updateChoice`).
- `sync-clock.ts`: Ping/pong RTT clock offset estimator & drift evaluator (`none` <40ms, `nudge` 40–1500ms, `hard-seek` >1500ms).
- `liquid-glass-sdf.ts` & `tab-bar-physics.ts`: Runtime canvas SDF displacement map generator (`feDisplacementMap`), Chromium SVG backdrop feature detection, and `requestAnimationFrame` spring/rubber-band/squash-stretch/velocity-snap physics for the Apple Liquid Glass bottom tab bar.
- `firebase.ts` & `firestore-rooms.ts`: Cloud Firestore room registry, permanent voice notes, notes, canvas, and likes synchronization.
- `romantic-playlist.ts` & `music-library.ts` & `playlist-nav.ts`: 83-track curated playlist, ambient library, and adjacent track resolver.
- `shared-notes.ts`, `drawing-types.ts`, `canvas-keepsake.ts`: Shared notes validator, normalized canvas strokes, and keepsake postcard PNG renderer.
- `album-art-backdrop.ts`, `track-mood.ts`, `mood-theme.ts`: Album-art color extraction and restrained Listen-screen color wash.
- `haptic-heartbeat.ts`, `battery.ts`, `pkce.ts`, `time-ago.ts`.

### Client Hooks & Components (`src/hooks/*`, `src/components/*`)
- Hooks: `useSyncConnection`, `useAudioPlayer`, `useAlbumArtBackdrop`, `useLiquidGlassCapabilities`.
- Hash-routed lazy-loaded pages (`#/player`, `#/library`, `#/canvas`, `#/notes`, `#/mood`, `#/names`, `#/together`) inside `PlayerView.tsx` wrapped in `<LayoutGroup>`.
- Persistent shell: `PresenceHeader`, `MiniPlayerBar` (shared-element cover `layoutId="active-track-cover"`), `FloatingLiquidDock` (Apple Liquid Glass floating capsule with scroll minimize & pointer-capture drag), `AmbientArtBackdrop`, `FloatingHearts`.
- Feature pages & sheets: `MusicBrowserModal` (Playlist / Search / Voice Notes / Liked), `DrawingBoard`, `SharedNotesDrawer`, `CustomizationModal`, `ListenerNamesModal`, `TogetherStatusView`, `SetupModal`, `SettingsModal`, `SpotifyManagerModal`.

## 3. Data Flow
1. Client authenticates via room code, one-time invite link, or Google-backed Firebase saved room (`POST /api/rooms`, `POST /api/rooms/join`, `POST /api/rooms/invite/exchange`, or verified `POST /api/rooms/sync-bridge`), receiving an `HttpOnly` session cookie + room session payload.
2. Client opens `/ws`, authenticates into its room & slot (`P1` / `P2`, UI-compatible with `SAKSHAM` / `HER`), and receives an authoritative `sync_state` snapshot.
3. Clock sync runs via `ping` / `pong` messages (lowest RTT sample determines `offset`).
4. Playback mutations (`play`, `pause`, `seek`, `change_track`) are validated server-side with `zod`, resolved via `trackKey`, applied to authoritative state, persisted, and broadcast to the room.
5. Local `<audio>` follows authoritative `positionMs + (serverNow - state.serverTime) + delayTrimMs`. Local volume never syncs.

## 4. Verification
- Automated test runner: `npm test` (`tsx --test 'src/**/*.test.ts'`) — covers session state, clock sync, security crypto, URL validation, SQLite storage, HTTP/WebSocket room isolation, notes, JioSaavn client, and Liquid Glass tab bar physics + SDF math.
- Firestore rules check: `npx eslint firestore.rules && npx tsx --test firestore.rules.test.ts`.

