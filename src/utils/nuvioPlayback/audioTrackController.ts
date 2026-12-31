export interface AudibleTrackDescriptor {
  lang?: string;
  language?: string;
  name?: string;
  label?: string;
  audioCodec?: string;
  codec?: string;
  characteristics?: string;
}

const LANGUAGE_NAME_TABLE: Array<[string, string]> = [
  ['en', 'English'],
  ['hi', 'Hindi'],
  ['ur', 'Urdu'],
  ['pa', 'Punjabi'],
  ['ar', 'Arabic'],
  ['fr', 'French'],
  ['es', 'Spanish'],
  ['de', 'German'],
  ['pt', 'Portuguese'],
  ['it', 'Italian'],
  ['tr', 'Turkish'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['zh', 'Chinese'],
  ['ru', 'Russian'],
  ['pl', 'Polish'],
  ['nl', 'Dutch'],
  ['sv', 'Swedish'],
  ['id', 'Indonesian'],
  ['th', 'Thai'],
  ['vi', 'Vietnamese']
];

const ISO3_TO_ISO1: Record<string, string> = {
  eng: 'en',
  hin: 'hi',
  urd: 'ur',
  pan: 'pa',
  ara: 'ar',
  fra: 'fr',
  fre: 'fr',
  spa: 'es',
  deu: 'de',
  ger: 'de',
  por: 'pt',
  ita: 'it',
  tur: 'tr',
  jpn: 'ja',
  kor: 'ko',
  zho: 'zh',
  chi: 'zh',
  rus: 'ru',
  pol: 'pl',
  nld: 'nl',
  dut: 'nl',
  swe: 'sv',
  ind: 'id',
  tha: 'th',
  vie: 'vi'
};

export function normalizeAudioLangCode(raw: string): string {
  const clean = String(raw || '').toLowerCase().trim();
  if (!clean) return '';
  const exactName = LANGUAGE_NAME_TABLE.find(([, name]) => name.toLowerCase() === clean)?.[0];
  if (exactName) return exactName;
  const primary = clean.split(/[-_]/)[0];
  return ISO3_TO_ISO1[primary] || primary;
}

export function findBestAudioTrackIndex(
  tracks: AudibleTrackDescriptor[],
  preferredLang: string,
  isCodecSupported?: (codec: string) => boolean
): number {
  if (!tracks.length || preferredLang === 'auto') return -1;
  const targetLang = normalizeAudioLangCode(preferredLang);
  const targetName = LANGUAGE_NAME_TABLE.find(([code]) => code === targetLang)?.[1].toLowerCase();

  const ranked = tracks
    .map((track, index) => {
      const code = normalizeAudioLangCode(track.lang || track.language || '');
      const label = track.name || track.label || '';
      const isUndetermined = ['', 'und', 'unknown', 'mul', 'zxx'].includes(code);
      const matchesNameWord = Boolean(targetName && new RegExp(`\\b${targetName}\\b`, 'i').test(label));
      const matchesToken = label
        .split(/[\s()[\],/]+/)
        .some(token => normalizeAudioLangCode(token) === targetLang);
      const match = code === targetLang || (isUndetermined && (matchesNameWord || matchesToken));
      const codec = track.audioCodec || track.codec;
      const codecSupport = codec && isCodecSupported ? isCodecSupported(codec) : undefined;
      const isCommentary = /commentary|description|descriptive|describes-video|visually\.impaired/i.test(
        `${label} ${track.characteristics || ''}`
      );
      const score =
        (codecSupport === false ? 100 : codecSupport === true ? 0 : 1) +
        (isCommentary ? 20 : 0);
      return { index, match, score };
    })
    .filter(item => item.match)
    .sort((a, b) => a.score - b.score || a.index - b.index);

  return ranked[0]?.index ?? -1;
}

export interface AudioTrackController {
  setManual: (manual: boolean) => void;
  isManual: () => boolean;
  update: (
    tracks: AudibleTrackDescriptor[],
    preferredLang: string,
    currentIndex: number,
    onSelect: (index: number) => void,
    isCodecSupported?: (codec: string) => boolean
  ) => number;
}

/**
 * Stateful audio-track controller matching nuviostreamx.com (Oa):
 * respects manual user overrides and caps automatic track switches to prevent loops.
 */
export function createAudioTrackController(): AudioTrackController {
  let manual = false;
  let updating = false;
  let autoCount = 0;

  return {
    setManual(nextManual: boolean) {
      manual = nextManual;
      if (!nextManual) autoCount = 0;
    },
    isManual() {
      return manual;
    },
    update(tracks, preferredLang, currentIndex, onSelect, isCodecSupported) {
      const targetIndex = findBestAudioTrackIndex(tracks, preferredLang, isCodecSupported);
      if (!manual && !updating && autoCount < 8 && targetIndex >= 0 && targetIndex !== currentIndex) {
        updating = true;
        autoCount += 1;
        try {
          onSelect(targetIndex);
        } finally {
          updating = false;
        }
      }
      return targetIndex;
    }
  };
}
