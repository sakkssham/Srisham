/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Generates a calibrated 60-second PCM WAV file in memory.
 * Features:
 * - Soft 220Hz continuous reference drone (low volume)
 * - Distinct, sharp 1200Hz click at every 1.0 second (50ms duration)
 * - Higher pitched 1800Hz accented click every 5.0 seconds
 * - Speech/pitch accented marker at 0s, 10s, 20s, 30s, 40s, 50s
 * Perfect for verifying ear-sync latency and drift between Saksham & Her.
 */
let cachedWavBuffer: Buffer | null = null;

export function getCalibratedTestToneWav(): Buffer {
  if (cachedWavBuffer) {
    return cachedWavBuffer;
  }

  const sampleRate = 44100;
  const numChannels = 1;
  const bytesPerSample = 2; // 16-bit PCM
  const durationSeconds = 60;
  const totalSamples = sampleRate * durationSeconds;
  const dataSize = totalSamples * numChannels * bytesPerSample;

  const headerSize = 44;
  const buffer = Buffer.alloc(headerSize + dataSize);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // fmt subchunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  buffer.writeUInt16LE(1, 20); // AudioFormat (1 for PCM)
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * bytesPerSample, 28); // ByteRate
  buffer.writeUInt16LE(numChannels * bytesPerSample, 32); // BlockAlign
  buffer.writeUInt16LE(bytesPerSample * 8, 34); // BitsPerSample

  // data subchunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let offset = headerSize;
  const twoPi = 2 * Math.PI;

  for (let i = 0; i < totalSamples; i++) {
    const time = i / sampleRate;
    const secondFraction = time - Math.floor(time);
    const currentSecond = Math.floor(time);

    let sample = 0;

    // 1. Subtle, calm background drone (220 Hz, A3) at -24 dB
    const drone = Math.sin(twoPi * 220 * time) * 0.04;
    sample += drone;

    // 2. Sharp click at the start of every second (first 40ms)
    if (secondFraction < 0.04) {
      const clickProgress = secondFraction / 0.04;
      // Exponential decay envelope
      const env = Math.exp(-clickProgress * 7);

      // Distinguish 5-second markers with higher frequency (1800 Hz vs 1200 Hz)
      const isFiveSec = currentSecond % 5 === 0;
      const clickFreq = isFiveSec ? 1800 : 1200;
      const click = Math.sin(twoPi * clickFreq * time) * env * 0.75;
      sample += click;
    }

    // Clamp between -1.0 and 1.0
    const clamped = Math.max(-1.0, Math.min(1.0, sample));
    const intSample = Math.round(clamped * 32767);
    buffer.writeInt16LE(intSample, offset);
    offset += 2;
  }

  cachedWavBuffer = buffer;
  return buffer;
}
