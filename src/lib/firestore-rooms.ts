/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.js';
import { apiJson, setInMemorySessionToken } from './api-client.js';
import type { TrackMetadata, UserIdentity } from './session-state.js';
import type { DrawingStroke } from './drawing-types.js';
import { countWords, type SharedNote } from './shared-notes.js';
import type {
  RoomAddedTrack,
  RoomLikeRecord,
  RoomLikesState,
  RoomMutualLike,
  RoomVoiceNoteItem,
} from '../hooks/useRoomMediaData.js';

export interface FirestoreUserProfile {
  uid: string;
  displayName: string;
  activeRoomId: string;
  activeRoomCode: string;
  activeSlot: UserIdentity | '';
  savedRoomIds: string[];
}

export interface PermanentRoomDoc {
  roomId: string;
  ownerUid: string;
  codeHash: string;
  joinProofHash: string;
  roomCode: string;
  memberUids: string[];
  sakshamUid: string;
  herUid: string;
  listenerNames: { SAKSHAM: string; HER: string };
  spotifyEnabled: boolean;
  playbackMode: { shuffle: boolean; repeat: 'off' | 'all' | 'one' };
  mySlot?: UserIdentity;
}

const VOICE_CHUNK_RAW_BYTES = 300 * 1024; // ~400KB base64 per chunk (< 450KB rule cap)
const MAX_VOICE_CHUNKS = 16; // ~4.8MB audio max
const MAX_VOICE_AUDIO_BYTES = 5 * 1024 * 1024;

// In-memory cache: `${roomId}:${voiceNoteId}` -> objectURL
const voiceAudioUrlCache = new Map<string, string>();
const voiceAudioInflight = new Map<string, Promise<string | null>>();

