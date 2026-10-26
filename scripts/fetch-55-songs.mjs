import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tracksDir = path.resolve(__dirname, '../public/tracks');

if (!fs.existsSync(tracksDir)) {
  fs.mkdirSync(tracksDir, { recursive: true });
}

const rawSongs = [
  { id: 'track-01', query: 'Tum Hi Ho', artistHint: 'Arijit Singh, Mithoon', customTitle: 'Tum Hi Ho' },
  { id: 'track-02', query: 'Kaise Hua', artistHint: 'Vishal Mishra, Manoj Muntashir', customTitle: 'Kaise Hua' },
  { id: 'track-03', query: 'O Meri Laila Radio Version', artistHint: 'Joi Barua', customTitle: "O'Meri Laila (Radio Version)" },
  { id: 'track-04', query: 'O Meri Laila Atif Aslam', artistHint: 'Atif Aslam, Jyotica Tangri', customTitle: 'O Meri Laila' },
  { id: 'track-05', query: 'Tum Atif Aslam Laila Majnu', artistHint: 'Atif Aslam', customTitle: 'Tum (Laila Majnu)' },
  { id: 'track-06', query: 'Taarh Taarh', artistHint: 'Watan Sahi, Jasmeen Akhtar, Dr Zeus', customTitle: 'Taarh Taarh' },
  { id: 'track-07', query: 'Chahun Main Ya Naa', artistHint: 'Palak Muchhal, Arijit Singh', customTitle: 'Chahun Main Ya Naa' },
  { id: 'track-08', query: 'Sanam Re', artistHint: 'Mithoon, Arijit Singh', customTitle: 'Sanam Re' },
  { id: 'track-09', query: 'Tere Liye Veer Zaara', artistHint: 'Atif Aslam / Roop Kumar', customTitle: 'Tere Liye' },
  { id: 'track-10', query: 'Pardesiya Param Sundari', artistHint: 'Sachin-Jigar, Sonu Nigam', customTitle: 'Pardesiya (Param Sundari)' },
  { id: 'track-11', query: 'Khwab Iqlipse Nova', artistHint: 'Iqlipse Nova, Aditya A', customTitle: 'Khwab' },
  { id: 'track-12', query: 'Tera Ban Jaunga Kabir Singh', artistHint: 'Akhil Sachdeva, Tulsi Kumar', customTitle: 'Tera Ban Jaunga' },
  { id: 'track-13', query: 'Bekhayali Arijit Singh Version', artistHint: 'Arijit Singh', customTitle: 'Bekhayali' },
  { id: 'track-14', query: 'Tujhe Kitna Chahen Aur Jubin Nautiyal', artistHint: 'Jubin Nautiyal, Mithoon', customTitle: 'Tujhe Kitna Chahen Aur' },
  { id: 'track-15', query: 'Hona Tha Pyar Bol', artistHint: 'Atif Aslam, Hadiqa Kiani', customTitle: 'Hona Tha Pyar' },
  { id: 'track-16', query: 'Haareya Meri Pyaari Bindu', artistHint: 'Arijit Singh, Sachin-Jigar', customTitle: 'Haareya' },
  { id: 'track-17', query: 'Yeh Fitoor Mera Fitoor', artistHint: 'Amit Trivedi, Arijit Singh', customTitle: 'Yeh Fitoor Mera' },
  { id: 'track-18', query: 'Tum Prem Ho Reprise', artistHint: 'Mohit Lalwani, Bharat Kamal', customTitle: 'Tum Prem Ho (Reprise)' },
  { id: 'track-19', query: 'Janam Janam Dilwale', artistHint: 'Pritam, Arijit Singh', customTitle: 'Janam Janam' },
  { id: 'track-20', query: 'Chashni Bharat', artistHint: 'Abhijeet Srivastava, Vishal-Shekhar', customTitle: 'Chashni' },
  { id: 'track-21', query: 'Kaise Ab Kahein Gutar Gu', artistHint: 'Gaurav Chatterji, Aasa Singh', customTitle: 'Kaise Ab Kahein' },
  { id: 'track-22', query: 'Zaroor Aparshakti Khurana', artistHint: 'Aparshakti Khurana, Savi Kahlon', customTitle: 'Zaroor' },
  { id: 'track-23', query: 'Pee Loon Once Upon A Time', artistHint: 'Mohit Chauhan, Pritam', customTitle: 'Pee Loon' },
  { id: 'track-24', query: 'Aashiq Tera Happy Bhag Jayegi', artistHint: 'Sohail Sen, Altamash Faridi', customTitle: 'Aashiq Tera' },
  { id: 'track-25', query: 'Jugraafiya Super 30', artistHint: 'Udit Narayan, Shreya Ghoshal', customTitle: 'Jugraafiya' },
  { id: 'track-26', query: 'Fakira Student Of The Year 2', artistHint: 'Sanam Puri, Neeti Mohan', customTitle: 'Fakira' },
  { id: 'track-27', query: 'Ye Tune Kya Kiya Once Upon A Time', artistHint: 'Javed Bashir, Pritam', customTitle: 'Ye Tune Kya Kiya' },
  { id: 'track-28', query: 'Zehnaseeb Hasee Toh Phasee', artistHint: 'Chinmayi, Shekhar Ravjiani', customTitle: 'Zehnaseeb' },
  { id: 'track-29', query: 'Ishq Di Baajiyaan Soorma', artistHint: 'Diljit Dosanjh, Shankar-Ehsaan-Loy', customTitle: 'Ishq Di Baajiyaan' },
  { id: 'track-30', query: 'Khuda Jaane Bachna Ae Haseeno', artistHint: 'KK, Shilpa Rao', customTitle: 'Khuda Jaane' },
  { id: 'track-31', query: 'Ishq Hai Mismatched', artistHint: 'Anurag Saikia, Romy', customTitle: 'Ishq Hai' },
  { id: 'track-32', query: 'Dil Nu AP Dhillon', artistHint: 'AP Dhillon, Shinda Kahlon', customTitle: 'Dil Nu' },
  { id: 'track-33', query: 'Ishq Wala Love Student Of The Year', artistHint: 'Shekhar Ravjiani, Neeti Mohan', customTitle: 'Ishq Wala Love' },
  { id: 'track-34', query: 'Saiyyan Kailash Kher', artistHint: 'Kailash Kher', customTitle: 'Saiyyan' },
  { id: 'track-35', query: 'Main Agar Kahoon Om Shanti Om', artistHint: 'Sonu Nigam, Shreya Ghoshal', customTitle: 'Main Agar Kahoon' },
  { id: 'track-36', query: 'Tum Tak Raanjhanaa', artistHint: 'A.R. Rahman, Javed Ali', customTitle: 'Tum Tak' },
  { id: 'track-37', query: 'Phir Kabhi MS Dhoni', artistHint: 'Arijit Singh', customTitle: 'Phir Kabhi' },
  { id: 'track-38', query: 'Zaalima Raees', artistHint: 'Arijit Singh, Harshdeep Kaur', customTitle: 'Zaalima' },
  { id: 'track-39', query: 'Tujh Mein Rab Dikhta Hai', artistHint: 'Roop Kumar Rathod', customTitle: 'Tujh Mein Rab Dikhta Hai' },
  { id: 'track-40', query: 'Raah Warga Arjan Dhillon', artistHint: 'Arjan Dhillon', customTitle: 'Raah Warga' },
  { id: 'track-41', query: 'Ek Ladki Ko Dekha Toh Aisa Laga Darshan Raval', artistHint: 'Darshan Raval, Rochak Kohli', customTitle: 'Ek Ladki Ko Dekha Toh Aisa Laga' },
  { id: 'track-42', query: 'Raanjhanaa Title Song', artistHint: 'A.R. Rahman, Jaswinder Singh', customTitle: 'Raanjhanaa (Title Track)' },
  { id: 'track-43', query: 'Kalank Duet Pritam', artistHint: 'Arijit Singh, Shilpa Rao', customTitle: 'Kalank (Duet)' },
  { id: 'track-44', query: 'Dil Se Dil Tak Bawaal', artistHint: 'Lakshay Kapoor, Akashdeep Sengupta', customTitle: 'Dil Se Dil Tak' },
  { id: 'track-45', query: 'Mast Magan 2 States', artistHint: 'Arijit Singh, Chinmayi', customTitle: 'Mast Magan' },
  { id: 'track-46', query: 'Channa Ve Bhoot', artistHint: 'Akhil Sachdeva, Mansheel Gujral', customTitle: 'Channa Ve' },
  { id: 'track-47', query: 'With You AP Dhillon', artistHint: 'AP Dhillon', customTitle: 'With You' },
  { id: 'track-48', query: 'Apna Bana Le Bhediya', artistHint: 'Arijit Singh, Sachin-Jigar', customTitle: 'Apna Bana Le' },
  { id: 'track-49', query: 'Raatan Lambiyan Shershaah', artistHint: 'Jubin Nautiyal, Asees Kaur', customTitle: 'Raatan Lambiyan' },
  { id: 'track-50', query: 'Hawayein Jab Harry Met Sejal', artistHint: 'Arijit Singh, Pritam', customTitle: 'Hawayein' },
  { id: 'track-51', query: 'Tera Hone Laga Hoon Ajab Prem', artistHint: 'Atif Aslam, Alisha Chinai', customTitle: 'Tera Hone Laga Hoon' },
  { id: 'track-52', query: 'O Maahi Dunki', artistHint: 'Arijit Singh, Pritam', customTitle: 'O Maahi' },
  { id: 'track-53', query: 'Husn Anuv Jain', artistHint: 'Anuv Jain', customTitle: 'Husn' },
  { id: 'track-54', query: 'Excuses AP Dhillon', artistHint: 'AP Dhillon, Gurinder Gill', customTitle: 'Excuses' },
  { id: 'track-55', query: 'Tera Yaar Hoon Main Sonu Ke Titu', artistHint: 'Arijit Singh, Rochak Kohli', customTitle: 'Tera Yaar Hoon Main' },
];

