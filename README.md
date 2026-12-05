# SyncTwo (Srisham)

A private, real-time synchronized music-listening PWA built for two people across iPhone Safari and Android Chrome.

## Features

- **Code-Based Private Rooms**: Create a permanent private room with a 4-word room code or custom 16+ character passphrase. Share a single-use 24-hour invite link without exposing secrets in URLs.
- **Synchronized Listening**: Low-latency WebSocket clock sync with automatic drift correction, earphone delay trim, shuffle/repeat modes, Up Next queue, and lock-screen Media Session controls.
- **83-Track Built-in Playlist + Search + Voice Notes**: Stream the curated 83-track playlist immediately, search & add songs to your room playlist, paste verified HTTPS audio links, or record/upload private voice notes & songs with custom square artwork.
- **Shared Liked Songs**: Per-person likes with an automatic **Both** tab showing songs you both love.
- **Live Shared Canvas & Notes**: Draw together in real time (with per-author undo and keepsake postcard export) and share song-dedicated notes.
- **Optional Spotify Dual Connect (PKCE)**: Link two Spotify Premium accounts securely with zero client secret required for reliable locked-screen native playback.
- **Liquid Glass Minimalism**: Adaptive dark glass UI with album-art color extraction, hardware performance tiers, gyroscope glint, and swipe/double-tap cover gestures.

## Quick Start (Local Development)

```bash
npm install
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
