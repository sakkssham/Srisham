/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TrackMetadata } from './session-state.js';

export interface CuratedTrack extends TrackMetadata {
  genre: string;
  description: string;
  audioUrl: string;
  lyrics?: string[];
}

export const CURATED_MUSIC_LIBRARY: CuratedTrack[] = [
  {
    id: 'lofi-midnight-drift',
    title: 'Midnight City Lights',
    artist: 'Saksham & Her Chill Beats',
    durationMs: 142000, // 2:22
    sourceType: 'stream',
    audioUrl: 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3?filename=lofi-study-112191.mp3',
    albumArtUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
    genre: 'Lo-Fi Chill',
    description: 'Warm tape hum, gentle vinyl crackle, and soft piano chords for late-night listening.',
    lyrics: [
      'Soft neon lights glowing through the window...',
      'Two phones connected across different cities...',
      'Same second, same heartbeat in the dark...',
      'Miles disappear when the music plays...',
    ],
  },
  {
    id: 'acoustic-sunset-memories',
    title: 'Sunset Coffee & You',
    artist: 'Velvet Strings & Acoustic',
    durationMs: 128000, // 2:08
    sourceType: 'stream',
    audioUrl: 'https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8c8a73467.mp3?filename=warm-acoustic-guitar-7130.mp3',
    albumArtUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80',
    genre: 'Acoustic / Warm',
    description: 'Gentle fingerpicked acoustic guitar with warm melodic vibes.',
    lyrics: [
      'Morning breeze and coffee in the cup...',
      'Wishing you were right here on the other side...',
      'Every strum keeping us in step...',
    ],
  },
  {
    id: 'synthwave-neon-highway',
    title: 'Cyber Highway 1989',
    artist: 'Retro Horizon',
    durationMs: 165000, // 2:45
    sourceType: 'stream',
    audioUrl: 'https://cdn.pixabay.com/download/audio/2022/10/14/audio_9939f792cb.mp3?filename=synthwave-80s-110045.mp3',
    albumArtUrl: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=600&auto=format&fit=crop&q=80',
    genre: 'Synthwave',
    description: 'Analog synthesizers, rolling 80s basslines, and retro-futuristic energy.',
    lyrics: [
      'Driving fast through the violet night...',
      'Signals bouncing off the satellite dish...',
      'Two frequencies aligning on the grid...',
    ],
  },
  {
    id: 'rainy-day-dreaming',
    title: 'Raindrops on My Screen',
    artist: 'Lofi Bedroom Collective',
    durationMs: 135000, // 2:15
    sourceType: 'stream',
    audioUrl: 'https://cdn.pixabay.com/download/audio/2022/01/18/audio_d0a13f69d2.mp3?filename=chill-abstract-intention-12099.mp3',
    albumArtUrl: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80',
    genre: 'Ambient Lo-Fi',
    description: 'Rainy window ambience, Rhodes piano, and mellow kick drum.',
    lyrics: [
      'Rain falling outside in Delhi...',
      'Clouds drifting over your balcony...',
      'Listening together across the distance...',
    ],
  },
  {
    id: 'test-tone-60s',
    title: 'Calibrated Beat Pulse (60s)',
    artist: 'SyncTwo Audio Calibration',
    durationMs: 60000,
    sourceType: 'test',
    audioUrl: '/api/test-tone.wav',
    albumArtUrl: '',
    genre: 'Precision Calibration',
    description: 'Precision metronome with 1.0s clicks and 5.0s frequency markers for verifying ear sync.',
    lyrics: [
      'Precision calibration tone...',
      'Distinct 1200 Hz click every 1.0 second...',
      'Accented 1800 Hz marker every 5.0 seconds...',
    ],
  },
];