async function fetchMetadataAndAudio() {
  console.log(`Starting fetch for ${rawSongs.length} songs...`);
  const results = [];

  for (let i = 0; i < rawSongs.length; i++) {
    const item = rawSongs[i];
    console.log(`[${i + 1}/${rawSongs.length}] Searching: ${item.query}...`);
    try {
      const url = `https://www.jiosaavn.com/api.php?__call=autocomplete.get&query=${encodeURIComponent(
        item.query
      )}&_format=json&_marker=0&ctx=web6dot0`;
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const data = await res.json();
      const song = data.songs?.data?.[0];

      let title = item.customTitle;
      let artist = item.artistHint;
      let albumArtUrl = 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80';
      let vlink = song?.more_info?.vlink || '';

      if (song) {
        if (song.title) title = song.title.replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&');
        if (song.more_info?.singers || song.more_info?.primary_artists) {
          artist = song.more_info.singers || song.more_info.primary_artists;
        }
        if (song.image) {
          albumArtUrl = song.image.replace('50x50.jpg', '500x500.jpg').replace('150x150.jpg', '500x500.jpg');
        }
      }

      // Download audio to local public tracks directory so it's always available and fast
      const localFilePath = path.join(tracksDir, `${item.id}.mp3`);
      const publicAudioUrl = `/tracks/${item.id}.mp3`;

      if (vlink) {
        try {
          const audioRes = await fetch(vlink);
          if (audioRes.ok) {
            const buf = Buffer.from(await audioRes.arrayBuffer());
            fs.writeFileSync(localFilePath, buf);
            console.log(`   -> Downloaded ${buf.length} bytes to ${localFilePath}`);
          }
        } catch (downloadErr) {
          console.warn(`   -> Failed downloading audio for ${item.id}:`, downloadErr.message);
        }
      }

      // If file didn't download or was empty, copy fallback test audio or check if exists
      if (!fs.existsSync(localFilePath) || fs.statSync(localFilePath).size < 1000) {
        console.warn(`   -> Using stream fallback URL for ${item.id}`);
      }

      results.push({
        id: item.id,
        title,
        artist,
        durationMs: 45000, // 45s high-fidelity loopable preview
        sourceType: 'stream',
        audioUrl: fs.existsSync(localFilePath) && fs.statSync(localFilePath).size > 1000 ? publicAudioUrl : vlink || '/api/test-tone.wav',
        albumArtUrl,
        genre: 'Bollywood Romance',
        description: `Requested by Saksham for Her: ${title} — ${artist}`,
      });
    } catch (err) {
      console.error(`Error processing ${item.query}:`, err);
      results.push({
        id: item.id,
        title: item.customTitle,
        artist: item.artistHint,
        durationMs: 45000,
        sourceType: 'stream',
        audioUrl: '/api/test-tone.wav',
        albumArtUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
        genre: 'Bollywood Romance',
        description: `${item.customTitle} — ${item.artistHint}`,
      });
    }

    // Small delay to prevent rate limit
    await new Promise((r) => setTimeout(r, 150));
  }

  // Write out to src/lib/romantic-playlist.ts
  const code = `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CuratedTrack } from './music-library.js';

export const ROMANTIC_55_PLAYLIST: CuratedTrack[] = ${JSON.stringify(results, null, 2)};
`;

  fs.writeFileSync(path.resolve(__dirname, '../src/lib/romantic-playlist.ts'), code, 'utf-8');
  console.log('✓ Successfully wrote src/lib/romantic-playlist.ts with 55 tracks!');
}

fetchMetadataAndAudio().catch(console.error);
