# SyncTwo — Private Music Sync for Saksham & Her

SyncTwo is a dedicated, real-time synchronized music listening web app (installable PWA) built specifically for **Saksham** (Android) and **Her** (iPhone, iOS). It allows two people living in different cities to listen to music together with low-latency state synchronization.

---

## Architecture Overview

```
                      ┌──────────────────────────────────────────────┐
                      │              Cloud Run Server                │
                      │  - WebSocket Authoritative Session State     │
                      │  - Clock Sync Engine (Ping/Pong RTT filter)  │
                      │  - Token Storage (AES-256-GCM Encrypted)     │
                      │  - Server-Side Spotify Connect Dispatcher    │
                      └──────────────────────┬───────────────────────┘
                                             │
                       WebSocket Handshake   │  (Authenticated with Secret)
                       & Clock Sync Ping/Pong│
                     ┌───────────────────────┴───────────────────────┐
                     ▼                                               ▼
          📱 SAKSHAM (Android)                               📱 HER (iPhone)
     - Chrome Web App / PWA                              - Safari PWA (Home Screen)
     - Local Audio (Calibrated Test Tone)                - Local Audio (Calibrated Test Tone)
     - Spotify App (Spotify Connect)                     - Spotify App (Spotify Connect)
     - Independent Local Volume                          - Independent Local Volume
     - Earbud Delay Trim (-500 to +500ms)                - Earbud Delay Trim (-500 to +500ms)
```

---

## 1. Setup Guide (Step-by-Step for Non-Programmers)

### Step A: Configure Pairing Secret
1. When opening the app for the first time, each person selects their identity:
   - Saksham selects **SAKSHAM**
   - She selects **HER**
2. Enter the same **Shared Pairing Secret** (minimum 16 characters).
   - You can click **Generate New Secret** or type your own private phrase.
   - You can also use the default key: `saksham-and-her-synctwo-private-key-2026`.
3. Tap **Enter Private Session**.

---

### Step B: Setting up Spotify (Official Spotify Developer App)
Because Spotify restricts public multi-account playback control, Spotify requires registering an official developer app:

1. **Log in to the Developer Dashboard**:
   - Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and sign in.
2. **Create an App**:
   - Click **Create app**.
   - App Name: `SyncTwo`
   - App Description: `Private playback sync for two users`
   - Redirect URI: Enter your applet’s URL (e.g. `https://<YOUR_APP_URL>/`)
   - Which APIs are you planning to use: check **Web API**.
   - Accept Spotify Developer Terms and click **Save**.
3. **Add Both Users to User Management (Allowlist)**:
   - In Spotify Development Mode, only up to 5 allowlisted users can use the app.
   - In your Spotify app settings dashboard, go to the **User Management** tab.
   - Add Saksham’s Spotify email and Her Spotify email to the list.
   - *Note*: Both accounts must have an active **Spotify Premium** subscription (Spotify Connect API requires Premium to control playback).
4. **Copy Credentials to Secrets**:
   - From the **Basic Information** tab, copy **Client ID** and **Client Secret**.
   - In your Google AI Studio Secrets / Cloud Run environment variables, set:
     - `SPOTIFY_CLIENT_ID` = `<Your Client ID>`
     - `SPOTIFY_CLIENT_SECRET` = `<Your Client Secret>`
     - `PAIRING_SECRET` = `<Your 16+ Character Secret>`

---

### Step C: Installing the PWA on Phones

#### On Android (Saksham)
1. Open the app link in Google Chrome.
2. Tap the **Install App** button at the top right of SyncTwo, or tap Chrome's three-dot menu `(⋮)` and select **Add to Home screen** / **Install app**.
3. The app will launch in standalone full-screen mode without browser address bars.

#### On iPhone (Her)
1. Open the app link in Apple Safari.
2. Tap the **Share** button (box with an upward arrow `↑` in the bottom Safari toolbar).
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**. Launch SyncTwo directly from your iPhone home screen.

---

## 2. Product Behavior & Controller Agreement

### Dual-Choice Agreement Model
- SyncTwo features a large, tactile segmented controller switch: **SAKSHAM | HER**.
- Each device indicates who they want to control playback.
- **Strict Agreement Rule**: Playback mutation is active **ONLY when both devices select the exact same person**.
  - If both select **SAKSHAM**: Saksham has full control (Play/Pause, Seek, Track change). Her phone acts as a follower.
  - If both select **HER**: Her phone has full control. Saksham's phone acts as a follower.
  - If they disagree (e.g. Saksham selects Saksham, but she selects Her): A calm banner appears: **"Choose the same person on both phones"**. Sync is safely suspended until they agree.

### Follower Mode & Volume Isolation
- When following, transport buttons are disabled with a clear badge: *"Controls locked to [Partner]. Your device syncs automatically."*
- **Volume is strictly local**: Changing the volume slider on one device changes only that device's speaker/earphone level. It is **never** synced to the other phone.

---

## 3. Playback Sources

SyncTwo supports two modular playback engines behind a unified `PlaybackSource` interface:

