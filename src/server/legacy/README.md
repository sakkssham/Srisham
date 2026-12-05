# Legacy Storage Format & Migration Plan

## Legacy Format (`.data/synctwo_store.json`)
Prior to Phase 2/3, SyncTwo stored global single-room state in a single JSON file at `.data/synctwo_store.json` with this shape:

```json
{
  "pairingSecret": "<plaintext secret — discarded during migration>",
  "users": {
    "SAKSHAM": {
      "identity": "SAKSHAM",
      "spotifyAccessToken": "<plaintext — discarded>",
      "spotifyRefreshTokenEncrypted": "<encrypted with pairingSecret — discarded>",
      "deviceId": "...",
      "deviceName": "..."
    },
    "HER": { "...": "..." }
  },
  "lastSessionState": { "...": "SessionState" },
  "lastDrawingStrokes": [ "...DrawingStroke[]" ],
  "lastSharedNotes": [ "...SharedNote[]" ],
  "lastActive": { "SAKSHAM": 0, "HER": 0 },
  "listenerNames": { "SAKSHAM": "Him", "HER": "Her" }
}
```

## Migration Strategy (`LEGACY_IMPORT=true`)
When `LEGACY_IMPORT=true` is set in the server environment and `.data/synctwo_store.json` exists:
1. A new multi-tenant room is created with a fresh, high-entropy 4-word room code (or `LEGACY_IMPORT_ROOM_CODE` if supplied and valid, ≥16 chars).
2. Safe non-secret data is migrated into the new room in SQLite:
   - `listenerNames` (`SAKSHAM` / `HER`)
   - `lastSessionState` (re-validated against known tracks)
   - `lastSharedNotes` (sanitized and capped)
   - `lastDrawingStrokes` (capped at 5,000)
   - `lastActive` timestamps
3. **Discarded for security**: `pairingSecret`, `spotifyAccessToken`, and `spotifyRefreshTokenEncrypted` are NEVER imported. Users reconnect Spotify fresh via PKCE in their new room.
4. Once migrated, `.data/synctwo_store.json` is atomically renamed to `.data/synctwo_store.json.imported` so it is not re-imported on subsequent boots.
5. The newly generated room code is printed once to server startup logs (redacted from subsequent logs).
