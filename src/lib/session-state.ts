/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type UserIdentity = 'SAKSHAM' | 'HER';

export interface TrackMetadata {
  id: string;
  trackKey?: string;
  title: string;
  artist: string;
  durationMs: number;
  albumArtUrl?: string;
  sourceType: 'test' | 'spotify' | 'stream' | 'voice';
  audioUrl?: string;
  spotifyUri?: string;
  genre?: string;
  lyrics?: string[];
  isAdded?: boolean;
  isVoiceNote?: boolean;
  voiceNoteId?: string;
}

export interface SessionState {
  choice: {
    SAKSHAM: UserIdentity | null;
    HER: UserIdentity | null;
  };
  controller: UserIdentity | null;
  track: TrackMetadata;
  playing: boolean;
  positionMs: number;
  serverTime: number;
  rev: number;
}

export interface PlaybackMutation {
  type: 'play' | 'pause' | 'seek' | 'change_track';
  positionMs?: number;
  trackKey?: string;
  track?: TrackMetadata;
}

export const DEFAULT_TEST_TRACK: TrackMetadata = {
  id: 'track-sanam-re',
  title: 'Sanam Re',
  artist: 'Arijit Singh, Mithoon',
  durationMs: 308000,
  sourceType: 'stream',
  audioUrl: 'https://aac.saavncdn.com/139/26a640ce1b8ca44d7159c3fdf9b646c2_160.mp4',
  albumArtUrl: '',
  genre: 'Bollywood Romance',
};

export const INITIAL_SESSION_STATE: SessionState = {
  choice: {
    SAKSHAM: null,
    HER: null,
  },
  controller: null,
  track: DEFAULT_TEST_TRACK,
  playing: false,
  positionMs: 0,
  serverTime: Date.now(),
  rev: 1,
};

/**
 * Resolves controller: Active ONLY when both SAKSHAM and HER agree on the exact same person.
 * If either hasn't chosen, or if they choose different people, returns null.
 */
export function resolveController(
  choiceSaksham: UserIdentity | null,
  choiceHer: UserIdentity | null
): UserIdentity | null {
  if (choiceSaksham && choiceHer && choiceSaksham === choiceHer) {
    return choiceSaksham;
  }
  return null;
}

/**
 * Validates whether the given sender is allowed to mutate playback.
 * Both SAKSHAM and HER have full access to play, pause, seek, and pick songs.
 */
export function canMutatePlayback(
  _controller: UserIdentity | null,
  senderIdentity: UserIdentity
): boolean {
  return senderIdentity === 'SAKSHAM' || senderIdentity === 'HER';
}

/**
 * Applies a playback mutation if permitted, advancing revision and updating position and serverTime.
 */
export function applyPlaybackMutation(
  currentState: SessionState,
  mutation: PlaybackMutation,
  senderIdentity: UserIdentity,
  serverNow: number
): { success: boolean; newState: SessionState; error?: string } {
  if (!canMutatePlayback(currentState.controller, senderIdentity)) {
    return {
      success: false,
      newState: currentState,
      error: `Only the active controller (${currentState.controller ?? 'None'}) can mutate playback`,
    };
  }

  // Calculate current effective position if transitioning state
  let newPosition = currentState.positionMs;
  if (currentState.playing) {
    const elapsed = Math.max(0, serverNow - currentState.serverTime);
    newPosition = Math.min(
      currentState.track.durationMs,
      currentState.positionMs + elapsed
    );
  }

  const updatedState: SessionState = {
    ...currentState,
    serverTime: serverNow,
    rev: currentState.rev + 1,
  };

  switch (mutation.type) {
    case 'play':
      updatedState.playing = true;
      updatedState.positionMs = mutation.positionMs !== undefined ? mutation.positionMs : newPosition;
      break;
    case 'pause':
      updatedState.playing = false;
      updatedState.positionMs = mutation.positionMs !== undefined ? mutation.positionMs : newPosition;
      break;
    case 'seek':
      if (mutation.positionMs === undefined) {
        return { success: false, newState: currentState, error: 'Seek requires positionMs' };
      }
      updatedState.positionMs = Math.max(
        0,
        Math.min(mutation.positionMs, currentState.track.durationMs)
      );
      break;
    case 'change_track':
      if (!mutation.track) {
        return { success: false, newState: currentState, error: 'change_track requires track' };
      }
      updatedState.track = mutation.track;
      updatedState.positionMs = 0;
      updatedState.playing = true;
      break;
  }

  return { success: true, newState: updatedState };
}

/**
 * Updates choice for an identity and re-evaluates the active controller.
 */
export function updateChoice(
  currentState: SessionState,
  identity: UserIdentity,
  targetChoice: UserIdentity,
  serverNow: number
): SessionState {
  const newChoices = {
    ...currentState.choice,
    [identity]: targetChoice,
  };
  const newController = resolveController(newChoices.SAKSHAM, newChoices.HER);

  // If controller changed or was revoked, calculate current position
  let currentPos = currentState.positionMs;
  if (currentState.playing) {
    const elapsed = Math.max(0, serverNow - currentState.serverTime);
    currentPos = Math.min(currentState.track.durationMs, currentPos + elapsed);
  }

  return {
    ...currentState,
    choice: newChoices,
    controller: newController,
    positionMs: currentPos,
    serverTime: serverNow,
    rev: currentState.rev + 1,
  };
}
