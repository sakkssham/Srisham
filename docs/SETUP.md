# SyncTwo Setup & Deployment Guide

This guide explains how to deploy SyncTwo for two people in plain language — no deep DevOps background required.

---

## 1. Generate Your Three Security Keys

SyncTwo requires three random secret keys in production so sessions, room codes, and encrypted Spotify tokens stay private.

Run this command three times in a terminal (Mac/Linux) and copy each 64-character result:

```bash
openssl rand -hex 32
```

Put those three separate values into your hosting provider's environment variables:

| Variable | Purpose |
| --- | --- |
| `SESSION_SECRET` | Signs login cookies so nobody can forge a session |
| `SERVER_PEPPER` | Protects room codes stored as HMAC-SHA256 hashes |
| `ENCRYPTION_KEY` | Encrypts stored Spotify tokens with AES-256-GCM |

> **Never** commit these values to GitHub or paste them into client-side code.

---

## 2. Choose Who Can Create Rooms

- **Private server (recommended)**: Set `ROOM_CREATION_MODE=invite` and choose a strong `INVITE_KEY`. Only someone with that invite key can create a new room.
- **Open server**: Set `ROOM_CREATION_MODE=open` so any couple can create their own isolated room.

---

## 3. Persistent Storage (Important!)

By default, SyncTwo stores rooms, likes, notes, canvas drawings, and voice notes inside `DATA_DIR` (defaults to `.data/`):
- `<DATA_DIR>/synctwo.db` (SQLite in WAL mode)
- `<DATA_DIR>/media/` (private room voice notes & cover photos)

When hosting on Fly.io, Render, Railway, or a VPS:
1. Attach a persistent volume (for example mounted at `/data`).
2. Set `DATA_DIR=/data` in your environment variables.
3. Ensure `ffmpeg` is available on the server if you want uploaded WebM/WAV voice notes automatically transcoded into iPhone-friendly `.m4a` AAC files.

---

## 4. Optional: Enable Spotify Dual Connect (PKCE)

Spotify is completely optional. SyncTwo works out of the box with its 83-track playlist, online search, and voice notes.

If you want Spotify Premium lock-screen playback:
1. Visit the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create an app.
2. Add your redirect URI: `https://your-domain.com/auth/spotify/callback`.
3. Copy ONLY the **Client ID** (SyncTwo uses PKCE — you do **not** need a Client Secret).
4. Set `SPOTIFY_CLIENT_ID=your_client_id` and `SPOTIFY_REDIRECT_URI=https://your-domain.com/auth/spotify/callback`.

---

## 5. First-Time Pairing on Two Phones

1. Open your deployed HTTPS URL on Phone 1.
2. Tap **Create Room**, choose your slot (**Him** or **Her**), and copy the 4-word room code (or tap **Copy 24h invite link**).
3. Send the one-time invite link to Phone 2. When Phone 2 opens it, the invite exchanges securely and cleans the URL automatically.
4. For the best experience on iPhone Safari and Android Chrome, use **Add to Home Screen** to install SyncTwo as a standalone app.

---

## 6. Rotating Keys or Backing Up Your Room

- **Backup**: Open **Settings → Room → Download room backup (.zip)** anytime to export your room metadata, notes, likes, and voice notes.
- **Key Rotation**: To rotate `ENCRYPTION_KEY` without breaking connected Spotify accounts, set `ENCRYPTION_KEY_PREV` to your old key and `ENCRYPTION_KEY` to your new key.
- **Legacy Migration**: If upgrading from an older single-room `.data/synctwo_store.json` install, set `LEGACY_IMPORT=true` for one startup to migrate safe data (notes, canvas, names) into SQLite, then set it back to `false`.