export function normalizeRoomCode(code: string): string {
  return code.trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function sha256Hex(input: string): Promise<string> {
  const normalized = normalizeRoomCode(input);
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateFirestoreSafeId(prefix: string): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : generateFirestoreSafeId('id');
}

function clampString(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function arrayBufferToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function compressCoverToDataUrl(coverBlob: Blob | null): Promise<string> {
  if (!coverBlob) return '';
  const objectUrl = URL.createObjectURL(coverBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode cover image'));
      el.src = objectUrl;
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.floor((img.naturalWidth - minSide) / 2);
    const sy = Math.floor((img.naturalHeight - minSide) / 2);
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    return dataUrl.length <= 120000 ? dataUrl : '';
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function resolveMemberSlot(room: PermanentRoomDoc, uid: string): UserIdentity {
  if (room.sakshamUid === uid) return 'SAKSHAM';
  if (room.herUid === uid) return 'HER';
  return room.ownerUid === uid ? 'SAKSHAM' : 'HER';
}

// ========================
// USER PROFILE & AUTO-REJOIN
// ========================

export async function ensureUserProfile(user: User): Promise<FirestoreUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        uid: user.uid,
        displayName: String(d.displayName || user.displayName || 'Listener'),
        activeRoomId: String(d.activeRoomId || ''),
        activeRoomCode: String(d.activeRoomCode || ''),
        activeSlot: (d.activeSlot === 'SAKSHAM' || d.activeSlot === 'HER' ? d.activeSlot : '') as UserIdentity | '',
        savedRoomIds: Array.isArray(d.savedRoomIds) ? d.savedRoomIds.slice(0, 10) : [],
      };
    }

    const initial = {
      uid: user.uid,
      displayName: clampString(user.displayName || 'Listener', 80),
      activeRoomId: '',
      activeRoomCode: '',
      activeSlot: '' as const,
      savedRoomIds: [] as string[],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, initial);
    return {
      uid: user.uid,
      displayName: initial.displayName,
      activeRoomId: '',
      activeRoomCode: '',
      activeSlot: '',
      savedRoomIds: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setUserActiveRoom(
  uid: string,
  room: { roomId: string; roomCode: string; slot: UserIdentity }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const existingSaved: string[] =
      snap.exists() && Array.isArray(snap.data().savedRoomIds) ? snap.data().savedRoomIds : [];
    const nextSaved = [room.roomId, ...existingSaved.filter((id) => id !== room.roomId)].slice(0, 10);

    if (snap.exists()) {
      await updateDoc(ref, {
        activeRoomId: clampString(room.roomId, 128),
        activeRoomCode: clampString(room.roomCode, 128),
        activeSlot: room.slot,
        savedRoomIds: nextSaved,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        displayName: 'Listener',
        activeRoomId: clampString(room.roomId, 128),
        activeRoomCode: clampString(room.roomCode, 128),
        activeSlot: room.slot,
        savedRoomIds: nextSaved,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Detaches the currently active room shortcut on this account without deleting or disabling the room.
 * The room remains in savedRoomIds and in Firestore so either partner can rejoin in 1 tap anytime.
 */
export async function clearUserActiveRoom(uid: string): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      activeRoomId: '',
      activeRoomCode: '',
      activeSlot: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ========================
// PERMANENT ROOMS
// ========================

export async function getPermanentRoom(roomId: string): Promise<PermanentRoomDoc | null> {
  const path = `rooms/${roomId}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', roomId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      roomId: String(d.roomId || snap.id),
      ownerUid: String(d.ownerUid || ''),
      codeHash: String(d.codeHash || ''),
      joinProofHash: String(d.joinProofHash || ''),
      roomCode: String(d.roomCode || ''),
      memberUids: Array.isArray(d.memberUids) ? d.memberUids.map(String) : [],
      sakshamUid: String(d.sakshamUid || ''),
      herUid: String(d.herUid || ''),
      listenerNames: {
        SAKSHAM: String(d.listenerNames?.SAKSHAM || 'Him'),
        HER: String(d.listenerNames?.HER || 'Her'),
      },
      spotifyEnabled: Boolean(d.spotifyEnabled),
      playbackMode: {
        shuffle: Boolean(d.playbackMode?.shuffle),
        repeat:
          d.playbackMode?.repeat === 'all' || d.playbackMode?.repeat === 'one'
            ? d.playbackMode.repeat
            : 'off',
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listMySavedRooms(uid: string): Promise<PermanentRoomDoc[]> {
  const path = 'rooms';
  try {
    const q = query(
      collection(db, 'rooms'),
      where('memberUids', 'array-contains', uid),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const room: PermanentRoomDoc = {
        roomId: String(d.roomId || docSnap.id),
        ownerUid: String(d.ownerUid || ''),
        codeHash: String(d.codeHash || ''),
        joinProofHash: String(d.joinProofHash || ''),
        roomCode: String(d.roomCode || ''),
        memberUids: Array.isArray(d.memberUids) ? d.memberUids.map(String) : [],
        sakshamUid: String(d.sakshamUid || ''),
        herUid: String(d.herUid || ''),
        listenerNames: {
          SAKSHAM: String(d.listenerNames?.SAKSHAM || 'Him'),
          HER: String(d.listenerNames?.HER || 'Her'),
        },
        spotifyEnabled: Boolean(d.spotifyEnabled),
        playbackMode: {
          shuffle: Boolean(d.playbackMode?.shuffle),
          repeat:
            d.playbackMode?.repeat === 'all' || d.playbackMode?.repeat === 'one'
              ? d.playbackMode.repeat
              : 'off',
        },
      };
      room.mySlot = resolveMemberSlot(room, uid);
      return room;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPermanentRoom(params: {
  user: User;
  slot: UserIdentity;
  roomCode: string;
  spotifyEnabled?: boolean;
}): Promise<PermanentRoomDoc> {
  const { user, slot, spotifyEnabled = true } = params;
  const cleanCode = clampString(params.roomCode.trim(), 128);
  const codeHash = await sha256Hex(cleanCode);

  // Check collision on roomCodes/{codeHash}
  const codeRef = doc(db, 'roomCodes', codeHash);
  try {
    const existingCode = await getDoc(codeRef);
    if (existingCode.exists()) {
      throw new Error('That room code is already in use. Choose another code.');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already in use')) throw error;
    handleFirestoreError(error, OperationType.GET, `roomCodes/${codeHash}`);
  }

  const roomId = generateFirestoreSafeId('room');
  const roomRef = doc(db, 'rooms', roomId);

  const roomPayload = {
    roomId,
    ownerUid: user.uid,
    codeHash,
    joinProofHash: '',
    roomCode: cleanCode,
    memberUids: [user.uid],
    sakshamUid: slot === 'SAKSHAM' ? user.uid : '',
    herUid: slot === 'HER' ? user.uid : '',
    listenerNames: { SAKSHAM: 'Him', HER: 'Her' },
    spotifyEnabled,
    playbackMode: { shuffle: false, repeat: 'off' as const },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(roomRef, roomPayload);
  batch.set(codeRef, {
    roomId,
    ownerUid: user.uid,
    creatorSlot: slot,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}`);
  }

  await setUserActiveRoom(user.uid, { roomId, roomCode: cleanCode, slot });

  return {
    ...roomPayload,
    mySlot: slot,
  };
}

export async function joinPermanentRoomByCode(params: {
  user: User;
  roomCode: string;
}): Promise<{ room: PermanentRoomDoc; slot: UserIdentity }> {
  const { user } = params;
  const cleanCode = clampString(params.roomCode.trim(), 128);
  const codeHash = await sha256Hex(cleanCode);

  let codeSnap;
  try {
    codeSnap = await getDoc(doc(db, 'roomCodes', codeHash));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `roomCodes/${codeHash}`);
  }

  if (!codeSnap.exists()) {
    throw new Error('Room code not found. Check spelling and try again.');
  }

  const idx = codeSnap.data();
  const roomId = String(idx.roomId || '');
  const ownerUid = String(idx.ownerUid || '');
  const creatorSlot: UserIdentity = idx.creatorSlot === 'HER' ? 'HER' : 'SAKSHAM';

  // Case 1: User is already a member of this permanent room (e.g. rejoining after leaving or switching devices)
  try {
    const existingRoom = await getDoc(doc(db, 'rooms', roomId));
    if (existingRoom.exists()) {
      const d = existingRoom.data();
      const memberUids: string[] = Array.isArray(d.memberUids) ? d.memberUids.map(String) : [];
      if (memberUids.includes(user.uid)) {
        const room: PermanentRoomDoc = {
          roomId,
          ownerUid: String(d.ownerUid || ownerUid),
          codeHash: String(d.codeHash || codeHash),
          joinProofHash: String(d.joinProofHash || ''),
          roomCode: String(d.roomCode || cleanCode),
          memberUids,
          sakshamUid: String(d.sakshamUid || ''),
          herUid: String(d.herUid || ''),
          listenerNames: {
            SAKSHAM: String(d.listenerNames?.SAKSHAM || 'Him'),
            HER: String(d.listenerNames?.HER || 'Her'),
          },
          spotifyEnabled: Boolean(d.spotifyEnabled),
          playbackMode: {
            shuffle: Boolean(d.playbackMode?.shuffle),
            repeat:
              d.playbackMode?.repeat === 'all' || d.playbackMode?.repeat === 'one'
                ? d.playbackMode.repeat
                : 'off',
          },
        };
        const slot = resolveMemberSlot(room, user.uid);
        room.mySlot = slot;
        await setUserActiveRoom(user.uid, { roomId, roomCode: room.roomCode, slot });
        return { room, slot };
      }
    }
  } catch {
    // Expected PERMISSION_DENIED on GET when partner has not yet joined rooms/{roomId}.
    // Proceed to Action 1 cryptographic join below.
  }

  // Case 2: Partner claiming the open second seat with cryptographic joinProofHash
  const partnerSlot: UserIdentity = creatorSlot === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const roomRef = doc(db, 'rooms', roomId);
  try {
    await updateDoc(roomRef, {
      memberUids: [ownerUid, user.uid],
      ...(partnerSlot === 'SAKSHAM' ? { sakshamUid: user.uid } : { herUid: user.uid }),
      joinProofHash: codeHash,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      throw new Error('This room already has both seats paired to Google accounts.');
    }
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
  }

  const joinedRoom = await getPermanentRoom(roomId);
  if (!joinedRoom) {
    throw new Error('Could not load room after joining.');
  }
  joinedRoom.mySlot = partnerSlot;
  await setUserActiveRoom(user.uid, { roomId, roomCode: joinedRoom.roomCode, slot: partnerSlot });
  return { room: joinedRoom, slot: partnerSlot };
}

export async function updatePermanentRoomSettings(
  roomId: string,
  patch: {
    listenerNames?: { SAKSHAM: string; HER: string };
    spotifyEnabled?: boolean;
    playbackMode?: { shuffle: boolean; repeat: 'off' | 'all' | 'one' };
  }
): Promise<void> {
  const path = `rooms/${roomId}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.listenerNames) {
    cleanPatch.listenerNames = {
      SAKSHAM: clampString(patch.listenerNames.SAKSHAM.trim() || 'Him', 32),
      HER: clampString(patch.listenerNames.HER.trim() || 'Her', 32),
    };
  }
  if (typeof patch.spotifyEnabled === 'boolean') {
    cleanPatch.spotifyEnabled = patch.spotifyEnabled;
  }
  if (patch.playbackMode) {
    cleanPatch.playbackMode = {
      shuffle: Boolean(patch.playbackMode.shuffle),
      repeat:
        patch.playbackMode.repeat === 'all' || patch.playbackMode.repeat === 'one'
          ? patch.playbackMode.repeat
          : 'off',
    };
  }
  try {
    await updateDoc(doc(db, 'rooms', roomId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rotatePermanentRoomCode(
  room: PermanentRoomDoc,
  newRoomCode: string,
  uid: string
): Promise<{ codeHash: string; roomCode: string }> {
  const cleanCode = clampString(newRoomCode.trim(), 128);
  const newHash = await sha256Hex(cleanCode);
  const creatorSlot: UserIdentity = room.sakshamUid === room.ownerUid ? 'SAKSHAM' : 'HER';

  const batch = writeBatch(db);
  batch.set(doc(db, 'roomCodes', newHash), {
    roomId: room.roomId,
    ownerUid: room.ownerUid,
    creatorSlot,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', room.roomId), {
    codeHash: newHash,
    joinProofHash: room.memberUids.length >= 2 ? newHash : '',
    roomCode: cleanCode,
    updatedAt: serverTimestamp(),
  });
  if (room.codeHash && room.codeHash !== newHash) {
    batch.delete(doc(db, 'roomCodes', room.codeHash));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.roomId}`);
  }

  const slot = resolveMemberSlot(room, uid);
  await setUserActiveRoom(uid, { roomId: room.roomId, roomCode: cleanCode, slot });
  return { codeHash: newHash, roomCode: cleanCode };
}

export async function deletePermanentRoom(roomId: string, uid: string): Promise<void> {
  const room = await getPermanentRoom(roomId);
  if (!room) return;
  try {
    // Delete subcollection items cleanly in small batches
    const subcollections = ['notes', 'strokes', 'addedTracks', 'likes'];
    for (const sub of subcollections) {
      const snap = await getDocs(query(collection(db, 'rooms', roomId, sub), limit(200)));
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
    }
    const vnSnap = await getDocs(query(collection(db, 'rooms', roomId, 'voiceNotes'), limit(100)));
    for (const vnDoc of vnSnap.docs) {
      await deleteRoomVoiceNote(roomId, vnDoc.id);
    }
    if (room.codeHash) {
      await deleteDoc(doc(db, 'roomCodes', room.codeHash)).catch(() => {});
    }
    await deleteDoc(doc(db, 'rooms', roomId));
    await clearUserActiveRoom(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}`);
  }
}

// ========================
// EXPRESS WEBSOCKET SYNC BRIDGE
// ========================

export async function connectRoomSyncBridge(params: {
  roomId: string;
  roomCode: string;
  slot: UserIdentity;
  listenerNames?: { SAKSHAM: string; HER: string };
  spotifyEnabled?: boolean;
}): Promise<{
  ok: boolean;
  roomId: string;
  slot: UserIdentity;
  deviceId: string;
  spotifyEnabled: boolean;
  listenerNames?: { SAKSHAM: string; HER: string };
  error?: string;
}> {
  let firebaseIdToken: string | undefined;
  try {
    firebaseIdToken = await auth.currentUser?.getIdToken();
  } catch {
    firebaseIdToken = undefined;
  }

  const { ok, data, error } = await apiJson('/api/rooms/sync-bridge', {
    method: 'POST',
    body: JSON.stringify({
      roomId: params.roomId,
      roomCode: params.roomCode,
      slot: params.slot,
      listenerNames: params.listenerNames,
      spotifyEnabled: params.spotifyEnabled,
      ...(firebaseIdToken ? { firebaseIdToken } : {}),
    }),
  });

  if (ok && data?.success) {
    if (data.sessionToken) {
      setInMemorySessionToken(data.sessionToken);
    }
    return {
      ok: true,
      roomId: data.roomId || params.roomId,
      slot: data.slot || params.slot,
      deviceId: data.deviceId || 'dev_cloud',
      spotifyEnabled: Boolean(data.spotifyEnabled),
      listenerNames: data.listenerNames || params.listenerNames,
    };
  }

  return {
    ok: false,
    roomId: params.roomId,
    slot: params.slot,
    deviceId: '',
    spotifyEnabled: Boolean(params.spotifyEnabled),
    listenerNames: params.listenerNames,
    error: error || data?.error || 'Could not establish live sync bridge',
  };
}

// ========================
// SHARED NOTES (PERMANENT)
// ========================

export async function loadRoomNotes(roomId: string): Promise<SharedNote[]> {
  const path = `rooms/${roomId}/notes`;
  try {
    const q = query(collection(db, 'rooms', roomId, 'notes'), orderBy('clientTimestamp', 'asc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const text = String(d.text || '');
      const trackTitleRaw = d.trackTitle ? String(d.trackTitle) : '';
      let dedicatedTrack: SharedNote['dedicatedTrack'];
      if (trackTitleRaw) {
        const parts = trackTitleRaw.split(' — ');
        dedicatedTrack = {
          id: `note-track-${docSnap.id}`,
          title: parts[0] || trackTitleRaw,
          artist: parts[1] || '',
        };
      }
      return {
        id: String(d.id || docSnap.id),
        author: d.author === 'HER' ? 'HER' : 'SAKSHAM',
        text,
        wordCount: countWords(text),
        createdAt: Number(d.clientTimestamp || Date.now()),
        ...(dedicatedTrack ? { dedicatedTrack } : {}),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoomNote(
  roomId: string,
  uid: string,
  note: SharedNote
): Promise<void> {
  const noteId = sanitizeDocId(note.id || generateFirestoreSafeId('note'));
  const path = `rooms/${roomId}/notes/${noteId}`;
  const trackLabel = note.dedicatedTrack
    ? note.dedicatedTrack.artist
      ? `${note.dedicatedTrack.title} — ${note.dedicatedTrack.artist}`
      : note.dedicatedTrack.title
    : '';
  try {
    await setDoc(doc(db, 'rooms', roomId, 'notes', noteId), {
      id: noteId,
      author: note.author,
      authorUid: uid,
      text: clampString(note.text.trim(), 2500),
      trackTitle: clampString(trackLabel, 180),
      clientTimestamp: Math.floor(note.createdAt || Date.now()),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteRoomNote(roomId: string, noteId: string): Promise<void> {
  const safeId = sanitizeDocId(noteId);
  const path = `rooms/${roomId}/notes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'notes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearRoomNotes(roomId: string): Promise<void> {
  const path = `rooms/${roomId}/notes`;
  try {
    const snap = await getDocs(query(collection(db, 'rooms', roomId, 'notes'), limit(200)));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ========================
// CANVAS STROKES (PERMANENT)
// ========================

export async function loadRoomStrokes(roomId: string): Promise<DrawingStroke[]> {
  const path = `rooms/${roomId}/strokes`;
  try {
    const q = query(collection(db, 'rooms', roomId, 'strokes'), orderBy('clientTimestamp', 'asc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.id || docSnap.id),
        author: d.author === 'HER' ? 'HER' : 'SAKSHAM',
        color: String(d.color || '#ffffff'),
        width: Number(d.width || 4),
        points: Array.isArray(d.points) ? d.points : [],
        timestamp: Number(d.clientTimestamp || Date.now()),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoomStroke(
  roomId: string,
  uid: string,
  stroke: DrawingStroke
): Promise<void> {
  const strokeId = sanitizeDocId(stroke.id || generateFirestoreSafeId('stroke'));
  const path = `rooms/${roomId}/strokes/${strokeId}`;
  const trimmedPoints = (stroke.points || []).slice(0, 500).map((p) => ({
    x: Number(p.x),
    y: Number(p.y),
  }));
  if (trimmedPoints.length === 0) return;

  try {
    await setDoc(doc(db, 'rooms', roomId, 'strokes', strokeId), {
      id: strokeId,
      author: stroke.author,
      authorUid: uid,
      color: clampString(stroke.color || '#ffffff', 32),
      width: Math.max(1, Math.min(40, Number(stroke.width || 4))),
      points: trimmedPoints,
      clientTimestamp: Math.floor(stroke.timestamp || Date.now()),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteRoomStroke(roomId: string, strokeId: string): Promise<void> {
  const safeId = sanitizeDocId(strokeId);
  const path = `rooms/${roomId}/strokes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'strokes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearRoomStrokes(roomId: string): Promise<void> {
  const path = `rooms/${roomId}/strokes`;
  try {
    const snap = await getDocs(query(collection(db, 'rooms', roomId, 'strokes'), limit(300)));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ========================
// ADDED TRACKS (PERMANENT)
// ========================

export async function loadRoomAddedTracks(roomId: string): Promise<RoomAddedTrack[]> {
  const path = `rooms/${roomId}/addedTracks`;
  try {
    const q = query(collection(db, 'rooms', roomId, 'addedTracks'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.trackKey),
        trackKey: String(d.trackKey),
        provider: d.provider === 'url' ? 'url' : 'jiosaavn',
        externalId: d.externalId ? String(d.externalId) : null,
        title: String(d.title || 'Untitled'),
        artist: String(d.artist || 'Unknown'),
        durationMs: Number(d.durationMs || 180000),
        albumArtUrl: String(d.albumArtUrl || ''),
        sourceType: 'stream' as const,
        audioUrl: String(d.audioUrl || ''),
        genre: String(d.genre || 'Added'),
        isAdded: true as const,
        addedBy: d.addedBy === 'HER' ? 'HER' : 'SAKSHAM',
        addedAt: Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoomAddedTrack(
  roomId: string,
  uid: string,
  track: RoomAddedTrack
): Promise<void> {
  const docId = sanitizeDocId(track.trackKey);
  const path = `rooms/${roomId}/addedTracks/${docId}`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'addedTracks', docId), {
      trackKey: clampString(track.trackKey, 180),
      provider: track.provider === 'url' ? 'url' : 'jiosaavn',
      externalId: clampString(track.externalId || '', 128),
      title: clampString(track.title || 'Untitled', 200),
      artist: clampString(track.artist || 'Unknown', 200),
      durationMs: Math.max(0, Math.min(86400000, Math.floor(track.durationMs || 180000))),
      albumArtUrl: clampString(track.albumArtUrl || '', 1024),
      audioUrl: clampString(track.audioUrl || '', 2048),
      genre: clampString(track.genre || 'Added', 64),
      addedBy: track.addedBy,
      authorUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteRoomAddedTrack(roomId: string, trackKey: string): Promise<void> {
  const docId = sanitizeDocId(trackKey);
  const path = `rooms/${roomId}/addedTracks/${docId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'addedTracks', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ========================
// LIKES (PERMANENT)
// ========================

export function buildLikesStateFromRows(rows: RoomLikeRecord[]): RoomLikesState {
  const bySlot: Record<UserIdentity, RoomLikeRecord[]> = { SAKSHAM: [], HER: [] };
  const mapByTrack = new Map<string, RoomMutualLike>();

  for (const row of rows) {
    bySlot[row.slot].push(row);
    const existing = mapByTrack.get(row.trackKey);
    if (existing) {
      if (!existing.likedBy.includes(row.slot)) existing.likedBy.push(row.slot);
      existing.latestLikedAt = Math.max(existing.latestLikedAt, row.likedAt);
    } else {
      mapByTrack.set(row.trackKey, {
        trackKey: row.trackKey,
        title: row.title,
        artist: row.artist,
        durationMs: row.durationMs,
        albumArtUrl: row.albumArtUrl,
        likedBy: [row.slot],
        latestLikedAt: row.likedAt,
      });
    }
  }

  const both = Array.from(mapByTrack.values())
    .filter((e) => e.likedBy.includes('SAKSHAM') && e.likedBy.includes('HER'))
    .sort((a, b) => b.latestLikedAt - a.latestLikedAt);

  return { likes: rows, bySlot, both };
}

export async function loadRoomLikes(roomId: string): Promise<RoomLikesState> {
  const path = `rooms/${roomId}/likes`;
  try {
    const snap = await getDocs(query(collection(db, 'rooms', roomId, 'likes'), limit(300)));
    const rows: RoomLikeRecord[] = snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          roomId,
          slot: (d.slot === 'HER' ? 'HER' : 'SAKSHAM') as UserIdentity,
          trackKey: String(d.trackKey || ''),
          title: String(d.title || ''),
          artist: String(d.artist || ''),
          durationMs: Number(d.durationMs || 180000),
          albumArtUrl: String(d.albumArtUrl || ''),
          likedAt: Number(d.likedAt || Date.now()),
        };
      })
      .sort((a, b) => b.likedAt - a.likedAt);
    return buildLikesStateFromRows(rows);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoomLike(
  roomId: string,
  uid: string,
  slot: UserIdentity,
  track: TrackMetadata,
  trackKey: string
): Promise<void> {
  const docId = sanitizeDocId(`${slot}_${trackKey}`);
  const path = `rooms/${roomId}/likes/${docId}`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'likes', docId), {
      slot,
      authorUid: uid,
      trackKey: clampString(trackKey, 180),
      title: clampString(track.title || 'Untitled', 200),
      artist: clampString(track.artist || 'Unknown', 200),
      durationMs: Math.max(0, Math.min(86400000, Math.floor(track.durationMs || 180000))),
      albumArtUrl: clampString(track.albumArtUrl || '', 1024),
      likedAt: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteRoomLike(
  roomId: string,
  slot: UserIdentity,
  trackKey: string
): Promise<void> {
  const docId = sanitizeDocId(`${slot}_${trackKey}`);
  const path = `rooms/${roomId}/likes/${docId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'likes', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ========================
// VOICE NOTES (PERMANENT CHUNKED AUDIO)
// ========================

export async function loadRoomVoiceNotes(roomId: string): Promise<{
  voiceNotes: RoomVoiceNoteItem[];
  storageUsedBytes: number;
}> {
  const path = `rooms/${roomId}/voiceNotes`;
  try {
    const q = query(
      collection(db, 'rooms', roomId, 'voiceNotes'),
      orderBy('createdAtMs', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    let totalBytes = 0;
    const voiceNotes: RoomVoiceNoteItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const id = String(d.id || docSnap.id);
      const trackKey = String(d.trackKey || `voice:${id}`);
      const title = String(d.title || 'Voice Note');
      const credit = String(d.credit || 'Voice Note');
      const uploadedBy: UserIdentity = d.uploadedBy === 'HER' ? 'HER' : 'SAKSHAM';
      const durationMs = Number(d.durationMs || 1000);
      const audioSizeBytes = Number(d.audioSizeBytes || 0);
      const coverDataUrl = String(d.coverDataUrl || '');
      const createdAt = Number(d.createdAtMs || Date.now());
      totalBytes += audioSizeBytes;

      const cachedAudioUrl = voiceAudioUrlCache.get(`${roomId}:${id}`) || `firestore-voice://${roomId}/${id}`;

      const track: TrackMetadata = {
        id: trackKey,
        trackKey,
        title,
        artist: credit,
        durationMs,
        albumArtUrl: coverDataUrl || '',
        sourceType: 'voice',
        audioUrl: cachedAudioUrl,
        genre: 'Voice Note',
        isVoiceNote: true,
        voiceNoteId: id,
      };

      return {
        id,
        trackKey,
        title,
        credit,
        creditMode:
          d.creditMode === 'HER' || d.creditMode === 'BOTH' || d.creditMode === 'CUSTOM'
            ? d.creditMode
            : 'SAKSHAM',
        uploadedBy,
        durationMs,
        audioSizeBytes,
        coverSizeBytes: coverDataUrl.length,
        transcoded: false,
        createdAt,
        audioUrl: cachedAudioUrl,
        albumArtUrl: coverDataUrl || undefined,
        track,
      };
    });

    return { voiceNotes, storageUsedBytes: totalBytes };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveRoomVoiceNote(params: {
  roomId: string;
  uid: string;
  uploadedBy: UserIdentity;
  title: string;
  credit: string;
  creditMode: 'SAKSHAM' | 'HER' | 'BOTH' | 'CUSTOM';
  durationMs: number;
  audioBlob: Blob;
  coverBlob: Blob | null;
  onProgress?: (pct: number) => void;
}): Promise<RoomVoiceNoteItem> {
  const {
    roomId,
    uid,
    uploadedBy,
    title,
    credit,
    creditMode,
    durationMs,
    audioBlob,
    coverBlob,
    onProgress,
  } = params;

  if (audioBlob.size <= 0) {
    throw new Error('Recorded audio is empty.');
  }
  if (audioBlob.size > MAX_VOICE_AUDIO_BYTES) {
    throw new Error('Voice note is larger than 5 MB. Try a shorter clip or compressed M4A/MP3.');
  }

  const audioBuffer = new Uint8Array(await audioBlob.arrayBuffer());
  const chunkCount = Math.ceil(audioBuffer.byteLength / VOICE_CHUNK_RAW_BYTES);
  if (chunkCount > MAX_VOICE_CHUNKS) {
    throw new Error('Voice note exceeds the maximum cloud storage size (5 MB per clip).');
  }

  onProgress?.(12);
  const coverDataUrl = await compressCoverToDataUrl(coverBlob);
  onProgress?.(22);

  const voiceNoteId = generateFirestoreSafeId('vn');
  const trackKey = `voice:${voiceNoteId}`;
  const audioMimeType = clampString(audioBlob.type || 'audio/mp4', 80);
  const createdAtMs = Date.now();
  const safeDurationMs = Math.max(500, Math.min(360000, Math.floor(durationMs || 1000)));

  const metaRef = doc(db, 'rooms', roomId, 'voiceNotes', voiceNoteId);
  const metaPayload = {
    id: voiceNoteId,
    trackKey,
    title: clampString(title.trim() || 'Voice Note', 120),
    credit: clampString(credit.trim() || 'Voice Note', 100),
    creditMode,
    uploadedBy,
    authorUid: uid,
    durationMs: safeDurationMs,
    audioMimeType,
    audioSizeBytes: audioBuffer.byteLength,
    chunkCount,
    coverDataUrl,
    createdAtMs,
    createdAt: serverTimestamp(),
  };

  // Write metadata + first chunk atomically so existsAfter() passes immediately
  const firstBatch = writeBatch(db);
  firstBatch.set(metaRef, metaPayload);

  const firstSlice = audioBuffer.subarray(0, Math.min(VOICE_CHUNK_RAW_BYTES, audioBuffer.byteLength));
  firstBatch.set(doc(db, 'rooms', roomId, 'voiceNotes', voiceNoteId, 'chunks', 'chunk_0'), {
    index: 0,
    authorUid: uid,
    data: arrayBufferToBase64(firstSlice),
    createdAt: serverTimestamp(),
  });

  try {
    await firstBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}/voiceNotes/${voiceNoteId}`);
  }
  onProgress?.(Math.round(25 + (1 / chunkCount) * 70));

  // Write remaining chunks sequentially (keeps memory & Firestore batch payloads tiny)
  for (let i = 1; i < chunkCount; i++) {
    const start = i * VOICE_CHUNK_RAW_BYTES;
    const end = Math.min(start + VOICE_CHUNK_RAW_BYTES, audioBuffer.byteLength);
    const slice = audioBuffer.subarray(start, end);
    const chunkPath = `rooms/${roomId}/voiceNotes/${voiceNoteId}/chunks/chunk_${i}`;
    try {
      await setDoc(doc(db, 'rooms', roomId, 'voiceNotes', voiceNoteId, 'chunks', `chunk_${i}`), {
        index: i,
        authorUid: uid,
        data: arrayBufferToBase64(slice),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, chunkPath);
    }
    onProgress?.(Math.round(25 + ((i + 1) / chunkCount) * 70));
  }

  // Cache local playable Blob URL immediately for instant playback without re-downloading
  const playableUrl = URL.createObjectURL(new Blob([audioBuffer], { type: audioMimeType }));
  voiceAudioUrlCache.set(`${roomId}:${voiceNoteId}`, playableUrl);
  onProgress?.(100);

  const track: TrackMetadata = {
    id: trackKey,
    trackKey,
    title: metaPayload.title,
    artist: metaPayload.credit,
    durationMs: safeDurationMs,
    albumArtUrl: coverDataUrl,
    sourceType: 'voice',
    audioUrl: playableUrl,
    genre: 'Voice Note',
    isVoiceNote: true,
    voiceNoteId,
  };

  return {
    id: voiceNoteId,
    trackKey,
    title: metaPayload.title,
    credit: metaPayload.credit,
    creditMode,
    uploadedBy,
    durationMs: safeDurationMs,
    audioSizeBytes: audioBuffer.byteLength,
    coverSizeBytes: coverDataUrl.length,
    transcoded: false,
    createdAt: createdAtMs,
    audioUrl: playableUrl,
    albumArtUrl: coverDataUrl || undefined,
    track,
  };
}

export async function resolveVoiceNoteAudioUrl(
  roomId: string,
  voiceNoteId: string
): Promise<string | null> {
  const cacheKey = `${roomId}:${voiceNoteId}`;
  const cached = voiceAudioUrlCache.get(cacheKey);
  if (cached) return cached;

  const inflight = voiceAudioInflight.get(cacheKey);
  if (inflight) return inflight;

  const loader = (async (): Promise<string | null> => {
    const metaPath = `rooms/${roomId}/voiceNotes/${voiceNoteId}`;
    const chunksPath = `${metaPath}/chunks`;
    try {
      const [metaSnap, chunksSnap] = await Promise.all([
        getDoc(doc(db, 'rooms', roomId, 'voiceNotes', voiceNoteId)),
        getDocs(query(collection(db, 'rooms', roomId, 'voiceNotes', voiceNoteId, 'chunks'), limit(20))),
      ]);
      if (!metaSnap.exists() || chunksSnap.empty) return null;

      const mimeType = String(metaSnap.data().audioMimeType || 'audio/mp4');
      const ordered = chunksSnap.docs
        .map((d) => ({
          index: Number(d.data().index ?? 0),
          data: String(d.data().data || ''),
        }))
        .sort((a, b) => a.index - b.index);

      const parts: BlobPart[] = ordered.map((c) => {
        const bytes = base64ToUint8Array(c.data);
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      });
      const blob = new Blob(parts, { type: mimeType });
      const blobUrl = URL.createObjectURL(blob);
      voiceAudioUrlCache.set(cacheKey, blobUrl);
      return blobUrl;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, chunksPath);
    } finally {
      voiceAudioInflight.delete(cacheKey);
    }
  })();

  voiceAudioInflight.set(cacheKey, loader);
  return loader;
}

export async function deleteRoomVoiceNote(roomId: string, voiceNoteId: string): Promise<void> {
  const safeId = sanitizeDocId(voiceNoteId);
  const path = `rooms/${roomId}/voiceNotes/${safeId}`;
  try {
    const chunksSnap = await getDocs(
      query(collection(db, 'rooms', roomId, 'voiceNotes', safeId, 'chunks'), limit(25))
    );
    const batch = writeBatch(db);
    chunksSnap.docs.forEach((c) => batch.delete(c.ref));
    batch.delete(doc(db, 'rooms', roomId, 'voiceNotes', safeId));
    await batch.commit();

    const cacheKey = `${roomId}:${safeId}`;
    const existingUrl = voiceAudioUrlCache.get(cacheKey);
    if (existingUrl) {
      URL.revokeObjectURL(existingUrl);
      voiceAudioUrlCache.delete(cacheKey);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
