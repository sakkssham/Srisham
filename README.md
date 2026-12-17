# SyncTwo (Srisham)

A private, real-time synchronized music-listening PWA built for two people across iPhone Safari and Android Chrome.

## Features

- **Permanent Cloud & Local Rooms**: Create a permanent private room with a 4-word room code or custom 16+ character passphrase, sign in with Google for 1-tap saved rooms across devices, or share a single-use 24-hour invite link without exposing secrets in URLs.
- **Synchronized Listening**: Low-latency WebSocket clock sync with automatic drift correction, earphone delay trim, shuffle/repeat modes, Up Next queue, and lock-screen Media Session controls.
- **83-Track Built-in Playlist + Search + Voice Notes**: Stream the curated 83-track playlist immediately, search songs via direct JioSaavn lookup and save them to your room playlist, paste verified HTTPS audio links, or record/upload private voice notes with custom square artwork.
- **Shared Liked Songs**: Per-person likes with an automatic **Both** tab showing songs you both love.
- **Live Shared Canvas & Notes**: Draw together in real time (with per-author undo and keepsake postcard export) and share song-dedicated notes.
- **Optional Spotify Dual Connect (PKCE)**: Link two Spotify Premium accounts securely with zero client secret required for reliable locked-screen native playback.
- **Restrained Dark UI + Apple Liquid Glass Tab Bar**: Calm `#09090B` canvas, `DM Sans` + `Gelasio` typography, shared-element cover transition from the mini-player, and an optical SDF-refracted Liquid Glass floating tab bar with spring physics and Safari/iOS frosted fallback.

## Quick Start (Local Development)

```bash
npm install --legacy-peer-deps
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`.

## Scripts

- `npm run dev` — Start Express + Vite dev server on port 3000
- `npm run lint` — Strict TypeScript type-check (`tsc --noEmit`)
- `npm test` — Run all unit and HTTP/WebSocket integration tests
- `npm run build` — Build production client bundle (`dist/`)

## Documentation

- [Setup & Deployment Guide](docs/SETUP.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Lock-Screen Playback & Mobile Testing](docs/LOCK_SCREEN.md)
