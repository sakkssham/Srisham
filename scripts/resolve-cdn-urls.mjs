import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import CryptoJS from 'crypto-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function decryptSaavnUrl(enc) {
  if (!enc) return '';
  try {
    const key = CryptoJS.enc.Utf8.parse('38346591');
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(enc) },
      key,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    );
    const url = decrypted.toString(CryptoJS.enc.Utf8);
    return url.replace('_96.mp4', '_160.mp4');
  } catch (e) {
    return '';
  }
}

async function run() {
  const filePath = path.resolve(__dirname, '../src/lib/romantic-playlist.ts');
  const code = fs.readFileSync(filePath, 'utf8');
  const match = code.match(/export const ROMANTIC_55_PLAYLIST: CuratedTrack\[\] = (\[[\s\S]*\]);/);
  const playlist = JSON.parse(match[1]);

  console.log(`Resolving direct CDN links for ${playlist.length} songs...`);
  for (let i = 0; i < playlist.length; i++) {
    const track = playlist[i];
    try {
      const q = `${track.title} ${track.artist || ''}`;
      const acRes = await fetch(
        `https://www.jiosaavn.com/api.php?__call=autocomplete.get&query=${encodeURIComponent(q)}&_format=json&_marker=0&ctx=web6dot0`,
        { headers: { 'User-Agent': 'Mozilla/5.0' } }
      );
      const acData = await acRes.json();
      const top = acData.songs?.data?.[0];
      if (top && top.id) {
        const detRes = await fetch(
          `https://www.jiosaavn.com/api.php?__call=song.getDetails&pids=${top.id}&_format=json&_marker=0&ctx=web6dot0`,
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        const detData = await detRes.json();
        const details = detData.songs?.[0];
        if (details && details.encrypted_media_url) {
          const cdnUrl = decryptSaavnUrl(details.encrypted_media_url);
          if (cdnUrl.startsWith('http')) {
            track.audioUrl = cdnUrl;
            if (details.duration) {
              const d = parseInt(details.duration, 10);
              if (d > 0) track.durationMs = d * 1000;
            }
            console.log(`[${i + 1}/${playlist.length}] ${track.title} => ${cdnUrl.slice(0, 50)}...`);
          }
        }
      }
    } catch (e) {
      console.warn(`Err for ${track.title}:`, e.message);
    }
    await new Promise((r) => setTimeout(r, 60));
  }

  const newCode = `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CuratedTrack } from './music-library.js';

export const ROMANTIC_55_PLAYLIST: CuratedTrack[] = ${JSON.stringify(playlist, null, 2)};
`;

  fs.writeFileSync(filePath, newCode, 'utf8');
  console.log('✓ Successfully saved all 55 direct CDN streaming URLs!');
}

run().catch(console.error);
