import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import CryptoJS from 'crypto-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tracksDir = path.resolve(__dirname, '../public/tracks');

if (!fs.existsSync(tracksDir)) {
  fs.mkdirSync(tracksDir, { recursive: true });
}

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

const rawSongs = [
  { id: 'track-01', query: 'Tum Hi Ho Aashiqui 2', userTitle: 'Tum Hi Ho', userArtist: 'Arijit Singh, Mithoon' },
  { id: 'track-02', query: 'Kaise Hua Kabir Singh', userTitle: 'Kaise Hua', userArtist: 'Vishal Mishra, Manoj Muntashir' },
  { id: 'track-03', query: 'O Meri Laila Radio Version', userTitle: "O'Meri Laila (Radio Version)", userArtist: 'Joi Barua' },
  { id: 'track-04', query: 'O Meri Laila Laila Majnu Atif', userTitle: 'O Meri Laila', userArtist: 'Atif Aslam, Jyotica Tangri' },
  { id: 'track-05', query: 'Tum Atif Aslam Laila Majnu', userTitle: 'Tum (Laila Majnu)', userArtist: 'Atif Aslam' },
  { id: 'track-06', query: 'Taarh Taarh Watan Sahi', userTitle: 'Taarh Taarh', userArtist: 'Watan Sahi, Jasmeen Akhtar, Dr Zeus' },
  { id: 'track-07', query: 'Chahun Main Ya Naa Aashiqui 2', userTitle: 'Chahun Main Ya Naa', userArtist: 'Palak Muchhal, Arijit Singh, Jeet Gannguli' },
  { id: 'track-08', query: 'Sanam Re Mithoon Arijit', userTitle: 'Sanam Re', userArtist: 'Mithoon, Arijit Singh' },
  { id: 'track-09', query: 'Tere Liye Veer Zaara', userTitle: 'Tere Liye', userArtist: 'Atif Aslam, Shreya Ghoshal' },
  { id: 'track-10', query: 'Pardesiya Param Sundari', userTitle: 'Pardesiya (Param Sundari)', userArtist: 'Sachin-Jigar, Sonu Nigam, Krishnakali Saha' },
  { id: 'track-11', query: 'Khwab Iqlipse Nova', userTitle: 'Khwab', userArtist: 'Iqlipse Nova, Aditya A' },
  { id: 'track-12', query: 'Tera Ban Jaunga Kabir Singh', userTitle: 'Tera Ban Jaunga', userArtist: 'Akhil Sachdeva, Tulsi Kumar' },
  { id: 'track-13', query: 'Bekhayali Arijit Singh Version', userTitle: 'Bekhayali (Arijit Singh Version)', userArtist: 'Arijit Singh, Sachet-Parampara' },
  { id: 'track-14', query: 'Tujhe Kitna Chahen Aur Film Version Jubin', userTitle: 'Tujhe Kitna Chahen Aur (Film Version)', userArtist: 'Jubin Nautiyal, Mithoon' },
  { id: 'track-15', query: 'Hona Tha Pyar Bol Atif', userTitle: 'Hona Tha Pyar', userArtist: 'Atif Aslam, Hadiqa Kiani' },
  { id: 'track-16', query: 'Haareya Meri Pyaari Bindu', userTitle: 'Haareya', userArtist: 'Sachin-Jigar, Arijit Singh, Priya Saraiya' },
  { id: 'track-17', query: 'Yeh Fitoor Mera Arijit', userTitle: 'Yeh Fitoor Mera', userArtist: 'Amit Trivedi, Arijit Singh' },
  { id: 'track-18', query: 'Tum Prem Ho Reprise Mohit Lalwani', userTitle: 'Tum Prem Ho (Reprise)', userArtist: 'Mohit Lalwani, Bharat Kamal' },
  { id: 'track-19', query: 'Janam Janam Dilwale', userTitle: 'Janam Janam', userArtist: 'Pritam, Arijit Singh, Antara Mitra' },
  { id: 'track-20', query: 'Chashni Bharat Abhijeet', userTitle: 'Chashni (Bharat)', userArtist: 'Abhijeet Srivastava, Vishal-Shekhar' },
  { id: 'track-21', query: 'Kaise Ab Kahein Gutar Gu', userTitle: 'Kaise Ab Kahein (Gutar Gu)', userArtist: 'Gaurav Chatterji, Aasa Singh, Hansika Pareek' },
  { id: 'track-22', query: 'Zaroor Savi Kahlon Aparshakti', userTitle: 'Zaroor', userArtist: 'Aparshakti Khurana, Savi Kahlon' },
  { id: 'track-23', query: 'Pee Loon Once Upon A Time In Mumbaai', userTitle: 'Pee Loon', userArtist: 'Mohit Chauhan, Pritam' },
  { id: 'track-24', query: 'Aashiq Tera Happy Bhag Jayegi', userTitle: 'Aashiq Tera', userArtist: 'Sohail Sen, Altamash Faridi' },
  { id: 'track-25', query: 'Jugraafiya Super 30 Udit', userTitle: 'Jugraafiya (Super 30)', userArtist: 'Udit Narayan, Shreya Ghoshal' },
  { id: 'track-26', query: 'Fakira Student Of The Year 2 Sanam', userTitle: 'Fakira', userArtist: 'Vishal-Shekhar, Sanam Puri, Neeti Mohan' },
  { id: 'track-27', query: 'Ye Tune Kya Kiya Javed Bashir', userTitle: 'Ye Tune Kya Kiya', userArtist: 'Javed Bashir, Pritam' },
  { id: 'track-28', query: 'Zehnaseeb Hasee Toh Phasee', userTitle: 'Zehnaseeb', userArtist: 'Vishal-Shekhar, Chinmayi, Shekhar Ravjiani' },
  { id: 'track-29', query: 'Ishq Di Baajiyaan Soorma Diljit', userTitle: 'Ishq Di Baajiyaan', userArtist: 'Shankar-Ehsaan-Loy, Diljit Dosanjh' },
  { id: 'track-30', query: 'Khuda Jaane Bachna Ae Haseeno', userTitle: 'Khuda Jaane', userArtist: 'Vishal-Shekhar, KK, Shilpa Rao' },
  { id: 'track-31', query: 'Ishq Hai Mismatched Anurag', userTitle: 'Ishq Hai (Mismatched)', userArtist: 'Anurag Saikia, Raj Shekhar, Romy' },
  { id: 'track-32', query: 'Dil Nu AP Dhillon', userTitle: 'Dil Nu', userArtist: 'AP Dhillon, Shinda Kahlon' },
  { id: 'track-33', query: 'Ishq Wala Love Student Of The Year', userTitle: 'Ishq Wala Love', userArtist: 'Vishal-Shekhar, Shekhar Ravjiani, Salim Merchant' },
  { id: 'track-34', query: 'Saiyyan Kailash Kher', userTitle: 'Saiyyan', userArtist: 'Kailash Kher, Paresh Kamath, Naresh Kamath' },
  { id: 'track-35', query: 'Main Agar Kahoon Om Shanti Om', userTitle: 'Main Agar Kahoon', userArtist: 'Sonu Nigam, Shreya Ghoshal' },
  { id: 'track-36', query: 'Tum Tak Raanjhanaa Javed Ali', userTitle: 'Tum Tak (Raanjhanaa)', userArtist: 'A.R. Rahman, Javed Ali, Kirti Sagathia' },
  { id: 'track-37', query: 'Phir Kabhi MS Dhoni Arijit', userTitle: 'Phir Kabhi (M.S. Dhoni)', userArtist: 'Arijit Singh' },
  { id: 'track-38', query: 'Zaalima Raees Arijit', userTitle: 'Zaalima', userArtist: 'Arijit Singh, Harshdeep Kaur' },
  { id: 'track-39', query: 'Tujh Mein Rab Dikhta Hai Roop Kumar', userTitle: 'Tujh Mein Rab Dikhta Hai', userArtist: 'Roop Kumar Rathod, Salim-Sulaiman' },
  { id: 'track-40', query: 'Raah Warga Arjan Dhillon', userTitle: 'Raah Warga', userArtist: 'Arjan Dhillon' },
  { id: 'track-41', query: 'Ek Ladki Ko Dekha Toh Aisa Laga Darshan Raval', userTitle: 'Ek Ladki Ko Dekha Toh Aisa Laga', userArtist: 'Darshan Raval, Rochak Kohli' },
  { id: 'track-42', query: 'Raanjhanaa Title Song Jaswinder', userTitle: 'Raanjhanaa (Title Song)', userArtist: 'A.R. Rahman, Jaswinder Singh, Shiraz Uppal' },
  { id: 'track-43', query: 'Kalank Duet Pritam Arijit', userTitle: 'Kalank (Duet)', userArtist: 'Pritam, Arijit Singh, Shilpa Rao' },
  { id: 'track-44', query: 'Dil Se Dil Tak Bawaal', userTitle: 'Dil Se Dil Tak (Bawaal)', userArtist: 'Akashdeep Sengupta, Lakshay Kapoor' },
  { id: 'track-45', query: 'Mast Magan 2 States Arijit', userTitle: 'Mast Magan', userArtist: 'Arijit Singh, Chinmayi, Shankar-Ehsaan-Loy' },
  { id: 'track-46', query: 'Channa Ve Bhoot Akhil', userTitle: 'Channa Ve (Bhoot)', userArtist: 'Akhil Sachdeva, Mansheel Gujral' },
  { id: 'track-47', query: 'With You AP Dhillon', userTitle: 'With You', userArtist: 'AP Dhillon' },
  { id: 'track-48', query: 'Apna Bana Le Bhediya Arijit', userTitle: 'Apna Bana Le', userArtist: 'Sachin-Jigar, Arijit Singh' },
  { id: 'track-49', query: 'Raatan Lambiyan Shershaah Jubin', userTitle: 'Raatan Lambiyan', userArtist: 'Jubin Nautiyal, Asees Kaur' },
  { id: 'track-50', query: 'Hawayein Jab Harry Met Sejal Arijit', userTitle: 'Hawayein', userArtist: 'Arijit Singh' },
  { id: 'track-51', query: 'Tera Hone Laga Hoon Ajab Prem Ki Ghazab', userTitle: 'Tera Hone Laga Hoon', userArtist: 'Atif Aslam, Alisha Chinai' },
  { id: 'track-52', query: 'O Maahi Dunki Arijit', userTitle: 'O Maahi', userArtist: 'Arijit Singh' },
  { id: 'track-53', query: 'Husn Anuv Jain', userTitle: 'Husn', userArtist: 'Anuv Jain' },
  { id: 'track-54', query: 'Excuses AP Dhillon Gurinder', userTitle: 'Excuses', userArtist: 'AP Dhillon, Gurinder Gill, Intense' },
  { id: 'track-55', query: 'Tera Yaar Hoon Main Sonu Ke Titu', userTitle: 'Tera Yaar Hoon Main', userArtist: 'Arijit Singh' },
];

