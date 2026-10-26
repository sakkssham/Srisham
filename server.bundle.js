// server.ts
import express from "express";
import http from "node:http";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { WebSocketServer as WebSocketServer2 } from "ws";

// src/server/storage.ts
import fs from "node:fs";
import path from "node:path";

// src/lib/session-state.ts
var DEFAULT_TEST_TRACK = {
  id: "track-01",
  title: "Tum Hi Ho",
  artist: "Arijit Singh, Mithoon",
  durationMs: 262e3,
  sourceType: "stream",
  audioUrl: "https://aac.saavncdn.com/430/5c5ea5cc00e3bff45616013226f376fe_160.mp4",
  albumArtUrl: "https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg",
  genre: "Bollywood Romance"
};
var INITIAL_SESSION_STATE = {
  choice: {
    SAKSHAM: null,
    HER: null
  },
  controller: null,
  track: DEFAULT_TEST_TRACK,
  playing: false,
  positionMs: 0,
  serverTime: Date.now(),
  rev: 1
};
function resolveController(choiceSaksham, choiceHer) {
  if (choiceSaksham && choiceHer && choiceSaksham === choiceHer) {
    return choiceSaksham;
  }
  return null;
}
function canMutatePlayback(_controller, senderIdentity) {
  return senderIdentity === "SAKSHAM" || senderIdentity === "HER";
}
function applyPlaybackMutation(currentState, mutation, senderIdentity, serverNow) {
  if (!canMutatePlayback(currentState.controller, senderIdentity)) {
    return {
      success: false,
      newState: currentState,
      error: `Only the active controller (${currentState.controller ?? "None"}) can mutate playback`
    };
  }
  let newPosition = currentState.positionMs;
  if (currentState.playing) {
    const elapsed = Math.max(0, serverNow - currentState.serverTime);
    newPosition = Math.min(
      currentState.track.durationMs,
      currentState.positionMs + elapsed
    );
  }
  const updatedState = {
    ...currentState,
    serverTime: serverNow,
    rev: currentState.rev + 1
  };
  switch (mutation.type) {
    case "play":
      updatedState.playing = true;
      updatedState.positionMs = mutation.positionMs !== void 0 ? mutation.positionMs : newPosition;
      break;
    case "pause":
      updatedState.playing = false;
      updatedState.positionMs = mutation.positionMs !== void 0 ? mutation.positionMs : newPosition;
      break;
    case "seek":
      if (mutation.positionMs === void 0) {
        return { success: false, newState: currentState, error: "Seek requires positionMs" };
      }
      updatedState.positionMs = Math.max(
        0,
        Math.min(mutation.positionMs, currentState.track.durationMs)
      );
      break;
    case "change_track":
      if (!mutation.track) {
        return { success: false, newState: currentState, error: "change_track requires track" };
      }
      updatedState.track = mutation.track;
      updatedState.positionMs = 0;
      updatedState.playing = true;
      break;
  }
  return { success: true, newState: updatedState };
}
function updateChoice(currentState, identity, targetChoice, serverNow) {
  const newChoices = {
    ...currentState.choice,
    [identity]: targetChoice
  };
  const newController = resolveController(newChoices.SAKSHAM, newChoices.HER);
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
    rev: currentState.rev + 1
  };
}

// src/server/crypto-utils.ts
import crypto from "node:crypto";
function timingSafeCompare(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}
function deriveKey(secret) {
  const salt = Buffer.from("synctwo-pairing-secret-salt-v1", "utf-8");
  return crypto.scryptSync(secret, salt, 32);
}
function encryptData(plaintext, secretKey) {
  const iv = crypto.randomBytes(12);
  const key = deriveKey(secretKey);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf-8"),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}
function decryptData(encryptedPayload, secretKey) {
  try {
    const parts = encryptedPayload.split(":");
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], "base64");
    const authTag = Buffer.from(parts[1], "base64");
    const encrypted = Buffer.from(parts[2], "base64");
    const key = deriveKey(secretKey);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final()
    ]);
    return decrypted.toString("utf-8");
  } catch (err) {
    console.error("Decryption failed:", err);
    return null;
  }
}

// src/server/storage.ts
var DEFAULT_SECRET = process.env.PAIRING_SECRET || "saksham-and-her-synctwo-private-key-2026";
var DATA_DIR = path.resolve(process.cwd(), ".data");
var STORE_FILE = path.join(DATA_DIR, "synctwo_store.json");
var AppStorage = class {
  constructor() {
    this.data = this.loadInitialData();
  }
  loadInitialData() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, "utf-8");
        const parsed = JSON.parse(raw);
        const state = parsed.sessionState || INITIAL_SESSION_STATE;
        if (!state.controller) {
          state.controller = "SAKSHAM";
        }
        return {
          pairingSecret: parsed.pairingSecret || DEFAULT_SECRET,
          sessionState: state,
          users: {
            SAKSHAM: parsed.users?.SAKSHAM || { identity: "SAKSHAM" },
            HER: parsed.users?.HER || { identity: "HER" }
          }
        };
      }
    } catch (e) {
      console.warn("Could not read existing store file, initializing defaults:", e);
    }
    return {
      pairingSecret: DEFAULT_SECRET,
      sessionState: INITIAL_SESSION_STATE,
      users: {
        SAKSHAM: { identity: "SAKSHAM" },
        HER: { identity: "HER" }
      }
    };
  }
  save() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_FILE, JSON.stringify(this.data, null, 2), "utf-8");
    } catch (e) {
      console.error("Error saving store to disk:", e);
    }
  }
  getPairingSecret() {
    return this.data.pairingSecret;
  }
  setPairingSecret(secret) {
    this.data.pairingSecret = secret;
    this.save();
  }
  verifyPairingSecret(candidate) {
    return timingSafeCompare(candidate.trim(), this.data.pairingSecret.trim());
  }
  getSessionState() {
    return this.data.sessionState;
  }
  setSessionState(state) {
    this.data.sessionState = state;
    this.save();
  }
  getUser(identity) {
    return this.data.users[identity];
  }
  updateUser(identity, update) {
    this.data.users[identity] = {
      ...this.data.users[identity],
      ...update
    };
    this.save();
  }
  storeSpotifyTokens(identity, accessToken, refreshToken, expiresInSeconds, displayName, isPremium) {
    const user = this.data.users[identity];
    const encryptedRefresh = refreshToken ? encryptData(refreshToken, this.data.pairingSecret) : user.spotifyRefreshTokenEncrypted;
    this.updateUser(identity, {
      spotifyAccessToken: accessToken,
      spotifyRefreshTokenEncrypted: encryptedRefresh,
      spotifyTokenExpiry: Date.now() + (expiresInSeconds - 60) * 1e3,
      spotifyDisplayName: displayName ?? user.spotifyDisplayName,
      spotifyIsPremium: isPremium ?? user.spotifyIsPremium
    });
  }
  getDecryptedRefreshToken(identity) {
    const user = this.data.users[identity];
    if (!user.spotifyRefreshTokenEncrypted) return null;
    return decryptData(user.spotifyRefreshTokenEncrypted, this.data.pairingSecret);
  }
  disconnectSpotify(identity) {
    this.updateUser(identity, {
      spotifyAccessToken: void 0,
      spotifyRefreshTokenEncrypted: void 0,
      spotifyTokenExpiry: void 0,
      spotifyDisplayName: void 0,
      spotifyIsPremium: void 0,
      deviceId: void 0,
      deviceName: void 0
    });
  }
};
var appStorage = new AppStorage();

// src/server/sync-server.ts
import { WebSocket } from "ws";

