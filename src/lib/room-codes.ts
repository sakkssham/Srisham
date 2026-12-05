/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const STANDALONE_WORDS = [
  'amber', 'harbor', 'velvet', 'maple', 'orbit', 'cedar', 'meadow', 'lantern',
  'pebble', 'canyon', 'willow', 'breeze', 'indigo', 'cobalt', 'quartz', 'clover',
  'ripple', 'saffron', 'prism', 'feather', 'glimmer', 'summit', 'horizon', 'solstice',
  'orchard', 'compass', 'voyager', 'melody', 'cadence', 'prelude', 'sonata', 'ballad',
  'chorus', 'harmony', 'whisper', 'shimmer', 'twilight', 'daybreak', 'midnight', 'starlight',
  'sunbeam', 'moonbeam', 'raindrop', 'snowfall', 'wildflower', 'lavender', 'rosemary', 'jasmine',
  'marigold', 'magnolia', 'camellia', 'cypress', 'sequoia', 'juniper', 'birchwood', 'chestnut',
  'hazelnut', 'cinnamon', 'cardamom', 'bergamot', 'tangerine', 'apricot', 'nectarine', 'mulberry',
  'blueberry', 'blackberry', 'cranberry', 'persimmon', 'pomegranate', 'clementine', 'honeysuckle', 'dandelion',
  'buttercup', 'sunflower', 'primrose', 'bluebell', 'snowdrop', 'foxglove', 'heather', 'thistle',
  'yarrow', 'verbena', 'chamomile', 'coriander', 'tarragon', 'marjoram', 'sassafras', 'eucalyptus',
  'sandalwood', 'rosewood', 'mahogany', 'sycamore', 'hawthorn', 'alder', 'aspen', 'banyan',
  'acacia', 'bamboo', 'bonsai', 'canopy', 'thicket', 'savanna', 'prairie', 'tundra',
  'glacier', 'fjord', 'lagoon', 'estuary', 'peninsula', 'archipelago', 'atoll', 'shoal',
  'cascade', 'waterfall', 'rivulet', 'brook', 'stream', 'tributary', 'headwater', 'spring',
  'geyser', 'cavern', 'grotto', 'terrace', 'plateau', 'mesa', 'butte', 'ridge',
  'crest', 'saddle', 'pass', 'valley', 'hollow', 'ravine', 'gorge', 'basin',
  'aurora', 'nebula', 'quasar', 'pulsar', 'eclipse', 'equinox', 'zenith', 'nadir',
  'meridian', 'parsec', 'comet', 'meteor', 'asteroid', 'constellation', 'galaxy', 'cosmos',
  'zephyr', 'mistral', 'monsoon', 'cyclone', 'tempest', 'squall', 'drizzle', 'flurry',
  'cirrus', 'cumulus', 'stratus', 'nimbus', 'mirage', 'rainbow', 'sundog', 'corona',
  'citrine', 'garnet', 'peridot', 'topaz', 'emerald', 'sapphire', 'amethyst', 'opal',
  'pearl', 'coral', 'jasper', 'agate', 'onyx', 'obsidian', 'marble', 'granite',
  'basalt', 'slate', 'shale', 'sandstone', 'limestone', 'alabaster', 'porcelain', 'terracotta',
  'copper', 'bronze', 'pewter', 'silver', 'platinum', 'titanium', 'cobalt', 'nickel',
  'velour', 'chiffon', 'cashmere', 'mohair', 'linen', 'cotton', 'flannel', 'tweed',
  'damask', 'brocade', 'tapestry', 'mosaic', 'fresco', 'origami', 'calligraphy', 'watercolor',
  'charcoal', 'pastel', 'etching', 'woodcut', 'lithograph', 'ceramic', 'pottery', 'glasswork',
  'lighthouse', 'windmill', 'footbridge', 'archway', 'courtyard', 'pavilion', 'gazebos', 'veranda',
  'balcony', 'terrace', 'conservatory', 'greenhouse', 'observatory', 'planetarium', 'library', 'atelier',
  'vinyl', 'acoustic', 'electric', 'ambient', 'chamber', 'symphony', 'nocturne', 'serenade',
  'lullaby', 'rhapsody', 'overture', 'interlude', 'crescendo', 'fermata', 'legato', 'staccato',
] as const;

const PREFIXES = [
  'amber', 'azure', 'birch', 'bloom', 'breeze', 'brook', 'calm', 'cedar',
  'clear', 'cloud', 'coral', 'crisp', 'dawn', 'deep', 'drift', 'dusk',
  'echo', 'ember', 'fable', 'fern', 'frost', 'glade', 'gleam', 'gold',
  'haven', 'haze', 'hush', 'iris', 'ivory', 'jade', 'kind', 'lilt',
  'linen', 'lotus', 'lunar', 'lush', 'maple', 'mist', 'moon', 'moss',
  'near', 'north', 'olive', 'opal', 'pale', 'pearl', 'petal', 'pine',
  'plume', 'pure', 'quiet', 'rain', 'reed', 'river', 'rose', 'sage',
  'shore', 'silk', 'slate', 'snow', 'soft', 'solar', 'star', 'warm',
] as const;