async function run() {
  console.log(`Resolving full length songs for ${rawSongs.length} items...`);
  const finalPlaylist = [];

  for (let i = 0; i < rawSongs.length; i++) {
    const item = rawSongs[i];
    console.log(`[${i + 1}/${rawSongs.length}] Fetching ${item.userTitle}...`);

    let durationSec = 240; // Default ~4:00
    let fullAudioUrl = '';
    let albumArtUrl = 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80';
    let artist = item.userArtist;

    try {
      // 1. Search song
      const acRes = await fetch(
        `https://www.jiosaavn.com/api.php?__call=autocomplete.get&query=${encodeURIComponent(
          item.query
        )}&_format=json&_marker=0&ctx=web6dot0`,
        { headers: { 'User-Agent': 'Mozilla/5.0' } }
      );
      const acData = await acRes.json();
      const topSong = acData.songs?.data?.[0];

      if (topSong && topSong.id) {
        // 2. Get details
        const detRes = await fetch(
          `https://www.jiosaavn.com/api.php?__call=song.getDetails&pids=${topSong.id}&_format=json&_marker=0&ctx=web6dot0`,
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        const detData = await detRes.json();
        const details = detData.songs?.[0];

        if (details) {
          if (details.duration) {
            const parsedDur = parseInt(details.duration, 10);
            if (!isNaN(parsedDur) && parsedDur > 0) durationSec = parsedDur;
          }
          if (details.image) {
            albumArtUrl = details.image.replace('150x150.jpg', '500x500.jpg').replace('50x50.jpg', '500x500.jpg');
          }
          if (details.singers || details.primary_artists) {
            artist = details.singers || details.primary_artists;
          }

          if (details.encrypted_media_url) {
            fullAudioUrl = decryptSaavnUrl(details.encrypted_media_url);
          }
        }
      }

      // If fullAudioUrl was decrypted, download first 1.5MB - 3MB or use direct stream
      const localFilePath = path.join(tracksDir, `${item.id}.mp4`);
      if (fullAudioUrl) {
        try {
          console.log(`   -> Decrypted full audio: ${fullAudioUrl.slice(0, 50)}... (Dur: ${durationSec}s)`);
          const audioRes = await fetch(fullAudioUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' }
          });
          if (audioRes.ok) {
            const arrayBuf = await audioRes.arrayBuffer();
            fs.writeFileSync(localFilePath, Buffer.from(arrayBuf));
            console.log(`   -> Downloaded complete song (${arrayBuf.byteLength} bytes) to ${localFilePath}`);
          }
        } catch (downloadErr) {
          console.warn(`   -> Download error for ${item.id}:`, downloadErr.message);
        }
      }

      const hasLocalFile = fs.existsSync(localFilePath) && fs.statSync(localFilePath).size > 50000;
      const finalAudioSrc = hasLocalFile ? `/tracks/${item.id}.mp4` : fullAudioUrl || `/tracks/${item.id}.mp3`;

      finalPlaylist.push({
        id: item.id,
        title: item.userTitle,
        artist,
        durationMs: durationSec * 1000,
        sourceType: 'stream',
        audioUrl: finalAudioSrc,
        albumArtUrl,
        genre: 'Bollywood Romance',
        description: `${item.userTitle} — ${artist} (Full Original Length: ${Math.floor(durationSec / 60)}:${(durationSec % 60).toString().padStart(2, '0')})`,
      });
    } catch (e) {
      console.error(`Error for ${item.userTitle}:`, e);
      finalPlaylist.push({
        id: item.id,
        title: item.userTitle,
        artist: item.userArtist,
        durationMs: 240000,
        sourceType: 'stream',
        audioUrl: `/tracks/${item.id}.mp3`,
        albumArtUrl,
        genre: 'Bollywood Romance',
        description: `${item.userTitle} — ${item.userArtist}`,
      });
    }

    await new Promise((r) => setTimeout(r, 120));
  }

  const code = `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CuratedTrack } from './music-library.js';

export const ROMANTIC_55_PLAYLIST: CuratedTrack[] = ${JSON.stringify(finalPlaylist, null, 2)};
`;

  fs.writeFileSync(path.resolve(__dirname, '../src/lib/romantic-playlist.ts'), code, 'utf-8');
  console.log('✓ Successfully generated src/lib/romantic-playlist.ts with FULL LENGTH songs!');
}

run().catch(console.error);