// src/lib/romantic-playlist.ts
var ROMANTIC_55_PLAYLIST = [
  {
    "id": "track-01",
    "title": "Tum Hi Ho",
    "artist": "Arijit Singh",
    "durationMs": 262e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/430/5c5ea5cc00e3bff45616013226f376fe_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tum Hi Ho \u2014 Arijit Singh (Full Original Length: 4:22)"
  },
  {
    "id": "track-02",
    "title": "Kaise Hua",
    "artist": "Akhil Sachdeva, Tulsi Kumar",
    "durationMs": 236e3,
    "sourceType": "stream",
    "audioUrl": "/tracks/track-02.mp4",
    "albumArtUrl": "https://c.saavncdn.com/807/Kabir-Singh-Hindi-2019-20240131131003-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Kaise Hua \u2014 Akhil Sachdeva, Tulsi Kumar (Full Original Length: 3:56)"
  },
  {
    "id": "track-03",
    "title": "O'Meri Laila (Radio Version)",
    "artist": "Joi Barua",
    "durationMs": 191e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/143/1cfb2fda0c565c6b045aba21842cf64a_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/731/Love-Anthems-Hindi-2026-20260928153113-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "O'Meri Laila (Radio Version) \u2014 Joi Barua (Full Original Length: 3:11)"
  },
  {
    "id": "track-04",
    "title": "O Meri Laila",
    "artist": "Jyotica Tangri",
    "durationMs": 281e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/168/e4d999b273e31522f27af844e770bfc4_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/044/Dil-Se-Dance-Hindi-2026-20260603180113-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "O Meri Laila \u2014 Jyotica Tangri (Full Original Length: 4:41)"
  },
  {
    "id": "track-05",
    "title": "Tum (Laila Majnu)",
    "artist": "Faheem Abdullah, Junaid Ahmed, Taha Yaseen Shah",
    "durationMs": 228e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/499/7e1fe9e342deceb5c6f582316ec538c8_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/503/Laila-Majnu-Hindi-2026-20260414210936-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tum (Laila Majnu) \u2014 Faheem Abdullah, Junaid Ahmed, Taha Yaseen Shah (Full Original Length: 4:50)"
  },
  {
    "id": "track-06",
    "title": "Taarh Taarh",
    "artist": "Watan Sahi, Jasmeen Akhtar, Dr Zeus",
    "durationMs": 121e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/127/242d2a695fe4b1fca957a6956a4b1f58_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/127/Taarh-Taarh-Punjabi-2025-20251002171830-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Taarh Taarh \u2014 Watan Sahi, Jasmeen Akhtar, Dr Zeus (Full Original Length: 2:01)"
  },
  {
    "id": "track-07",
    "title": "Chahun Main Ya Naa",
    "artist": "Arijit Singh, Palak Muchhal",
    "durationMs": 304e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/430/5195eaf2bfed9fbadd7f5e6bf0d66427_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Chahun Main Ya Naa \u2014 Arijit Singh, Palak Muchhal (Full Original Length: 5:04)"
  },
  {
    "id": "track-08",
    "title": "Sanam Re",
    "artist": "Arijit Singh, Mithoon",
    "durationMs": 308e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/829/60f214aa16aadb4de15be6db3e962232_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/829/Sanam-Re-Hindi-2015-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Sanam Re \u2014 Arijit Singh, Mithoon (Full Original Length: 5:08)"
  },
  {
    "id": "track-09",
    "title": "Tere Liye",
    "artist": "Lata Mangeshkar, Roopkumar Rathod",
    "durationMs": 331e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/313/ebaf230870b011c4a2ffb1180682164f_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/313/Veer-Zaara-Hindi-2004-20190329150841-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tere Liye \u2014 Lata Mangeshkar, Roopkumar Rathod (Full Original Length: 5:31)"
  },
  {
    "id": "track-10",
    "title": "Pardesiya (Param Sundari)",
    "artist": "Sonu Nigam, Krishnakali Saha, Amitabh Bhattacharya, Sachin-Jigar",
    "durationMs": 232e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/846/e8c54cad3695c2bfe680e92ec9da50b6_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/846/Danger-From-Param-Sundari-Hindi-2025-20250821134046-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Pardesiya (Param Sundari) \u2014 Sonu Nigam, Krishnakali Saha, Amitabh Bhattacharya, Sachin-Jigar (Full Original Length: 3:52)"
  },
  {
    "id": "track-11",
    "title": "Khwab",
    "artist": "Iqlipse Nova, Aditya A",
    "durationMs": 24e4,
    "sourceType": "stream",
    "audioUrl": "/tracks/track-11.mp3",
    "albumArtUrl": "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80",
    "genre": "Bollywood Romance",
    "description": "Khwab \u2014 Iqlipse Nova, Aditya A (Full Original Length: 4:00)"
  },
  {
    "id": "track-12",
    "title": "Tera Ban Jaunga",
    "artist": "Akhil Sachdeva, Tulsi Kumar",
    "durationMs": 236e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/807/51d8b889e616f66747b515a26e59d9ad_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/807/Kabir-Singh-Hindi-2019-20240131131003-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tera Ban Jaunga \u2014 Akhil Sachdeva, Tulsi Kumar (Full Original Length: 3:56)"
  },
  {
    "id": "track-13",
    "title": "Bekhayali (Arijit Singh Version)",
    "artist": "Arijit Singh",
    "durationMs": 37e4,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/807/faeaff3ce92282e24f383e617648517e_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/807/Kabir-Singh-Hindi-2019-20240131131003-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Bekhayali (Arijit Singh Version) \u2014 Arijit Singh (Full Original Length: 6:10)"
  },
  {
    "id": "track-14",
    "title": "Tujhe Kitna Chahen Aur (Film Version)",
    "artist": "Jubin Nautiyal",
    "durationMs": 276e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/807/077a4ab638285db1d767955072abbc5f_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/807/Kabir-Singh-Hindi-2019-20240131131003-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tujhe Kitna Chahen Aur (Film Version) \u2014 Jubin Nautiyal (Full Original Length: 4:36)"
  },
  {
    "id": "track-15",
    "title": "Hona Tha Pyar",
    "artist": "Faisal A Rehman",
    "durationMs": 232e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/760/37aec478bbe2d63ed6a2e94ffe76a05e_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/760/Hona-Tha-Pyar-Hindi-2025-20250426121507-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Hona Tha Pyar \u2014 Faisal A Rehman (Full Original Length: 3:52)"
  },
  {
    "id": "track-16",
    "title": "Haareya",
    "artist": "Arijit Singh",
    "durationMs": 215e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/274/bff295a1e442e9466a6706ac2af4f244_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/274/Meri-Pyaari-Bindu-Hindi-2017-20190329150334-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Haareya \u2014 Arijit Singh (Full Original Length: 3:35)"
  },
  {
    "id": "track-17",
    "title": "Yeh Fitoor Mera",
    "artist": "Arijit Singh",
    "durationMs": 283e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/245/1f64f4f8626cdccc37f491a93714f77c_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/157/World-Music-Day-2026-Hindi-2026-20260619182741-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Yeh Fitoor Mera \u2014 Arijit Singh (Full Original Length: 4:43)"
  },
  {
    "id": "track-18",
    "title": "Tum Prem Ho (Reprise)",
    "artist": "Surya Raj Kamal, Mohit Lalwani, Aishwarya Anand",
    "durationMs": 342e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/619/62ff9bcbf829640ccd4e52c1daae3c32_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/619/Tum-Prem-Ho-Tum-Preet-Ho-Hindi-2023-20230918210227-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tum Prem Ho (Reprise) \u2014 Surya Raj Kamal, Mohit Lalwani, Aishwarya Anand (Full Original Length: 5:42)"
  },
  {
    "id": "track-19",
    "title": "Janam Janam",
    "artist": "Kumar Sanu, Alka Yagnik",
    "durationMs": 339e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/412/e0de9a1998ea867577f961170d22bb18_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/116/Bollywood-Star-Ajay-Devgn-Hindi-2016-20260331205729-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Janam Janam \u2014 Kumar Sanu, Alka Yagnik (Full Original Length: 5:39)"
  },
  {
    "id": "track-20",
    "title": "Chashni (Bharat)",
    "artist": "Vishal &amp; Shekhar, Abhijeet Srivastava",
    "durationMs": 265e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/784/9b5b51a270f692df2391692bdc4c1acc_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/784/Bharat-Hindi-2019-20241205142155-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Chashni (Bharat) \u2014 Vishal &amp; Shekhar, Abhijeet Srivastava (Full Original Length: 4:25)"
  },
  {
    "id": "track-21",
    "title": "Kaise Ab Kahein (Gutar Gu)",
    "artist": "Gaurav Chatterji, Aasa Singh, Hansika Pareek",
    "durationMs": 12e4,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/915/0e85926335b1ec5f3d9a77692d7169c0_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/915/Gutar-Gu-Music-From-The-Original-TV-Series-Hindi-2024-20241007143913-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Kaise Ab Kahein (Gutar Gu) \u2014 Gaurav Chatterji, Aasa Singh, Hansika Pareek (Full Original Length: 2:00)"
  },
  {
    "id": "track-22",
    "title": "Zaroor",
    "artist": "Amaal Mallik, Arijit Singh, Kunaal Vermaa",
    "durationMs": 336e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/364/0db35df377788c3282b27f7931c9b21d_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/468/Broken-But-Beautiful-Heartbreak-Hits-Hindi-2026-20260901053743-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Zaroor \u2014 Amaal Mallik, Arijit Singh, Kunaal Vermaa (Full Original Length: 5:36)"
  },
  {
    "id": "track-23",
    "title": "Pee Loon",
    "artist": "Mohit Chauhan, Pritam, Irshad Kamil",
    "durationMs": 285e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/512/95ff31ff7ae963c417ec207d7de91f5c_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/106/Emraan-Hashmi-Hits-Hindi-2026-20260905191028-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Pee Loon \u2014 Mohit Chauhan, Pritam, Irshad Kamil (Full Original Length: 4:45)"
  },
  {
    "id": "track-24",
    "title": "Aashiq Tera",
    "artist": "Sohail Sen, Altamash Faridi",
    "durationMs": 24e4,
    "sourceType": "stream",
    "audioUrl": "/tracks/track-24.mp3",
    "albumArtUrl": "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80",
    "genre": "Bollywood Romance",
    "description": "Aashiq Tera \u2014 Sohail Sen, Altamash Faridi (Full Original Length: 4:00)"
  },
  {
    "id": "track-25",
    "title": "Jugraafiya (Super 30)",
    "artist": "Udit Narayan, Shreya Ghoshal",
    "durationMs": 274e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/153/c7c97a576a7dc2e158b93707321c7a88_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/153/Super-30-Hindi-2019-20190709151704-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Jugraafiya (Super 30) \u2014 Udit Narayan, Shreya Ghoshal (Full Original Length: 4:34)"
  },
  {
    "id": "track-26",
    "title": "Fakira",
    "artist": "Vishal &amp; Shekhar, Sanam Puri, Neeti Mohan",
    "durationMs": 26e4,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/663/83463903bfdc97725c5f8a16abcce34f_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/865/Student-of-the-Year-2-Hindi-2019-20190426114149-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Fakira \u2014 Vishal &amp; Shekhar, Sanam Puri, Neeti Mohan (Full Original Length: 4:48)"
  },
  {
    "id": "track-27",
    "title": "Ye Tune Kya Kiya",
    "artist": "Pritam",
    "durationMs": 314e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/243/36d2153a66bce62eb948ab4b8598ed6d_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/243/Once-Upon-A-Time-In-Mumbaai-Dobara-2013-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Ye Tune Kya Kiya \u2014 Pritam (Full Original Length: 5:14)"
  },
  {
    "id": "track-28",
    "title": "Zehnaseeb",
    "artist": "Vishal-Shekhar, Chinmayi, Shekhar Ravjiani",
    "durationMs": 24e4,
    "sourceType": "stream",
    "audioUrl": "/tracks/track-28.mp3",
    "albumArtUrl": "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80",
    "genre": "Bollywood Romance",
    "description": "Zehnaseeb \u2014 Vishal-Shekhar, Chinmayi, Shekhar Ravjiani (Full Original Length: 4:00)"
  },
  {
    "id": "track-29",
    "title": "Ishq Di Baajiyaan",
    "artist": "Shitiz",
    "durationMs": 215e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/909/d7fbcb9f42b15eb5c1a7507308b3a470_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/909/Deewaniyat-Instrumental-2025-20250915132203-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Ishq Di Baajiyaan \u2014 Shitiz (Full Original Length: 3:35)"
  },
  {
    "id": "track-30",
    "title": "Khuda Jaane",
    "artist": "KK, Shilpa Rao",
    "durationMs": 333e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/112/f790e1064c6cd62a611e1ada1216e708_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/112/Bachna-Ae-Haseeno-Hindi-2008-20190329150948-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Khuda Jaane \u2014 KK, Shilpa Rao (Full Original Length: 5:33)"
  },
  {
    "id": "track-31",
    "title": "Ishq Hai (Mismatched)",
    "artist": "Raj Shekhar, Anurag Saikia, Romy, Amarabha Banerjee, Varun Jain, Madhubanti Bagchi, Mismatched - Cast",
    "durationMs": 312e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/839/591fba7b8bcebeec01bab9eb6c6f400b_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/839/Mismatched-Season-3-Soundtrack-from-the-Netflix-Series-Hindi-2024-20251026074555-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Ishq Hai (Mismatched) \u2014 Raj Shekhar, Anurag Saikia, Romy, Amarabha Banerjee, Varun Jain, Madhubanti Bagchi, Mismatched - Cast (Full Original Length: 5:12)"
  },
  {
    "id": "track-32",
    "title": "Dil Nu",
    "artist": "AP Dhillon, Shinda Kahlon",
    "durationMs": 234e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/070/962686d17e2504378f5270cb2a64632d_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/070/Two-Hearts-Never-Break-The-Same-Punjabi-2022-20240704060923-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Dil Nu \u2014 AP Dhillon, Shinda Kahlon (Full Original Length: 3:54)"
  },
  {
    "id": "track-33",
    "title": "Ishq Wala Love",
    "artist": "Vishal &amp; Shekhar, Salim Sadruddin Merchant, Neeti Mohan, Shekhar Ravjiani",
    "durationMs": 259e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/164/6e8faf83e0b4f362c144886ae7de3b6a_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/164/Love-Hindi-2012-20181211204338-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Ishq Wala Love \u2014 Vishal &amp; Shekhar, Salim Sadruddin Merchant, Neeti Mohan, Shekhar Ravjiani (Full Original Length: 4:19)"
  },
  {
    "id": "track-34",
    "title": "Saiyyan",
    "artist": "Kailash Kher, Paresh Kamath, Naresh Kamath",
    "durationMs": 265e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/982/105ad9c159305c27a5542134e60aa7e4_160.mp4",
    "albumArtUrl": "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80",
    "genre": "Bollywood Romance",
    "description": "Saiyyan \u2014 Kailash Kher, Paresh Kamath, Naresh Kamath (Full Original Length: 4:00)"
  },
  {
    "id": "track-35",
    "title": "Main Agar Kahoon",
    "artist": "Vishal &amp; Shekhar, Sonu Nigam, Shreya Ghoshal",
    "durationMs": 308e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/179/072d8e825c532778560b38b4042c8fc3_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/179/Om-Shanti-Om-Hindi-2007-20241205141724-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Main Agar Kahoon \u2014 Vishal &amp; Shekhar, Sonu Nigam, Shreya Ghoshal (Full Original Length: 5:08)"
  },
  {
    "id": "track-36",
    "title": "Tum Tak (Raanjhanaa)",
    "artist": "A.R. Rahman, Javed Ali, Kirti Sagathia, Pooja Av",
    "durationMs": 305e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/461/e9c4253e982ce5f9044eff91be519864_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/508/Raanjhanaa-Hindi-2013-20260120201336-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tum Tak (Raanjhanaa) \u2014 A.R. Rahman, Javed Ali, Kirti Sagathia, Pooja Av (Full Original Length: 5:05)"
  },
  {
    "id": "track-37",
    "title": "Phir Kabhi (M.S. Dhoni)",
    "artist": "Arijit Singh",
    "durationMs": 288e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/569/e3a5c876972080a18a738fa84748fb9a_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/569/M-S-Dhoni-The-Untold-Story-3-Hindi-2016-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Phir Kabhi (M.S. Dhoni) \u2014 Arijit Singh (Full Original Length: 4:48)"
  },
  {
    "id": "track-38",
    "title": "Zaalima",
    "artist": "Arijit Singh, Harshdeep Kaur",
    "durationMs": 299e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/229/f4e09fdb0538ec8e0f799435c7fbe0fa_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/334/Raees-Hindi-2016-20200430093124-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Zaalima \u2014 Arijit Singh, Harshdeep Kaur (Full Original Length: 4:59)"
  },
  {
    "id": "track-39",
    "title": "Tujh Mein Rab Dikhta Hai",
    "artist": "Roopkumar Rathod",
    "durationMs": 281e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/344/e582a289371227e32c22d2cc32612dcd_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/344/Rab-Ne-Bana-Di-Jodi-Hindi-2008-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tujh Mein Rab Dikhta Hai \u2014 Roopkumar Rathod (Full Original Length: 4:41)"
  },
  {
    "id": "track-40",
    "title": "Raah Warga",
    "artist": "Arjan Dhillon",
    "durationMs": 22e4,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/655/25fea6f4ec80ceb0dde0fa558f88cb55_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/655/Raah-Warga-Punjabi-2023-20230503213348-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Raah Warga \u2014 Arjan Dhillon (Full Original Length: 3:40)"
  },
  {
    "id": "track-41",
    "title": "Ek Ladki Ko Dekha Toh Aisa Laga",
    "artist": "Darshan Raval, Rochak Kohli",
    "durationMs": 155e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/282/d2c293041645af9b76a36671c15fc655_sar_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/282/Ek-Ladki-Ko-Dekha-Toh-Aisa-Laga-Hindi-2019-20190131113053-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Ek Ladki Ko Dekha Toh Aisa Laga \u2014 Darshan Raval, Rochak Kohli (Full Original Length: 2:35)"
  },
  {
    "id": "track-42",
    "title": "Raanjhanaa (Title Song)",
    "artist": "KALAM INK, Harjas Harjaayi, Greyybass",
    "durationMs": 26e4,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/620/88d6c002c9e9f38cf1fd72e4a257e630_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/620/RANJHNA-Hindi-2024-20240127082303-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Raanjhanaa (Title Song) \u2014 KALAM INK, Harjas Harjaayi, Greyybass (Full Original Length: 4:20)"
  },
  {
    "id": "track-43",
    "title": "Kalank (Duet)",
    "artist": "Pritam, Arijit Singh",
    "durationMs": 311e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/340/1f52da94c5a8802528f90a33b429167a_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/340/Arijit-Singh-Bollywood-Hits-Hindi-2026-20260406180757-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Kalank (Duet) \u2014 Pritam, Arijit Singh (Full Original Length: 5:11)"
  },
  {
    "id": "track-44",
    "title": "Dil Se Dil Tak (Bawaal)",
    "artist": "Akashdeep Sengupta, Laqshay Kapoor, Kausar Munir",
    "durationMs": 301e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/016/b81d90beb272714214492343dfa37aba_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/016/Bawaal-Hindi-2023-20230722214515-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Dil Se Dil Tak (Bawaal) \u2014 Akashdeep Sengupta, Laqshay Kapoor, Kausar Munir (Full Original Length: 5:01)"
  },
  {
    "id": "track-45",
    "title": "Mast Magan",
    "artist": "Arijit Singh, Chinmayi Sripada",
    "durationMs": 28e4,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/930/951f2d707e9ea617fce5e5d8338393ae_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/930/2-States-2014-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Mast Magan \u2014 Arijit Singh, Chinmayi Sripada (Full Original Length: 4:40)"
  },
  {
    "id": "track-46",
    "title": "Channa Ve (Bhoot)",
    "artist": "Akhil Sachdeva, Mansheel Gujral",
    "durationMs": 211e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/006/587d8c98eb1ce0279a7ecd564432b2c4_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/006/Bhoot-Part-One-The-Haunted-Ship-Hindi-2020-20200212161346-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Channa Ve (Bhoot) \u2014 Akhil Sachdeva, Mansheel Gujral (Full Original Length: 3:31)"
  },
  {
    "id": "track-47",
    "title": "With You",
    "artist": "AP Dhillon",
    "durationMs": 154e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/671/50b256cc8e60dc8b0243f5e0767e8467_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/671/First-of-a-Kind-From-the-Amazon-Original-Series-Punjabi-2023-20230904091351-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "With You \u2014 AP Dhillon (Full Original Length: 2:34)"
  },
  {
    "id": "track-48",
    "title": "Apna Bana Le",
    "artist": "Sachin-Jigar, Arijit Singh",
    "durationMs": 261e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/340/c967df84d44726a98e4eb4c3d76eb243_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/815/Bhediya-Hindi-2023-20230927155213-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Apna Bana Le \u2014 Sachin-Jigar, Arijit Singh (Full Original Length: 4:21)"
  },
  {
    "id": "track-49",
    "title": "Raatan Lambiyan",
    "artist": "Ruhvik Parekh",
    "durationMs": 166e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/160/a45b47ee654931e3854ef740bbc54d38_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/160/Raatan-Lamiyan-Hindi-2026-20260908130437-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Raatan Lambiyan \u2014 Ruhvik Parekh (Full Original Length: 2:46)"
  },
  {
    "id": "track-50",
    "title": "Hawayein",
    "artist": "Pritam, Arijit Singh",
    "durationMs": 289e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/260/037d0d80f91b370853b7d46a8ea74f3a_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/260/Hawayein-From-Jab-Harry-Met-Sejal--Hindi-201720170726112607-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Hawayein \u2014 Pritam, Arijit Singh (Full Original Length: 4:49)"
  },
  {
    "id": "track-51",
    "title": "Tera Hone Laga Hoon",
    "artist": "Kunal More",
    "durationMs": 112e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/582/bb3192512fcd2bb462f26278f97e90c9_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/582/Tera-Hone-Laga-Hoon-English-2020-20201104204818-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tera Hone Laga Hoon \u2014 Kunal More (Full Original Length: 1:52)"
  },
  {
    "id": "track-52",
    "title": "O Maahi",
    "artist": "Pritam, Arijit Singh, Irshad Kamil",
    "durationMs": 233e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/139/61036495c7ba45adf72a856b60f054fd_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/139/Dunki-Hindi-2023-20231220211003-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "O Maahi \u2014 Pritam, Arijit Singh, Irshad Kamil (Full Original Length: 3:53)"
  },
  {
    "id": "track-53",
    "title": "Husn",
    "artist": "Anuv Jain",
    "durationMs": 217e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/436/13795b7aa2e87393366162b9e6a6fe88_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/436/Husn-Hindi-2023-20231129054140-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Husn \u2014 Anuv Jain (Full Original Length: 3:37)"
  },
  {
    "id": "track-54",
    "title": "Excuses",
    "artist": "AP Dhillon, Gurinder Gill, Intense",
    "durationMs": 177e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/890/a18aabc4681dc6c334d5d29b67e84a0f_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/890/Excuses-English-2021-20210930112054-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Excuses \u2014 AP Dhillon, Gurinder Gill, Intense (Full Original Length: 2:57)"
  },
  {
    "id": "track-55",
    "title": "Tera Yaar Hoon Main",
    "artist": "Arijit Singh",
    "durationMs": 264e3,
    "sourceType": "stream",
    "audioUrl": "https://aac.saavncdn.com/074/1f7370aa302c7fec4d6b2bec451abbae_160.mp4",
    "albumArtUrl": "https://c.saavncdn.com/074/Sonu-Ke-Titu-Ki-Sweety-Hindi-2018-20180214153942-500x500.jpg",
    "genre": "Bollywood Romance",
    "description": "Tera Yaar Hoon Main \u2014 Arijit Singh (Full Original Length: 4:24)"
  }
];

