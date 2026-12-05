# Lock-Screen & Background Playback Reliability (`docs/LOCK_SCREEN.md`)

SyncTwo is designed to keep music playing smoothly when your phone screen locks, while staying honest about what iOS Safari and Android Chrome allow for web apps.

## 1. How SyncTwo Maximizes Lock-Screen Reliability

1. **Single Persistent `<audio>` Element**:
   - One DOM `<audio playsInline preload="auto">` element is created once and reused across tracks.
   - Reusing the same element avoids re-triggering mobile autoplay gesture requirements when advancing tracks.
2. **iOS-Safe Direct Audio Path (No Web Audio Graph by Default)**:
   - On iOS Safari, attaching `AudioContext.createMediaElementSource()` routes playback through Web Audio, which iOS suspends aggressively when locked.
   - SyncTwo keeps `Visual effects: Full` **OFF by default** so playback stays on the native media pipeline. Enabling it in Settings is opt-in and requires a reload.
3. **Full Media Session API Integration**:
   - Sets lock-screen title, artist, album, and 96/256/512px artwork.
   - Wires native lock-screen buttons (`play`, `pause`, `seekto`, `seekbackward`, `seekforward`, `previoustrack`, `nexttrack`) and keeps the timeline scrub bar accurate via `setPositionState`.
4. **Server Pre-Resolution & Prefetch at ~85%**:
   - Around 85% through a track, the server resolves the next track and sends `next_track_ready`.
   - The client prefetches initial bytes and loads the next track directly on the same `<audio>` element when `ended` fires.
5. **Immediate Resync on Unlock / Reconnect**:
   - Listeners on `visibilitychange`, `pageshow`, `focus`, `online`, and WebSocket reconnect immediately recalculate the exact synced timestamp and seek/resume without waiting for a slow timer.
6. **OS Interruption Protection**:
   - If a phone call, alarm, or headphone unplug pauses local `<audio>`, SyncTwo detects the uncommanded pause and does **not** broadcast a pause to your partner. Instead it displays a local `"Tap to resume"` pill.
7. **Broken Link Self-Healing & Auto-Skip**:
   - If an audio URL returns 403/404 or fails mid-session, the client asks the server to re-resolve/heal it once. If still unplayable, the server skips to the next track and shows `"Couldn't play <title>, skipped"` on both phones.
8. **Optional Screen Wake Lock**:
   - In **Settings -> Lock-Screen & Playback**, you can enable `"Keep screen on while playing"` (off by default) to keep the screen awake on supported devices.
9. **Spotify Connect Mode**:
   - When using Spotify Connect, audio plays inside the native Spotify iOS/Android app while the SyncTwo server dispatches sync commands. This is labeled **"Plays even when locked"** in the UI.
   - Built-in Web Audio / Search / Voice Notes playback is labeled **"Best effort when locked"**.

## 2. Plain-Language Limitations
- **iPhone (iOS Safari / Home Screen PWA)**:
  - Playing the **current track** while locked usually continues via iOS native `<audio>` + Media Session.
  - Because iOS suspends JavaScript timers and WebSockets within 5–30 seconds of locking, **automatic track switches while locked** and **live partner pauses while locked** are best-effort; unlocking immediately resyncs both phones.
  - For guaranteed multi-track locked-screen playback on iPhone, use **Spotify Connect**.
- **Android (Chrome / Installed PWA)**:
  - Typically continues playback, Media Session lock controls, and track transitions reliably while locked, unless aggressive battery optimization kills background tabs.

## 3. Manual Verification Checklist (Test on Real Phones)
1. **Android Chrome (PWA installed)**:
   - Start a song from Playlist or Voice Notes -> lock screen -> verify audio continues and lock-screen controls (Play/Pause/Next/Prev) work.
   - Wait for track end while locked -> verify next track starts automatically.
   - Unlock screen after 2 minutes -> verify drift resyncs within < 1 second.
2. **iPhone Safari (Add to Home Screen PWA)**:
   - Open from Home Screen -> tap Play -> lock screen -> verify current track keeps playing and Control Center / Lock Screen shows artwork + title.
   - Trigger an interruption (e.g. Siri or brief call) -> verify partner's phone did **not** pause and local screen shows `"Tap to resume"`.
   - Unlock phone after partner skips a song -> verify your phone jumps immediately to partner's current song and timestamp.
3. **Spotify Connect Mode**:
   - Connect both accounts -> start a track -> lock both phones -> skip track from Android -> verify iPhone Spotify app switches tracks even while locked.