const SUFFIXES = [
  'arch', 'bay', 'beam', 'bell', 'bird', 'bluff', 'bough', 'cove',
  'crest', 'dale', 'dew', 'dove', 'dune', 'field', 'finch', 'flame',
  'glen', 'glow', 'grove', 'halo', 'hill', 'isle', 'lake', 'lark',
  'leaf', 'light', 'meadow', 'note', 'oak', 'path', 'peak', 'song',
] as const;

function buildWordlist(): readonly string[] {
  const seen = new Set<string>();
  const words: string[] = [];

  for (const w of STANDALONE_WORDS) {
    if (!seen.has(w)) {
      seen.add(w);
      words.push(w);
    }
  }
  for (const p of PREFIXES) {
    for (const s of SUFFIXES) {
      const combined = `${p}${s}`;
      if (!seen.has(combined)) {
        seen.add(combined);
        words.push(combined);
      }
    }
  }
  return words;
}

export const ROOM_CODE_WORDLIST: readonly string[] = buildWordlist();
export const MIN_CUSTOM_CODE_LENGTH = 16;

const WEAK_COMMON_CODES = new Set([
  'password',
  'password12345678',
  '1234567890123456',
  '0000000000000000',
  'aaaaaaaaaaaaaaaa',
  'qwertyuiopasdfgh',
  'synctwoprivateroom',
]);

function getRandomInt(maxExclusive: number): number {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

/**
 * Generates a high-entropy 4-word room code (2,200+ words => >44 bits entropy).
 */
export function generateRoomCode(wordCount = 4): string {
  const words: string[] = [];
  const list = ROOM_CODE_WORDLIST;
  for (let i = 0; i < wordCount; i++) {
    words.push(list[getRandomInt(list.length)]);
  }
  return words.join('-');
}

export interface RoomCodeStrength {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  reason?: string;
}

export function evaluateRoomCodeStrength(rawCode: string): RoomCodeStrength {
  const code = rawCode.trim();
  if (!code) {
    return { valid: false, score: 0, label: 'Too weak', reason: 'Enter or generate a room code.' };
  }

  const lowered = code.toLowerCase().replace(/\s+/g, '-');
  if (WEAK_COMMON_CODES.has(lowered) || lowered.includes('synctwo-private-key')) {
    return { valid: false, score: 0, label: 'Too weak', reason: 'This code is a known weak phrase. Choose a unique code.' };
  }

  // Check for excessive repeated characters (e.g. aaaaaaaaaaaaaaaa)
  const uniqueChars = new Set(lowered.replace(/[-_\s]/g, '')).size;
  if (uniqueChars < 5) {
    return { valid: false, score: 0, label: 'Too weak', reason: 'Use more varied characters or words.' };
  }

  const wordTokens = lowered.split(/[-_\s]+/).filter((w) => w.length >= 2);
  const hasFourWords = wordTokens.length >= 4 && lowered.length >= 16;

  if (code.length < MIN_CUSTOM_CODE_LENGTH) {
    return {
      valid: false,
      score: 1,
      label: 'Weak',
      reason: `Room code must be at least ${MIN_CUSTOM_CODE_LENGTH} characters (or 4+ words).`,
    };
  }

  let score: 0 | 1 | 2 | 3 | 4 = 2;
  const hasUpper = /[A-Z]/.test(code);
  const hasLower = /[a-z]/.test(code);
  const hasDigit = /\d/.test(code);
  const hasSymbol = /[^A-Za-z0-9]/.test(code);
  const classes = [hasUpper, hasLower, hasDigit, hasSymbol].filter(Boolean).length;

  if (hasFourWords && code.length >= 24) {
    score = 4;
  } else if (hasFourWords || (code.length >= 20 && classes >= 2)) {
    score = 3;
  } else if (code.length >= MIN_CUSTOM_CODE_LENGTH && uniqueChars >= 7) {
    score = 2;
  } else {
    return {
      valid: false,
      score: 1,
      label: 'Weak',
      reason: 'Add another word or mix letters and numbers.',
    };
  }

  const labels: Record<number, RoomCodeStrength['label']> = {
    0: 'Too weak',
    1: 'Weak',
    2: 'Fair',
    3: 'Strong',
    4: 'Very strong',
  };

  return { valid: true, score, label: labels[score] };
}