// src/server/spotify-client.ts
var SpotifyService = class {
  constructor() {
    this.rateLimitResetTime = 0;
    this.rateLimitSlowMode = false;
    this.clientId = process.env.SPOTIFY_CLIENT_ID || "";
    this.clientSecret = process.env.SPOTIFY_CLIENT_SECRET || "";
  }
  isConfigured() {
    return Boolean(this.clientId);
  }
  getClientId() {
    return this.clientId;
  }
  setCredentials(clientId, clientSecret) {
    this.clientId = clientId.trim();
    if (clientSecret !== void 0) {
      this.clientSecret = clientSecret.trim();
    }
  }
  isRateLimited() {
    return Date.now() < this.rateLimitResetTime;
  }
  getRateLimitSlowMode() {
    return this.rateLimitSlowMode;
  }
  clearRateLimitSlowMode() {
    if (Date.now() > this.rateLimitResetTime + 15e3) {
      this.rateLimitSlowMode = false;
    }
  }
  /**
   * Refreshes access token for the given identity if expired or expiring soon.
   */
  async getValidAccessToken(identity) {
    const user = appStorage.getUser(identity);
    const now = Date.now();
    if (user.spotifyAccessToken && user.spotifyTokenExpiry && user.spotifyTokenExpiry > now) {
      return user.spotifyAccessToken;
    }
    const refreshToken = appStorage.getDecryptedRefreshToken(identity);
    if (!refreshToken) {
      return null;
    }
    try {
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: this.clientId
      });
      const headers = {
        "Content-Type": "application/x-www-form-urlencoded"
      };
      if (this.clientSecret) {
        const basicAuth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64");
        headers["Authorization"] = `Basic ${basicAuth}`;
      }
      const res = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers,
        body: body.toString()
      });
      if (!res.ok) {
        const text = await res.text();
        console.error(`Token refresh failed for ${identity} [${res.status}]:`, text);
        if (res.status === 400 || res.status === 401) {
          appStorage.updateUser(identity, { spotifyAccessToken: void 0, spotifyTokenExpiry: 0 });
        }
        return null;
      }
      const data = await res.json();
      const newAccessToken = data.access_token;
      const newRefreshToken = data.refresh_token || refreshToken;
      const expiresIn = data.expires_in || 3600;
      appStorage.storeSpotifyTokens(identity, newAccessToken, newRefreshToken, expiresIn);
      return newAccessToken;
    } catch (err) {
      console.error(`Network error refreshing token for ${identity}:`, err);
      return null;
    }
  }
  /**
   * Generic authenticated Spotify API fetcher with rate limit and error translation.
   */
  async spotifyFetch(identity, endpoint, options = {}) {
    if (this.isRateLimited()) {
      const waitSec = Math.ceil((this.rateLimitResetTime - Date.now()) / 1e3);
      return {
        data: null,
        error: {
          status: 429,
          message: `Spotify rate limited. Waiting ${waitSec}s.`,
          code: "RATE_LIMITED",
          retryAfterSeconds: waitSec
        },
        rttMs: 0
      };
    }
    const token = await this.getValidAccessToken(identity);
    if (!token) {
      return {
        data: null,
        error: {
          status: 401,
          message: `${identity} Spotify session expired. Please tap 'Reconnect Spotify'.`,
          code: "AUTH_EXPIRED"
        },
        rttMs: 0
      };
    }
    const tStart = Date.now();
    try {
      const headers = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...options.headers || {}
      };
      const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
        ...options,
        headers
      });
      const rttMs = Date.now() - tStart;
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get("Retry-After") || "5", 10);
        this.rateLimitResetTime = Date.now() + retryAfter * 1e3;
        this.rateLimitSlowMode = true;
        return {
          data: null,
          error: {
            status: 429,
            message: `Spotify quota limit hit. Slowing sync for ${retryAfter}s.`,
            code: "RATE_LIMITED",
            retryAfterSeconds: retryAfter
          },
          rttMs
        };
      }
      if (res.status === 204) {
        return { data: null, rttMs };
      }
      if (!res.ok) {
        let errBody = {};
        try {
          errBody = await res.json();
        } catch {
        }
        const msg = errBody?.error?.message || res.statusText;
        let code = void 0;
        if (res.status === 404 && endpoint.includes("/player")) {
          code = "NO_ACTIVE_DEVICE";
        } else if (res.status === 403) {
          if (msg.toLowerCase().includes("premium")) {
            code = "NOT_PREMIUM";
          } else {
            code = "FORBIDDEN_USER";
          }
        } else if (res.status === 401) {
          code = "AUTH_EXPIRED";
        }
        return {
          data: null,
          error: {
            status: res.status,
            message: msg,
            code
          },
          rttMs
        };
      }
      const data = await res.json();
      return { data, rttMs };
    } catch (err) {
      const rttMs = Date.now() - tStart;
      return {
        data: null,
        error: {
          status: 0,
          message: err.message || "Network error reaching Spotify API"
        },
        rttMs
      };
    }
  }
  /**
   * Retrieves user's profile to verify Premium status and display name.
   */
  async getProfile(identity) {
    const { data, error } = await this.spotifyFetch(identity, "/me");
    if (error || !data) return null;
    const isPremium = data.product === "premium";
    const displayName = data.display_name || identity;
    appStorage.updateUser(identity, {
      spotifyDisplayName: displayName,
      spotifyIsPremium: isPremium
    });
    return { displayName, isPremium };
  }
  /**
   * Gets list of Spotify Connect devices for identity.
   */
  async getDevices(identity) {
    const { data, error } = await this.spotifyFetch(identity, "/me/player/devices");
    if (error) return { devices: [], error };
    return { devices: data?.devices || [] };
  }
  /**
   * Gets current playback state for identity.
   */
  async getPlaybackState(identity) {
    const { data, error } = await this.spotifyFetch(identity, "/me/player");
    if (error) return { state: null, error };
    return { state: data };
  }
  /**
   * Starts playback on a user's device with latency compensation.
   */
  async play(identity, options = {}) {
    const user = appStorage.getUser(identity);
    const targetDeviceId = options.deviceId || user.deviceId;
    const query = targetDeviceId ? `?device_id=${encodeURIComponent(targetDeviceId)}` : "";
    const rttCompensation = Math.max(0, Math.floor((options.measuredRttMs || 150) / 2));
    const targetPositionMs = (options.positionMs || 0) + rttCompensation;
    const body = {
      position_ms: targetPositionMs
    };
    if (options.spotifyUri) {
      body.uris = [options.spotifyUri];
    }
    const { error, rttMs } = await this.spotifyFetch(identity, `/me/player/play${query}`, {
      method: "PUT",
      body: JSON.stringify(body)
    });
    if (error) {
      return { success: false, error, compensatedPositionMs: targetPositionMs };
    }
    return { success: true, compensatedPositionMs: targetPositionMs };
  }
  /**
   * Pauses playback on target device.
   */
  async pause(identity, deviceId) {
    const user = appStorage.getUser(identity);
    const targetDeviceId = deviceId || user.deviceId;
    const query = targetDeviceId ? `?device_id=${encodeURIComponent(targetDeviceId)}` : "";
    const { error } = await this.spotifyFetch(identity, `/me/player/pause${query}`, {
      method: "PUT"
    });
    return { success: !error, error };
  }
  /**
   * Seeks to a specific position in milliseconds.
   */
  async seek(identity, positionMs, deviceId) {
    const user = appStorage.getUser(identity);
    const targetDeviceId = deviceId || user.deviceId;
    const queryParams = new URLSearchParams({
      position_ms: positionMs.toString(),
      ...targetDeviceId ? { device_id: targetDeviceId } : {}
    });
    const { error } = await this.spotifyFetch(identity, `/me/player/seek?${queryParams.toString()}`, {
      method: "PUT"
    });
    return { success: !error, error };
  }
  /**
   * Searches for tracks in Spotify Development Mode (limited to 10 results).
   */
  async searchTracks(identity, query) {
    if (!query.trim()) return [];
    const uriMatch = query.match(/spotify:track:([a-zA-Z0-9]+)/);
    const linkMatch = query.match(/open\.spotify\.com\/track\/([a-zA-Z0-9]+)/);
    const trackId = uriMatch ? uriMatch[1] : linkMatch ? linkMatch[1] : null;
    if (trackId) {
      const { data: data2, error } = await this.spotifyFetch(identity, `/tracks/${trackId}`);
      if (data2 && !error) {
        return [data2];
      }
    }
    const encoded = encodeURIComponent(query);
    const { data } = await this.spotifyFetch(identity, `/search?q=${encoded}&type=track&limit=10`);
    return data?.tracks?.items || [];
  }
};
var spotifyService = new SpotifyService();

