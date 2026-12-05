# SyncTwo / Srisham — Architecture Map

> Baseline audit captured before Phase 1–9 hardening and multi-room upgrades.

## 1. Runtime & Stack
- **Client**: React 19, Vite 8, Tailwind CSS v4, TypeScript, Lucide Icons, Motion, Dark Apple Liquid Glass Minimalism design system (`src/index.css`).
- **Server**: Node.js 22 (`tsx server.ts`), Express 4, `ws` WebSockets, `node:sqlite` (Phase 2+), `zod` validation.
- **PWA**: `public/manifest.json`, `public/sw.js`, iOS Safari + Android Chrome standalone support.

## 2. File Map
### Server (`server.ts`, `src/server/*`)
- `server.ts`: Entrypoint invoking `startServer()`.
- `src/server/main-server.ts`: Express app, HTTP server, Vite middleware in dev / `dist/` static serving in prod, REST routes (`/api/health`, `/api/test-tone.wav`, `/api/rooms/*`, `/api/spotify/*`, `/api/library/*`, `/api/likes/*`, `/api/voice/*`, `/api/media/*`, `/auth/spotify/callback`).
- `src/server/sync-server.ts`: WebSocket server (`/ws`) managing real-time synchronized playback, clock ping/pong, presence, battery telemetry, shared canvas strokes/cursors, shared session notes, heart/heartbeat pulses, likes, and voice notes.
- `src/server/spotify-client.ts`: Official Spotify Web API Connect client (PKCE OAuth, token refresh, device listing, play/pause/seek, search).
- `src/server/storage.ts` (replaced by `src/server/storage/*` in Phase 2): Persistence layer.
- `src/server/crypto-utils.ts` (superseded by `src/server/security/crypto.ts` in Phase 1): Encryption utilities.
- `src/server/test-tone-generator.ts`: Synthesized 60-second calibrated audio test tone generator.

### Shared Libraries (`src/lib/*`)
- `session-state.ts`: Authoritative playback state model (`SessionState`, `TrackMetadata`, `PlaybackMutation`, `applyPlaybackMutation`, `resolveController`, `updateChoice`).
- `sync-clock.ts`: Ping/pong RTT clock offset estimator & drift evaluator (`none` <40ms, `nudge` 40–1500ms, `hard-seek` >1500ms).
- `romantic-playlist.ts`: 83-track built-in curated Bollywood/Punjabi/Romantic playlist (`ROMANTIC_55_PLAYLIST`).
- `music-library.ts`: Curated ambient/chill library tracks.
- `playlist-nav.ts`: Adjacent track resolver (`resolveAdjacentTracks`).
- `shared-notes.ts`: Word counter, text sanitizer, note validator (max 300 words / 2400 chars, max 50 notes).
- `drawing-types.ts`: Normalized stroke, active stroke, cursor, palette, and brush width definitions.
- `canvas-keepsake.ts`: Dark-glass keepsake postcard PNG renderer & downloader.
- `album-art-backdrop.ts` & `track-mood.ts` & `mood-theme.ts`: Album-art palette extraction, WCAG contrast enforcement, dynamic atmosphere & mood CSS tokens.
- `haptic-heartbeat.ts`: Web Vibration API + Web Audio sub-bass heartbeat fallback for iOS.
- `battery.ts`, `pkce.ts`, `time-ago.ts`: Battery helpers, OAuth PKCE helpers, compact relative timestamps.

### Client Hooks (`src/hooks/*`)
- `useSyncConnection.ts`: WebSocket lifecycle, clock sync, optimistic mutations, reconnect backoff.
- `useAudioPlayer.ts`: Persistent `<audio>` engine, drift loop, local volume isolation, Media Session API.
- `useAlbumArtBackdrop.ts`: Reactive CSS accent/glow variables from current album art.
- `useLiquidGlassCapabilities.ts`: SVG refraction detection & frame-rate guard.
- `useGyroscopeGlassGlint.ts`: Physical tilt / pointer specular highlight tracking.

### Client Views & Components (`src/App.tsx`, `src/components/*`)
- Dedicated hash-routed pages (`#/player`, `#/library`, `#/canvas`, `#/notes`, `#/mood`, `#/names`, `#/together`) inside `PlayerView.tsx`.
- Persistent shell: `PresenceHeader`, `MiniPlayerBar`, `FloatingLiquidDock`, `AmbientArtBackdrop`, `FloatingHearts`.
- Core player widgets: `AlbumArtworkStage` (swipe skip, tap Focus Mode, double-tap heart), `TrackProgressBar`, `VolumePillControl`, `OverflowMarqueeText`, `LaunchOverlay`.
- Feature pages & sheets: `MusicBrowserModal` (Library), `DrawingBoard` (Canvas), `SharedNotesDrawer` (Notes), `CustomizationModal` (Mood), `ListenerNamesModal` (Names), `TogetherStatusView` (Together), `SetupModal`, `SettingsModal`, `SpotifyManagerModal`.
- Shared Liquid Glass primitives: `ui/LiquidGlassPage.tsx`, `ui/LiquidGlassSheet.tsx`, `LiquidGlassOpticalFilters.tsx`.

## 3. Data Flow
1. Client authenticates via room code / invite link (`POST /api/rooms`, `POST /api/rooms/join`, or `POST /api/rooms/invite/exchange`), receiving an `HttpOnly` session cookie + room session payload.
2. Client opens `/ws`, authenticates into its room & slot (`P1` / `P2`, UI-compatible with `SAKSHAM` / `HER`), and receives an authoritative `sync_state` snapshot.
3. Clock sync runs via `ping` / `pong` messages (lowest RTT sample determines `offset`).
4. Playback mutations (`play`, `pause`, `seek`, `change_track`) are validated server-side with `zod`, resolved via `trackKey` (never trusting raw client URLs), applied to authoritative state, persisted, and broadcast to the room.
5. Local `<audio>` follows authoritative `positionMs + (serverNow - state.serverTime) + delayTrimMs`. Local volume never syncs.

## 4. WebSocket Message Types (Baseline)
- Client -> Server: `auth`, `ping`, `set_choice`, `mutate_playback`, `update_battery`, `draw_stroke`, `draw_active_stroke`, `draw_cursor`, `draw_undo`, `draw_clear`, `send_heart`, `heartbeat_start`, `heartbeat_stop`, `update_listener_names`, `reset_listener_names`, `note_create`, `note_delete`, `note_clear`.
- Server -> Client: `auth_result`, `pong`, `sync_state`, `mutation_rejected`, `draw_stroke`, `draw_active_stroke`, `draw_cursor`, `draw_sync`, `draw_clear`, `receive_heart`, `heartbeat_start`, `heartbeat_stop`, `note_added`, `note_deleted`, `note_cleared`.

## 5. REST Endpoints (Baseline)
- `GET /api/health`
- `GET /api/test-tone.wav`
- `POST /api/auth/pair` (replaced by `/api/rooms/*` in Phase 3)
- `GET /api/spotify/status`, `POST /api/spotify/pkce/register`, `POST /api/spotify/callback`, `GET /api/spotify/devices`, `POST /api/spotify/device`, `GET /api/spotify/search`, `POST /api/spotify/disconnect`, `GET /auth/spotify/callback`
- `POST /api/source/switch`

## 6. Baseline Verification
- Automated test runner: `npm test` (`tsx --test src/**/*.test.ts`).
- Baseline passing tests before Phase 1: **39 / 39 passing** (0 failures).