### 1. Calibrated Test Source ("Test source — not music")
- A built-in, 60-second synthesized audio test track served directly from `/api/test-tone.wav`.
- Generates a soft 220Hz reference drone with a sharp 1200Hz click precisely at every integer second (0.0s, 1.0s, 2.0s...) and an accented 1800Hz click every 5 seconds.
- Allows Saksham and Her to test and verify synchronization **by ear** over a phone call or in person with zero music accounts or API keys required!

### 2. Spotify Connect Source
- Uses official Spotify Web API (`user-read-playback-state`, `user-modify-playback-state`).
- Directs Spotify Connect commands (`/me/player/play`, `/me/player/pause`, `/me/player/seek`) to each user's native Spotify app.
- **Server-Side Dispatch**: Because iOS suspends background web tabs, the server dispatches the Spotify Connect API commands directly for both accounts. Her Spotify app continues following playback even if Safari is minimized.
- **Rate Limit Protection**: Background polling runs at a conservative 3–5 seconds to respect Spotify Development Mode quotas. If a `429 Too Many Requests` is received, the app reads the `Retry-After` header, backs off, and displays **"Sync slowed (rate limit)"** in the UI.

---

## 4. Sync Algorithm & Drift Compensation

1. **Clock Sync Filter**:
   - The client sends `{ type: 'ping', t0 }` every 3 seconds; the server replies with `{ type: 'pong', t0, serverNow }`.
   - The client retains a rolling buffer of the last 8 samples and calculates `offset = serverNow - (t0 + rtt / 2)` using the sample with the lowest round-trip time (RTT).
2. **Target Position Calculation**:
   - While playing: `targetPosition = positionMs + (estimatedServerNow - serverTime) + delayTrimMs`.
3. **Follower Drift Correction Thresholds**:
   - **< 40 ms**: No action taken (`none`). Sound is imperceptibly in phase.
   - **40 ms to 1500 ms**: Nudge (`nudge`). The follower audio playback rate is gently adjusted (e.g. 1.05x if behind, 0.95x if ahead) to bring audio into phase smoothly without abrupt skips.
   - **> 1500 ms**: Hard seek (`hard-seek`). Instant jump to the target timestamp.
4. **Bluetooth Delay Trim Slider**:
   - Bluetooth earphones (AirPods, Galaxy Buds) introduce 100–300 ms of hardware decoding delay that cannot be detected by software.
   - A dedicated **Delay Trim Slider** (-500 ms to +500 ms) in the **Sync Telemetry** drawer lets each device fine-tune local earphone compensation.

---

## 5. Known Limits

1. **Network Latency Range**:
   - SyncTwo does not claim zero latency. Real-world network round-trip between different cities typically places follower sync within **0.5 to 2.0 seconds** of the controller. This is shown transparently in the live telemetry HUD.
2. **Bluetooth Earphone Latency**:
   - Operating systems do not report hardware audio buffer lag to web browsers. The manual delay trim slider exists specifically to solve this.
3. **iOS Background Tab Suspension**:
   - WebKit on iOS freezes JavaScript execution within 5–15 seconds of switching apps or locking the screen.
   - For Test Source mode, web audio will pause when iOS locks.
   - For Spotify mode, playback continues because the **server** issues Spotify Connect commands directly to Spotify's cloud servers, driving the native Spotify iOS app.
4. **Spotify Development Mode Quotas & Premium**:
   - Spotify limits Development Mode apps to 5 allowlisted accounts.
   - Spotify Connect playback controls (`PUT /me/player/*`) strictly require an active **Spotify Premium** subscription. Free accounts will return `403 Forbidden`.
5. **Cloud Run Scale-to-Zero & Cold Starts**:
   - On Cloud Run free tier, if no traffic is received for 15 minutes, the container scales down to zero instances. The next connection may experience a **3–6 second cold start**. Once started, connection is instant.
   - Cloud Run WebSockets have a connection timeout limit (typically 1 hour). SyncTwo's client handles this automatically with seamless exponential-backoff auto-reconnect.
6. **No Native iOS Build**:
   - SyncTwo runs as a mobile-first PWA. No Apple Developer account or App Store distribution is required.

---

## 6. Troubleshooting

| Issue | Cause | Fix |
|---|---|---|
| "Choose the same person on both phones" | Controller disagreement | Both phones must tap either SAKSHAM or HER on the switch. |
| "Partner offline" | Partner has not opened the app or pairing secret differs | Verify both devices entered the exact same 16+ character pairing secret. |
| "No active Spotify device found" | Spotify app is sleeping or closed | Open the Spotify app on your phone, play any song for 1 second, then tap **Refresh** in SyncTwo. |
| "Sync slowed (rate limit)" | Spotify 429 quota reached | The app automatically backs off according to Spotify's `Retry-After` header. Normal sync resumes automatically. |
| Follower hears click slightly before/after | Bluetooth hardware latency | Open **Sync Telemetry** and adjust the **Delay Trim** slider by +100ms or -100ms. |
| Audio doesn't start on iPhone | iOS Safari autoplay restrictions | Tap anywhere on the screen or tap the Play button once to unlock audio. |