// src/server/sync-server.ts
var SyncServer = class {
  constructor() {
    this.wss = null;
    this.clients = /* @__PURE__ */ new Map();
    this.pollingTimer = null;
    this.livenessTimer = null;
    this.lastFollowerDriftCheckTime = 0;
    this.lastSpotifyCommandRtt = 120;
  }
  init(wss2) {
    this.wss = wss2;
    this.wss.on("connection", (ws, req) => {
      this.handleConnection(ws, req);
    });
    this.startSpotifyPollingLoop();
    this.startLivenessMonitor();
    this.startPlaybackAutoplayMonitor();
  }
  startLivenessMonitor() {
    if (this.livenessTimer) clearInterval(this.livenessTimer);
    this.livenessTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, client] of this.clients.entries()) {
        const isClosed = client.ws.readyState !== WebSocket.OPEN;
        const isTimedOut = now - client.lastHeartbeat > 9e3;
        if (isClosed || isTimedOut) {
          try {
            client.ws.terminate();
          } catch {
          }
          this.clients.delete(id);
          changed = true;
        }
      }
      if (changed) {
        this.broadcastState();
      }
    }, 2500);
  }
  startPlaybackAutoplayMonitor() {
    setInterval(() => {
      const state = appStorage.getSessionState();
      if (!state.playing || state.track.sourceType === "spotify") return;
      const now = Date.now();
      const elapsed = Math.max(0, now - state.serverTime);
      const currentPos = state.positionMs + elapsed;
      if (state.track.durationMs > 0 && currentPos >= state.track.durationMs) {
        const currentIdx = ROMANTIC_55_PLAYLIST.findIndex((t) => t.id === state.track.id);
        const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % ROMANTIC_55_PLAYLIST.length;
        const nextTrack = ROMANTIC_55_PLAYLIST[nextIdx];
        const newState = {
          ...state,
          track: nextTrack,
          positionMs: 0,
          serverTime: now,
          playing: true,
          rev: state.rev + 1
        };
        appStorage.setSessionState(newState);
        this.broadcastState();
      }
    }, 1e3);
  }
  handleConnection(ws, req) {
    let clientIdentity = null;
    ws.on("message", async (raw) => {
      if (raw.length > 32 * 1024) {
        ws.send(JSON.stringify({ type: "error", message: "Message payload too large" }));
        return;
      }
      let data;
      try {
        data = JSON.parse(raw.toString("utf-8"));
      } catch {
        ws.send(JSON.stringify({ type: "error", message: "Invalid JSON payload" }));
        return;
      }
      if (data.type === "auth") {
        const identity = data.identity;
        const secret = String(data.pairingSecret || "");
        if (identity !== "SAKSHAM" && identity !== "HER") {
          ws.send(JSON.stringify({ type: "auth_result", success: false, error: "Unknown identity" }));
          ws.close(4001, "Unauthorized identity");
          return;
        }
        if (!appStorage.verifyPairingSecret(secret)) {
          ws.send(JSON.stringify({ type: "auth_result", success: false, error: "Invalid pairing secret" }));
          ws.close(4002, "Invalid pairing secret");
          return;
        }
        clientIdentity = identity;
        const existing = this.clients.get(identity);
        if (existing && existing.ws !== ws) {
          try {
            existing.ws.close(4e3, "Replaced by newer session");
          } catch {
          }
        }
        this.clients.set(identity, {
          ws,
          identity,
          lastMessageTime: Date.now(),
          lastHeartbeat: Date.now(),
          messageCountWindow: 0
        });
        ws.send(JSON.stringify({
          type: "auth_result",
          success: true,
          identity
        }));
        this.broadcastState();
        return;
      }
      if (!clientIdentity) {
        ws.send(JSON.stringify({ type: "error", message: "Not authenticated" }));
        return;
      }
      const client = this.clients.get(clientIdentity);
      if (!client) return;
      const now = Date.now();
      client.lastHeartbeat = now;
      if (now - client.lastMessageTime > 1e3) {
        client.lastMessageTime = now;
        client.messageCountWindow = 0;
      }
      client.messageCountWindow++;
      if (client.messageCountWindow > 30) {
        ws.send(JSON.stringify({ type: "error", message: "Rate limit exceeded (too many messages)" }));
        return;
      }
      if (data.type === "ping") {
        client.lastHeartbeat = Date.now();
        ws.send(JSON.stringify({
          type: "pong",
          t0: data.t0,
          serverNow: Date.now()
        }));
        return;
      }
      if (data.type === "set_choice" || data.type === "set_player") {
        const choice = data.player || data.choice;
        if (choice !== "SAKSHAM" && choice !== "HER") return;
        const currentState = appStorage.getSessionState();
        const newState = updateChoice(currentState, clientIdentity, choice, Date.now());
        appStorage.setSessionState(newState);
        this.broadcastState();
        return;
      }
      if (data.type === "mutate_playback") {
        const mutation = data.mutation;
        if (mutation.type === "change_track" && mutation.track) {
          const canonical = ROMANTIC_55_PLAYLIST.find((t) => t.id === mutation.track?.id);
          if (canonical) {
            mutation.track = {
              ...canonical,
              durationMs: canonical.durationMs,
              audioUrl: canonical.audioUrl
            };
          }
        }
        const currentState = appStorage.getSessionState();
        const result = applyPlaybackMutation(currentState, mutation, clientIdentity, Date.now());
        if (!result.success) {
          ws.send(JSON.stringify({
            type: "mutation_rejected",
            error: result.error
          }));
          return;
        }
        appStorage.setSessionState(result.newState);
        this.broadcastState();
        if (result.newState.track.sourceType === "spotify") {
          this.dispatchSpotifyMutation(result.newState, mutation);
        }
        return;
      }
      if (data.type === "update_battery" && data.battery) {
        const rawBat = data.battery;
        const level = Math.max(0, Math.min(100, Math.round(Number(rawBat.level) || 0)));
        const charging = Boolean(rawBat.charging);
        const isLowPowerMode = Boolean(rawBat.isLowPowerMode);
        const isManual = Boolean(rawBat.isManual);
        appStorage.updateUser(clientIdentity, {
          battery: {
            level,
            charging,
            isLowPowerMode,
            isManual,
            updatedAt: Date.now()
          }
        });
        this.broadcastState();
        return;
      }
    });
    ws.on("close", () => {
      if (clientIdentity && this.clients.get(clientIdentity)?.ws === ws) {
        this.clients.delete(clientIdentity);
        this.broadcastState();
      }
    });
    ws.on("error", (err) => {
      console.warn(`WebSocket error on client [${clientIdentity}]:`, err);
    });
  }
  broadcastState(extraNotice) {
    const sessionState = appStorage.getSessionState();
    const now = Date.now();
    const sakshamClient = this.clients.get("SAKSHAM");
    const herClient = this.clients.get("HER");
    const partnerConnected = {
      SAKSHAM: Boolean(
        sakshamClient && sakshamClient.ws.readyState === WebSocket.OPEN && now - sakshamClient.lastHeartbeat < 1e4
      ),
      HER: Boolean(
        herClient && herClient.ws.readyState === WebSocket.OPEN && now - herClient.lastHeartbeat < 1e4
      )
    };
    const isSlowMode = spotifyService.getRateLimitSlowMode();
    const notice = extraNotice || (isSlowMode ? { message: "Sync slowed (rate limit)", level: "warning" } : void 0);
    const payload = JSON.stringify({
      type: "sync_state",
      sessionState,
      partners: partnerConnected,
      batteries: {
        SAKSHAM: appStorage.getUser("SAKSHAM").battery || null,
        HER: appStorage.getUser("HER").battery || null
      },
      notice,
      users: {
        SAKSHAM: {
          spotifyConnected: Boolean(appStorage.getUser("SAKSHAM").spotifyAccessToken),
          spotifyDisplayName: appStorage.getUser("SAKSHAM").spotifyDisplayName,
          spotifyIsPremium: appStorage.getUser("SAKSHAM").spotifyIsPremium,
          deviceName: appStorage.getUser("SAKSHAM").deviceName
        },
        HER: {
          spotifyConnected: Boolean(appStorage.getUser("HER").spotifyAccessToken),
          spotifyDisplayName: appStorage.getUser("HER").spotifyDisplayName,
          spotifyIsPremium: appStorage.getUser("HER").spotifyIsPremium,
          deviceName: appStorage.getUser("HER").deviceName
        }
      }
    });
    for (const [_, client] of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(payload);
        } catch {
        }
      }
    }
  }
  /**
   * Dispatches Spotify playback changes to devices for both accounts.
   * Since iOS suspends background web tabs, the server dispatches directly via Spotify Connect!
   */
  async dispatchSpotifyMutation(state, mutation) {
    if (!state.controller) return;
    const controller = state.controller;
    const follower = controller === "SAKSHAM" ? "HER" : "SAKSHAM";
    const trackUri = state.track.spotifyUri;
    const tStart = Date.now();
    try {
      if (mutation.type === "play") {
        const playPromises = [
          spotifyService.play(controller, {
            spotifyUri: trackUri,
            positionMs: state.positionMs,
            measuredRttMs: this.lastSpotifyCommandRtt
          }),
          spotifyService.play(follower, {
            spotifyUri: trackUri,
            positionMs: state.positionMs,
            measuredRttMs: this.lastSpotifyCommandRtt
          })
        ];
        const [ctrlRes, fllwRes] = await Promise.all(playPromises);
        this.lastSpotifyCommandRtt = Math.max(50, Date.now() - tStart);
        if (ctrlRes.error?.code === "UNAVAILABLE" || fllwRes.error?.code === "UNAVAILABLE") {
          const failedUser = ctrlRes.error?.code === "UNAVAILABLE" ? controller : follower;
          await Promise.all([
            spotifyService.pause(controller),
            spotifyService.pause(follower)
          ]);
          this.broadcastState({
            message: `Track unavailable on ${failedUser}'s Spotify account. Playback stopped.`,
            level: "error"
          });
        }
      } else if (mutation.type === "pause") {
        await Promise.all([
          spotifyService.pause(controller),
          spotifyService.pause(follower)
        ]);
      } else if (mutation.type === "seek") {
        const targetPos = mutation.positionMs || 0;
        await Promise.all([
          spotifyService.seek(controller, targetPos),
          spotifyService.seek(follower, targetPos)
        ]);
      } else if (mutation.type === "change_track") {
        if (trackUri) {
          await Promise.all([
            spotifyService.play(controller, { spotifyUri: trackUri, positionMs: 0 }),
            spotifyService.play(follower, { spotifyUri: trackUri, positionMs: 0 })
          ]);
        }
      }
    } catch (err) {
      console.error("Error dispatching Spotify mutation:", err);
    }
  }
  /**
   * Background polling loop:
   * Polls controller's Spotify player state every 4 seconds to detect manual in-app Spotify changes.
   * Performs follower drift check at most once per 10 seconds.
   */
  startSpotifyPollingLoop() {
    if (this.pollingTimer) clearInterval(this.pollingTimer);
    this.pollingTimer = setInterval(async () => {
      const state = appStorage.getSessionState();
      if (!state.controller || state.track.sourceType !== "spotify") {
        return;
      }
      const controller = state.controller;
      const follower = controller === "SAKSHAM" ? "HER" : "SAKSHAM";
      const { state: ctrlSpotifyState, error } = await spotifyService.getPlaybackState(controller);
      if (error?.status === 429) {
        this.broadcastState({
          message: "Sync slowed (rate limit)",
          level: "warning"
        });
        return;
      }
      if (ctrlSpotifyState) {
        let stateChanged = false;
        const now2 = Date.now();
        if (ctrlSpotifyState.is_playing !== state.playing) {
          state.playing = ctrlSpotifyState.is_playing;
          state.positionMs = ctrlSpotifyState.progress_ms;
          state.serverTime = now2;
          state.rev++;
          stateChanged = true;
          if (state.playing) {
            spotifyService.play(follower, {
              spotifyUri: state.track.spotifyUri,
              positionMs: state.positionMs,
              measuredRttMs: this.lastSpotifyCommandRtt
            });
          } else {
            spotifyService.pause(follower);
          }
        } else if (state.playing) {
          const expectedPos = state.positionMs + (now2 - state.serverTime);
          const diff = Math.abs(ctrlSpotifyState.progress_ms - expectedPos);
          if (diff > 3e3) {
            state.positionMs = ctrlSpotifyState.progress_ms;
            state.serverTime = now2;
            state.rev++;
            stateChanged = true;
            spotifyService.seek(follower, state.positionMs);
          }
        }
        if (ctrlSpotifyState.item && ctrlSpotifyState.item.uri && ctrlSpotifyState.item.uri !== state.track.spotifyUri) {
          const item = ctrlSpotifyState.item;
          state.track = {
            id: item.id,
            title: item.name,
            artist: item.artists.map((a) => a.name).join(", "),
            durationMs: item.duration_ms,
            albumArtUrl: item.album?.images?.[0]?.url,
            sourceType: "spotify",
            spotifyUri: item.uri
          };
          state.positionMs = ctrlSpotifyState.progress_ms;
          state.serverTime = now2;
          state.rev++;
          stateChanged = true;
          spotifyService.play(follower, {
            spotifyUri: item.uri,
            positionMs: state.positionMs,
            measuredRttMs: this.lastSpotifyCommandRtt
          });
        }
        if (stateChanged) {
          appStorage.setSessionState(state);
          this.broadcastState();
        }
      }
      const now = Date.now();
      if (state.playing && now - this.lastFollowerDriftCheckTime >= 1e4) {
        this.lastFollowerDriftCheckTime = now;
        const { state: followerSpotifyState } = await spotifyService.getPlaybackState(follower);
        if (followerSpotifyState && followerSpotifyState.is_playing) {
          const targetFollowerPos = state.positionMs + (now - state.serverTime);
          const followerDrift = followerSpotifyState.progress_ms - targetFollowerPos;
          if (Math.abs(followerDrift) > 1500) {
            spotifyService.seek(follower, targetFollowerPos);
          }
        }
      }
    }, 4e3);
  }
};
var syncServer = new SyncServer();

