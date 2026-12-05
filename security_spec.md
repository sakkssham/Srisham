# Srisham Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Master Source of Truth**: `rooms/{roomId}` is the authoritative membership record (`memberUids`, strictly bounded to 1–2 verified Firebase UIDs). All subcollections (`notes`, `strokes`, `addedTracks`, `likes`, `voiceNotes`, `voiceNotes/{voiceNoteId}/chunks`) enforce `isRoomMember(roomId)` via `get()` on the parent room document.
2. **Owner-Only Profile Isolation**: `users/{userId}` is strictly readable and writable ONLY by `request.auth.uid == userId`, with `allow list: if false;`.
3. **Non-Enumerable Code Lookup**: `roomCodes/{codeHash}` has `allow list: if false;` and requires a 64-char lowercase hex SHA-256 document ID. Creation requires `existsAfter(/databases/$(database)/documents/rooms/$(incoming().roomId))` to enforce atomic batch creation with the room.
4. **Permanent Rooms**: Leaving a room only clears `activeRoomId` in the user's own `users/{userId}` document. Only the room `ownerUid` can permanently delete `rooms/{roomId}`.
5. **Strict Payload & Temporal Integrity**: Every document enforces exact key allowlists (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update), string/list size caps, ID regex validation (`^[a-zA-Z0-9_\-]+$`), immutable `ownerUid`/`authorUid`/`createdAt`, and server timestamps (`request.time`).
6. **Verified Identity**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Be Denied)
1. **Unauthenticated Room Read**: `GET /rooms/room_abc` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `CREATE /users/uid_1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-User Profile Access**: `GET /users/victim_uid` as `attacker_uid` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Room Create**: `CREATE /rooms/room_1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Note Create**: `CREATE /rooms/room_1/notes/n1` with `authorUid: "partner_uid"` -> `PERMISSION_DENIED`.
6. **3rd Member Overflow Attack**: `UPDATE /rooms/room_1` attempting to push a 3rd UID into `memberUids` (size 3) -> `PERMISSION_DENIED`.
7. **Non-Member Subcollection Read**: `GET /rooms/room_1/voiceNotes/vn_1` as non-member `outsider_uid` -> `PERMISSION_DENIED`.
8. **Room Code Enumeration**: `LIST /roomCodes` by any authenticated user -> `PERMISSION_DENIED`.
9. **Orphaned RoomCode Index**: `CREATE /roomCodes/<hash>` pointing to a non-existent `roomId` outside a batch -> `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: `UPDATE /rooms/room_1` modifying `ownerUid` or `createdAt` -> `PERMISSION_DENIED`.
11. **Backdated Timestamp Spoofing**: `CREATE /rooms/room_1/notes/n2` with client-forged `createdAt != request.time` -> `PERMISSION_DENIED`.
12. **Resource Exhaustion / ID Poisoning**: `CREATE /rooms/bad..id!!` or `CREATE /rooms/room_1/notes/n3` with 100KB `text` string -> `PERMISSION_DENIED`.