// src/server/test-tone-generator.ts
var cachedWavBuffer = null;
function getCalibratedTestToneWav() {
  if (cachedWavBuffer) {
    return cachedWavBuffer;
  }
  const sampleRate = 44100;
  const numChannels = 1;
  const bytesPerSample = 2;
  const durationSeconds = 60;
  const totalSamples = sampleRate * durationSeconds;
  const dataSize = totalSamples * numChannels * bytesPerSample;
  const headerSize = 44;
  const buffer = Buffer.alloc(headerSize + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * bytesPerSample, 28);
  buffer.writeUInt16LE(numChannels * bytesPerSample, 32);
  buffer.writeUInt16LE(bytesPerSample * 8, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  let offset = headerSize;
  const twoPi = 2 * Math.PI;
  for (let i = 0; i < totalSamples; i++) {
    const time = i / sampleRate;
    const secondFraction = time - Math.floor(time);
    const currentSecond = Math.floor(time);
    let sample = 0;
    const drone = Math.sin(twoPi * 220 * time) * 0.04;
    sample += drone;
    if (secondFraction < 0.04) {
      const clickProgress = secondFraction / 0.04;
      const env = Math.exp(-clickProgress * 7);
      const isFiveSec = currentSecond % 5 === 0;
      const clickFreq = isFiveSec ? 1800 : 1200;
      const click = Math.sin(twoPi * clickFreq * time) * env * 0.75;
      sample += click;
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    const intSample = Math.round(clamped * 32767);
    buffer.writeInt16LE(intSample, offset);
    offset += 2;
  }
  cachedWavBuffer = buffer;
  return buffer;
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var app = express();
var server = http.createServer(app);
var PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3e3;
app.use(express.json());
app.use(
  "/tracks",
  express.static(path2.resolve(__dirname, "public/tracks"), {
    acceptRanges: true,
    maxAge: "7d",
    setHeaders: (res, filePath) => {
      if (filePath.endsWith(".mp4")) {
        res.setHeader("Content-Type", "audio/mp4");
      }
    }
  })
);
var pkceStore = /* @__PURE__ */ new Map();
setInterval(() => {
  const now = Date.now();
  for (const [state, entry] of pkceStore.entries()) {
    if (now - entry.timestamp > 10 * 60 * 1e3) {
      pkceStore.delete(state);
    }
  }
}, 5 * 60 * 1e3);
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    serverNow: Date.now(),
    uptime: process.uptime(),
    spotifyConfigured: spotifyService.isConfigured()
  });
});
app.get("/api/test-tone.wav", (req, res) => {
  const wavBuffer = getCalibratedTestToneWav();
  const totalLength = wavBuffer.length;
  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const parts = rangeHeader.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : totalLength - 1;
    if (start >= totalLength || end >= totalLength) {
      res.status(416).set("Content-Range", `bytes */${totalLength}`).end();
      return;
    }
    const chunk = wavBuffer.subarray(start, end + 1);
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${totalLength}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunk.length,
      "Content-Type": "audio/wav",
      "Cache-Control": "public, max-age=3600"
    });
    res.end(chunk);
  } else {
    res.writeHead(200, {
      "Content-Length": totalLength,
      "Accept-Ranges": "bytes",
      "Content-Type": "audio/wav",
      "Cache-Control": "public, max-age=3600"
    });
    res.end(wavBuffer);
  }
});
app.post("/api/auth/pair", (req, res) => {
  const { pairingSecret, identity } = req.body;
  if (!pairingSecret || typeof pairingSecret !== "string") {
    res.status(400).json({ success: false, error: "Pairing secret required" });
    return;
  }
  if (pairingSecret.length < 16) {
    res.status(400).json({
      success: false,
      error: "Pairing secret must be at least 16 characters long for security"
    });
    return;
  }
  const isValid = appStorage.verifyPairingSecret(pairingSecret);
  if (!isValid) {
    res.status(401).json({
      success: false,
      error: "Incorrect pairing secret. Please check the secret on your partner\u2019s device."
    });
    return;
  }
  res.json({
    success: true,
    identity,
    message: "Pairing verified successfully"
  });
});
app.get("/api/spotify/status", (req, res) => {
  res.json({
    configured: spotifyService.isConfigured(),
    clientId: spotifyService.getClientId(),
    users: {
      SAKSHAM: {
        connected: Boolean(appStorage.getUser("SAKSHAM").spotifyAccessToken),
        displayName: appStorage.getUser("SAKSHAM").spotifyDisplayName,
        isPremium: appStorage.getUser("SAKSHAM").spotifyIsPremium,
        deviceId: appStorage.getUser("SAKSHAM").deviceId,
        deviceName: appStorage.getUser("SAKSHAM").deviceName
      },
      HER: {
        connected: Boolean(appStorage.getUser("HER").spotifyAccessToken),
        displayName: appStorage.getUser("HER").spotifyDisplayName,
        isPremium: appStorage.getUser("HER").spotifyIsPremium,
        deviceId: appStorage.getUser("HER").deviceId,
        deviceName: appStorage.getUser("HER").deviceName
      }
    }
  });
});
app.post("/api/spotify/config", (req, res) => {
  const { clientId, clientSecret } = req.body;
  if (!clientId || typeof clientId !== "string") {
    res.status(400).json({ error: "Valid clientId is required" });
    return;
  }
  spotifyService.setCredentials(clientId, clientSecret);
  res.json({ success: true, clientId: spotifyService.getClientId(), configured: spotifyService.isConfigured() });
});
app.post("/api/spotify/pkce/register", (req, res) => {
  const { state, verifier, identity } = req.body;
  if (!state || !verifier || !identity) {
    res.status(400).json({ error: "Missing parameters" });
    return;
  }
  pkceStore.set(state, { verifier, identity, timestamp: Date.now() });
  res.json({ success: true });
});
app.get(["/auth/spotify/callback", "/auth/spotify/callback/"], (req, res) => {
  const code = req.query.code || "";
  const state = req.query.state || "";
  const error = req.query.error || "";
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Spotify Sync Authorization</title>
        <style>
          body {
            background-color: #0a0a0a;
            color: #ffffff;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100vh;
            margin: 0;
            padding: 16px;
            box-sizing: border-box;
          }
          .card {
            background: #171717;
            border: 1px solid #262626;
            border-radius: 20px;
            padding: 32px 24px;
            text-align: center;
            max-width: 360px;
            width: 100%;
            box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5);
          }
          .icon {
            width: 52px;
            height: 52px;
            border-radius: 50%;
            background: ${error ? "#450a0a" : "#052e16"};
            color: ${error ? "#ef4444" : "#10b981"};
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 26px;
            margin: 0 auto 16px;
            border: 1px solid ${error ? "#7f1d1d" : "#14532d"};
          }
          h2 { margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #fff; }
          p { margin: 0; font-size: 13px; color: #a3a3a3; line-height: 1.5; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="icon">${error ? "\u2715" : "\u2713"}</div>
          <h2>${error ? "Authentication Cancelled" : "Spotify Connected!"}</h2>
          <p>${error ? error : "Synchronizing your account with SyncTwo... This window will close automatically."}</p>
        </div>
        <script>
          (function() {
            var payload = {
              type: 'SPOTIFY_AUTH_CALLBACK',
              code: ${JSON.stringify(code)},
              state: ${JSON.stringify(state)},
              error: ${JSON.stringify(error)}
            };
            if (window.opener) {
              window.opener.postMessage(payload, '*');
              setTimeout(function() {
                window.close();
              }, 800);
            } else {
              setTimeout(function() {
                window.location.href = '/';
              }, 1200);
            }
          })();
        </script>
      </body>
    </html>
  `);
});
app.post("/api/spotify/callback", async (req, res) => {
  const { code, state, redirectUri } = req.body;
  if (!code || !state) {
    res.status(400).json({ error: "Missing code or state" });
    return;
  }
  const pkceEntry = pkceStore.get(state);
  if (!pkceEntry) {
    res.status(400).json({ error: "Invalid or expired PKCE state. Please try connecting again." });
    return;
  }
  pkceStore.delete(state);
  const { verifier, identity } = pkceEntry;
  const clientId = spotifyService.getClientId();
  try {
    const params = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier
    });
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });
    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      res.status(tokenRes.status).json({ error: `Token exchange failed: ${errText}` });
      return;
    }
    const tokenData = await tokenRes.json();
    appStorage.storeSpotifyTokens(
      identity,
      tokenData.access_token,
      tokenData.refresh_token,
      tokenData.expires_in || 3600
    );
    const profile = await spotifyService.getProfile(identity);
    syncServer.broadcastState();
    res.json({
      success: true,
      identity,
      displayName: profile?.displayName || identity,
      isPremium: profile?.isPremium ?? false
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Failed exchanging Spotify token" });
  }
});
app.get("/api/spotify/devices", async (req, res) => {
  const identity = req.query.identity;
  if (identity !== "SAKSHAM" && identity !== "HER") {
    res.status(400).json({ error: "Valid identity required" });
    return;
  }
  const { devices, error } = await spotifyService.getDevices(identity);
  if (error) {
    res.status(error.status || 500).json({ error: error.message, code: error.code });
    return;
  }
  res.json({ devices });
});
app.post("/api/spotify/device", (req, res) => {
  const { identity, deviceId, deviceName } = req.body;
  if (identity !== "SAKSHAM" && identity !== "HER" || !deviceId) {
    res.status(400).json({ error: "Valid identity and deviceId required" });
    return;
  }
  appStorage.updateUser(identity, { deviceId, deviceName: deviceName || "Spotify Phone" });
  syncServer.broadcastState();
  res.json({ success: true, deviceId, deviceName });
});
app.get("/api/spotify/search", async (req, res) => {
  const identity = req.query.identity || "SAKSHAM";
  const q = String(req.query.q || "");
  if (!q.trim()) {
    res.json({ tracks: [] });
    return;
  }
  try {
    const tracks = await spotifyService.searchTracks(identity, q);
    res.json({ tracks });
  } catch (err) {
    res.status(500).json({ error: err.message || "Search failed" });
  }
});
app.post("/api/spotify/disconnect", (req, res) => {
  const { identity } = req.body;
  if (identity === "SAKSHAM" || identity === "HER") {
    appStorage.disconnectSpotify(identity);
    syncServer.broadcastState();
    res.json({ success: true });
  } else {
    res.status(400).json({ error: "Invalid identity" });
  }
});
app.post("/api/source/switch", (req, res) => {
  const { sourceType } = req.body;
  const currentState = appStorage.getSessionState();
  if (sourceType === "test") {
    const newState = {
      ...currentState,
      track: DEFAULT_TEST_TRACK,
      positionMs: 0,
      playing: false,
      serverTime: Date.now(),
      rev: currentState.rev + 1
    };
    appStorage.setSessionState(newState);
    syncServer.broadcastState();
    res.json({ success: true, track: DEFAULT_TEST_TRACK });
  } else {
    res.json({ success: true });
  }
});
var wss = new WebSocketServer2({ noServer: true });
syncServer.init(wss);
server.on("upgrade", (request, socket, head) => {
  const pathname = new URL(request.url || "", `http://${request.headers.host}`).pathname;
  if (pathname === "/ws") {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
  } else {
    socket.destroy();
  }
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path2.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path2.resolve(distPath, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`SyncTwo server running on http://0.0.0.0:${PORT} [${isProd ? "production" : "development"}]`);
  });
}
startServer();
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
