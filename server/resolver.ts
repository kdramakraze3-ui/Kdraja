import { db } from './db.js';
import { tmdb } from './tmdb.js';
import { tvdb } from './tvdb.js';
import { IdMapping, NormalizedMedia, NormalizedMediaStub } from './types.js';

export interface ParsedQuery {
  rawQuery: string;
  cleanTitle: string;
  seasonHint?: number;
  episodeHint?: number;
  yearHint?: number;
  mediaTypeHint?: 'movie' | 'tv';
  isAnimeHint?: boolean;
}

export interface CandidateTitle {
  canonicalTitle: string;
  mediaType: 'movie' | 'tv';
  year?: number;
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  distinctionNote?: string;
}

export interface ResolveQuery {
  title: string;
  mediaType?: 'movie' | 'tv';
  year?: number;
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  allowCandidates?: boolean;
}

export interface ResolveResult {
  media: NormalizedMedia | null;
  mapping: IdMapping | null;
  seasonHint?: number;
  episodeHint?: number;
  isAmbiguous?: boolean;
  candidates?: CandidateTitle[];
  resolutionReason?: string;
}

export interface ResolvedArtwork {
  posterUrl: string;
  backdropUrl: string;
  episodeStillUrl?: string;
  sourceProvider: 'tmdb' | 'tvdb' | 'nuvio' | 'curated_fallback';
  fallbackInitials: string;
  fallbackGradient: string;
}

// -----------------------------------------------------------------------------
// VERIFIED ALIASES & CANONICAL CONTENT REGISTRY
// Prevents incorrect merging and enables instant abbreviation resolution.
// -----------------------------------------------------------------------------
export interface ContentIdentity {
  canonicalTitle: string;
  mediaType: 'movie' | 'tv';
  year: number;
  tmdbId: number;
  canonicalTmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  franchiseGroup: string;
  distinctionNote: string;
  aliases: string[];
}

export const CANONICAL_REGISTRY: ContentIdentity[] = [
  // --- Bleach Franchise (Must NOT merge original Bleach with TYBW) ---
  {
    canonicalTitle: 'Bleach',
    mediaType: 'tv',
    year: 2004,
    tmdbId: 30984,
    tvdbId: 74796,
    imdbId: 'tt0434665',
    franchiseGroup: 'bleach',
    distinctionNote: 'Original anime series (366 episodes, 2004-2012)',
    aliases: ['bleach', 'bleach anime', 'bleach original', 'bleach classic', 'burichi']
  },
  {
    canonicalTitle: 'Bleach: Thousand-Year Blood War',
    mediaType: 'tv',
    year: 2022,
    tmdbId: 214756,
    tvdbId: 400030,
    imdbId: 'tt14986406',
    franchiseGroup: 'bleach',
    distinctionNote: 'Sequel series covering the Quincy Wandenreich arc (2022-present)',
    aliases: [
      'bleach tybw',
      'bleach: tybw',
      'bleach thousand year blood war',
      'bleach: thousand-year blood war',
      'bleach sennen kessen-hen',
      'bleach sennen kessen hen',
      'tybw',
      'bleach season 2',
      'bleach s2'
    ]
  },

  // --- Black Clover ---
  {
    canonicalTitle: 'Black Clover',
    mediaType: 'tv',
    year: 2017,
    tmdbId: 73223,
    tvdbId: 331753,
    imdbId: 'tt7441658',
    franchiseGroup: 'black-clover',
    distinctionNote: 'Continuous broadcast anime series (170 episodes)',
    aliases: ['black clover', 'burakku kuroba', 'black clover tv']
  },
  {
    canonicalTitle: 'Black Clover: Sword of the Wizard King',
    mediaType: 'movie',
    year: 2023,
    tmdbId: 812225,
    imdbId: 'tt14339940',
    franchiseGroup: 'black-clover',
    distinctionNote: 'Standalone original movie release (2023)',
    aliases: ['black clover movie', 'black clover sword of the wizard king', 'black clover wizard king']
  },

  // --- Jujutsu Kaisen ---
  {
    canonicalTitle: 'Jujutsu Kaisen',
    mediaType: 'tv',
    year: 2020,
    tmdbId: 95479,
    tvdbId: 371971,
    imdbId: 'tt12343534',
    franchiseGroup: 'jjk',
    distinctionNote: 'Main television series (Season 1 & Season 2: Shibuya Incident)',
    aliases: ['jjk', 'jujutsu kaisen', 'sorcery fight', 'jjk anime', 'jujutsu kaisen tv']
  },
  {
    canonicalTitle: 'Jujutsu Kaisen 0',
    mediaType: 'movie',
    year: 2021,
    tmdbId: 836225,
    imdbId: 'tt14331144',
    franchiseGroup: 'jjk',
    distinctionNote: 'Prequel movie starring Yuta Okkotsu (2021)',
    aliases: ['jjk 0', 'jujutsu kaisen 0', 'jjk movie', 'jujutsu kaisen zero', 'jjk 0 movie']
  },

  // --- Naruto vs Naruto Shippuden ---
  {
    canonicalTitle: 'Naruto',
    mediaType: 'tv',
    year: 2002,
    tmdbId: 46261,
    tvdbId: 78857,
    imdbId: 'tt0409591',
    franchiseGroup: 'naruto',
    distinctionNote: 'Original series following young Naruto Uzumaki (220 episodes)',
    aliases: ['naruto', 'naruto original', 'naruto classic', 'naruto part 1']
  },
  {
    canonicalTitle: 'Naruto: Shippuden',
    mediaType: 'tv',
    year: 2007,
    tmdbId: 46260,
    tvdbId: 79349,
    imdbId: 'tt0877057',
    franchiseGroup: 'naruto',
    distinctionNote: 'Sequel series following teenage Naruto (500 episodes)',
    aliases: ['naruto shippuden', 'naruto: shippuden', 'shippuden', 'naruto part 2', 'naruto shippuuden']
  },
  {
    canonicalTitle: 'Boruto: Naruto Next Generations',
    mediaType: 'tv',
    year: 2017,
    tmdbId: 70881,
    tvdbId: 324541,
    imdbId: 'tt6342474',
    franchiseGroup: 'naruto',
    distinctionNote: 'Sequel series focusing on Boruto Uzumaki',
    aliases: ['boruto', 'boruto: naruto next generations', 'boruto naruto next generations']
  },

  // --- Dragon Ball Z vs Dragon Ball Super ---
  {
    canonicalTitle: 'Dragon Ball',
    mediaType: 'tv',
    year: 1986,
    tmdbId: 12609,
    tvdbId: 76666,
    imdbId: 'tt0130628',
    franchiseGroup: 'dragon-ball',
    distinctionNote: 'Original 1986 series following Goku as a child',
    aliases: ['dragon ball', 'dragon ball original', 'dragonball']
  },
  {
    canonicalTitle: 'Dragon Ball Z',
    mediaType: 'tv',
    year: 1989,
    tmdbId: 12971,
    tvdbId: 76703,
    imdbId: 'tt0214341',
    franchiseGroup: 'dragon-ball',
    distinctionNote: '1989 sequel series covering Saiyan to Buu sagas',
    aliases: ['dbz', 'dragon ball z', 'dragonball z']
  },
  {
    canonicalTitle: 'Dragon Ball Super',
    mediaType: 'tv',
    year: 2015,
    tmdbId: 67026,
    tvdbId: 295068,
    imdbId: 'tt4644488',
    franchiseGroup: 'dragon-ball',
    distinctionNote: '2015 sequel series following the defeat of Majin Buu',
    aliases: ['dbs', 'dragon ball super', 'dragonball super']
  },

  // --- Fullmetal Alchemist vs Fullmetal Alchemist: Brotherhood ---
  {
    canonicalTitle: 'Fullmetal Alchemist',
    mediaType: 'tv',
    year: 2003,
    tmdbId: 31911,
    tvdbId: 72775,
    imdbId: 'tt0421357',
    franchiseGroup: 'fma',
    distinctionNote: 'Original 2003 anime adaptation with anime-original divergence',
    aliases: ['fma', 'fullmetal alchemist', 'fullmetal alchemist 2003', 'fma 2003', 'hagane no renkinjutsushi']
  },
  {
    canonicalTitle: 'Fullmetal Alchemist: Brotherhood',
    mediaType: 'tv',
    year: 2009,
    tmdbId: 42705,
    tvdbId: 85249,
    imdbId: 'tt1378155',
    franchiseGroup: 'fma',
    distinctionNote: '2009 faithful remake adapting the complete manga canon',
    aliases: ['fmab', 'fullmetal alchemist: brotherhood', 'fullmetal alchemist brotherhood', 'fma brotherhood', 'fma:b']
  },

  // --- Attack on Titan vs Recap Movies ---
  {
    canonicalTitle: 'Attack on Titan',
    mediaType: 'tv',
    year: 2013,
    tmdbId: 1429,
    tvdbId: 267440,
    imdbId: 'tt2560140',
    franchiseGroup: 'aot',
    distinctionNote: 'Main television series (Seasons 1-4 & The Final Chapters)',
    aliases: ['aot', 'attack on titan', 'shingeki no kyojin', 'snk', 'attack on titan anime']
  },
  {
    canonicalTitle: 'Attack on Titan: Chronicle',
    mediaType: 'movie',
    year: 2020,
    tmdbId: 719141,
    imdbId: 'tt12411996',
    franchiseGroup: 'aot',
    distinctionNote: 'Theatrical recap movie summarizing Seasons 1 through 3',
    aliases: ['attack on titan chronicle', 'aot chronicle', 'attack on titan recap']
  },

  // --- My Hero Academia vs Movies ---
  {
    canonicalTitle: 'My Hero Academia',
    mediaType: 'tv',
    year: 2016,
    tmdbId: 65930,
    tvdbId: 305288,
    imdbId: 'tt5626028',
    franchiseGroup: 'mha',
    distinctionNote: 'Main television series (Seasons 1-7)',
    aliases: ['mha', 'my hero academia', 'boku no hero academia', 'bnha', 'my hero']
  },
  {
    canonicalTitle: 'My Hero Academia: Two Heroes',
    mediaType: 'movie',
    year: 2018,
    tmdbId: 505262,
    imdbId: 'tt8176370',
    franchiseGroup: 'mha',
    distinctionNote: 'Movie 1 (I-Island adventure)',
    aliases: ['my hero academia two heroes', 'mha movie 1', 'two heroes']
  },
  {
    canonicalTitle: 'My Hero Academia: Heroes Rising',
    mediaType: 'movie',
    year: 2019,
    tmdbId: 592350,
    imdbId: 'tt11107074',
    franchiseGroup: 'mha',
    distinctionNote: 'Movie 2 (Nabu Island conflict)',
    aliases: ['my hero academia heroes rising', 'mha movie 2', 'heroes rising']
  },
  {
    canonicalTitle: 'My Hero Academia: World Heroes\' Mission',
    mediaType: 'movie',
    year: 2021,
    tmdbId: 803114,
    imdbId: 'tt14328650',
    franchiseGroup: 'mha',
    distinctionNote: 'Movie 3 (Humarise global threat)',
    aliases: ['my hero academia world heroes mission', 'mha movie 3', 'world heroes mission']
  },
  {
    canonicalTitle: 'My Hero Academia: You\'re Next',
    mediaType: 'movie',
    year: 2024,
    tmdbId: 1160164,
    imdbId: 'tt30441991',
    franchiseGroup: 'mha',
    distinctionNote: 'Movie 4 (Dark Might conflict)',
    aliases: ['my hero academia you\'re next', 'my hero academia youre next', 'mha movie 4', 'you\'re next']
  },

  // --- Fate Franchise ---
  {
    canonicalTitle: 'Fate/stay night',
    mediaType: 'tv',
    year: 2006,
    tmdbId: 34391,
    tvdbId: 79549,
    imdbId: 'tt0851151',
    franchiseGroup: 'fate',
    distinctionNote: 'Studio Deen 2006 adaptation (Fate route)',
    aliases: ['fate/stay night', 'fate stay night', 'fate stay night 2006', 'fate route']
  },
  {
    canonicalTitle: 'Fate/Zero',
    mediaType: 'tv',
    year: 2011,
    tmdbId: 43814,
    tvdbId: 247884,
    imdbId: 'tt2074290',
    franchiseGroup: 'fate',
    distinctionNote: 'Prequel series covering the 4th Holy Grail War (ufotable)',
    aliases: ['fate/zero', 'fate zero', 'fate zero anime']
  },
  {
    canonicalTitle: 'Fate/stay night: Unlimited Blade Works',
    mediaType: 'tv',
    year: 2014,
    tmdbId: 61415,
    tvdbId: 284166,
    imdbId: 'tt3780614',
    franchiseGroup: 'fate',
    distinctionNote: 'ufotable television adaptation of the UBW route (2014-2015)',
    aliases: ['fate/stay night: unlimited blade works', 'fate stay night unlimited blade works', 'ubw', 'fate ubw']
  },
  {
    canonicalTitle: 'Fate/Apocrypha',
    mediaType: 'tv',
    year: 2017,
    tmdbId: 72636,
    tvdbId: 325417,
    imdbId: 'tt7043868',
    franchiseGroup: 'fate',
    distinctionNote: 'Great Holy Grail War spin-off (Black vs Red factions)',
    aliases: ['fate/apocrypha', 'fate apocrypha']
  },

  // --- Solo Leveling ---
  {
    canonicalTitle: 'Solo Leveling',
    mediaType: 'tv',
    year: 2024,
    tmdbId: 213713,
    tvdbId: 422055,
    imdbId: 'tt21209876',
    franchiseGroup: 'solo-leveling',
    distinctionNote: 'Television adaptation of Chugong\'s web novel',
    aliases: ['solo leveling', 'sl', 'ore dake level up na ken', 'solo leveling anime']
  },

  // --- Demon Slayer ---
  {
    canonicalTitle: 'Demon Slayer: Kimetsu no Yaiba',
    mediaType: 'tv',
    year: 2019,
    tmdbId: 85937,
    tvdbId: 352872,
    imdbId: 'tt9335498',
    franchiseGroup: 'demon-slayer',
    distinctionNote: 'Main television series (Seasons 1-4)',
    aliases: ['demon slayer', 'kimetsu no yaiba', 'ds', 'kny', 'demon slayer tv']
  },
  {
    canonicalTitle: 'Demon Slayer: Kimetsu no Yaiba - The Movie: Mugen Train',
    mediaType: 'movie',
    year: 2020,
    tmdbId: 635302,
    imdbId: 'tt11032374',
    franchiseGroup: 'demon-slayer',
    distinctionNote: 'Theatrical film covering the Mugen Train arc (2020)',
    aliases: ['demon slayer mugen train', 'mugen train', 'demon slayer movie', 'kimetsu no yaiba mugen train']
  },

  // --- Chainsaw Man ---
  {
    canonicalTitle: 'Chainsaw Man',
    mediaType: 'tv',
    year: 2022,
    tmdbId: 114410,
    tvdbId: 393433,
    imdbId: 'tt13616990',
    franchiseGroup: 'csm',
    distinctionNote: 'Main MAPPA television series',
    aliases: ['csm', 'chainsaw man', 'chainsawman']
  },

  // --- One-Punch Man ---
  {
    canonicalTitle: 'One-Punch Man',
    mediaType: 'tv',
    year: 2015,
    tmdbId: 63926,
    tvdbId: 293145,
    imdbId: 'tt4508902',
    franchiseGroup: 'opm',
    distinctionNote: 'Main television series (Seasons 1 & 2)',
    aliases: ['opm', 'one punch man', 'one-punch man', 'onepunchman']
  },

  // --- Hunter x Hunter ---
  {
    canonicalTitle: 'Hunter x Hunter',
    mediaType: 'tv',
    year: 2011,
    tmdbId: 46298,
    tvdbId: 252322,
    imdbId: 'tt2098220',
    franchiseGroup: 'hxh',
    distinctionNote: 'Madhouse 2011 anime adaptation (148 episodes)',
    aliases: ['hxh', 'hunter x hunter', 'hunter hunter', 'hunter x hunter 2011']
  },

  // --- Frieren: Beyond Journey's End ---
  {
    canonicalTitle: 'Frieren: Beyond Journey\'s End',
    mediaType: 'tv',
    year: 2023,
    tmdbId: 209867,
    tvdbId: 426865,
    imdbId: 'tt22248376',
    franchiseGroup: 'frieren',
    distinctionNote: 'Award-winning fantasy television series',
    aliases: ['frieren', 'frieren beyond journeys end', 'sousou no frieren', 'frieren: beyond journey\'s end']
  },

  // --- Dune Movies (Distinguish Part One vs Part Two vs 1984) ---
  {
    canonicalTitle: 'Dune: Part Two',
    mediaType: 'movie',
    year: 2024,
    tmdbId: 693134,
    imdbId: 'tt15239678',
    franchiseGroup: 'dune',
    distinctionNote: 'Denis Villeneuve sequel feature film (2024)',
    aliases: ['dune 2', 'dune: part two', 'dune part two', 'dune part 2', 'dune 2024']
  },
  {
    canonicalTitle: 'Dune',
    mediaType: 'movie',
    year: 2021,
    tmdbId: 438631,
    imdbId: 'tt1160419',
    franchiseGroup: 'dune',
    distinctionNote: 'Denis Villeneuve first chapter feature film (2021)',
    aliases: ['dune', 'dune 1', 'dune part one', 'dune 2021', 'dune: part one']
  },
  {
    canonicalTitle: 'Dune (1984)',
    mediaType: 'movie',
    year: 1984,
    tmdbId: 841,
    imdbId: 'tt0087182',
    franchiseGroup: 'dune',
    distinctionNote: 'David Lynch 1984 classic film adaptation',
    aliases: ['dune 1984', 'dune classic', 'dune lynch']
  },

  // --- Avatar Movies vs Avatar Series ---
  {
    canonicalTitle: 'Avatar',
    mediaType: 'movie',
    year: 2009,
    tmdbId: 19995,
    imdbId: 'tt0499549',
    franchiseGroup: 'avatar-cameron',
    distinctionNote: 'James Cameron sci-fi film (Pandora)',
    aliases: ['avatar', 'avatar 2009', 'avatar movie']
  },
  {
    canonicalTitle: 'Avatar: The Way of Water',
    mediaType: 'movie',
    year: 2022,
    tmdbId: 76600,
    imdbId: 'tt1630029',
    franchiseGroup: 'avatar-cameron',
    distinctionNote: 'James Cameron sequel film (2022)',
    aliases: ['avatar 2', 'avatar the way of water', 'avatar: the way of water']
  },
  {
    canonicalTitle: 'Avatar: The Last Airbender',
    mediaType: 'tv',
    year: 2005,
    tmdbId: 246,
    tvdbId: 74852,
    imdbId: 'tt0417299',
    franchiseGroup: 'atla',
    distinctionNote: 'Nickelodeon animated television series (Aang)',
    aliases: ['avatar the last airbender', 'avatar: the last airbender', 'atla', 'the last airbender series']
  },
  {
    canonicalTitle: 'Avatar: The Last Airbender (2024)',
    mediaType: 'tv',
    year: 2024,
    tmdbId: 82452,
    tvdbId: 369877,
    imdbId: 'tt9018736',
    franchiseGroup: 'atla',
    distinctionNote: 'Netflix live-action series adaptation',
    aliases: ['avatar live action', 'atla live action', 'avatar netflix', 'avatar the last airbender 2024']
  }
];

// Ambiguous abbreviation map that must surface candidate options instead of guessing blindly
export const AMBIGUOUS_ABBREVIATIONS: Record<string, CandidateTitle[]> = {
  'sbr': [
    {
      canonicalTitle: 'JoJo\'s Bizarre Adventure: Steel Ball Run',
      mediaType: 'tv',
      distinctionNote: 'Manga Part 7 adaptation (Hirohiko Araki)'
    },
    {
      canonicalTitle: 'Super Bowl Rewind',
      mediaType: 'tv',
      distinctionNote: 'NFL documentary broadcast'
    }
  ],
  'ds': [
    {
      canonicalTitle: 'Demon Slayer: Kimetsu no Yaiba',
      mediaType: 'tv',
      year: 2019,
      tmdbId: 85937,
      distinctionNote: 'Anime television series'
    },
    {
      canonicalTitle: 'Dark Souls (Lore & Game Documentaries)',
      mediaType: 'tv',
      distinctionNote: 'Gaming documentary series'
    }
  ]
};

export class MetadataResolver {
  // ---------------------------------------------------------------------------
  // QUERY NORMALIZATION & PARSING
  // ---------------------------------------------------------------------------
  normalizeText(input: string): string {
    if (!input) return '';
    return input
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '') // remove diacritics
      .toLowerCase()
      .replace(/[:_–—\-./]/g, ' ') // treat colons, hyphens, slashes as word boundaries
      .replace(/[^a-z0-9 ]/g, '') // strip remaining non-alphanumeric punctuation
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Parse user search query to extract titles, season hints, episode hints, and release years
  parseQuery(query: string): ParsedQuery {
    const raw = query.trim();
    let working = raw;

    let seasonHint: number | undefined;
    let episodeHint: number | undefined;
    let yearHint: number | undefined;
    let mediaTypeHint: 'movie' | 'tv' | undefined;

    // 1. Extract year e.g. "(2024)" or " 2024" at end or within query
    const yearMatch = working.match(/(?:\(|\b)(19\d{2}|20\d{2})(?:\)|\b)/);
    if (yearMatch) {
      yearHint = parseInt(yearMatch[1], 10);
      working = working.replace(yearMatch[0], ' ');
    }

    // 2. Extract S01E02 or S1 E2 notation
    const sAndEmatch = working.match(/\b[Ss](\d{1,2})\s*[Ee](\d{1,3})\b/);
    if (sAndEmatch) {
      seasonHint = parseInt(sAndEmatch[1], 10);
      episodeHint = parseInt(sAndEmatch[2], 10);
      mediaTypeHint = 'tv';
      working = working.replace(sAndEmatch[0], ' ');
    }

    // 3. Extract Season notation e.g. "Season 2", "Season 02", "S2", "S02", "2nd Season"
    if (!seasonHint) {
      const seasonMatch =
        working.match(/\bseason\s*(\d{1,2})\b/i) ||
        working.match(/\b(\d{1,2})(?:st|nd|rd|th)\s*season\b/i) ||
        working.match(/\b[Ss](\d{1,2})\b/);

      if (seasonMatch) {
        seasonHint = parseInt(seasonMatch[1], 10);
        mediaTypeHint = 'tv';
        working = working.replace(seasonMatch[0], ' ');
      }
    }

    // 4. Extract Episode notation e.g. "Episode 12", "EP12", "Ep 12"
    if (!episodeHint) {
      const epMatch = working.match(/\b(?:episode|ep)\s*(\d{1,3})\b/i);
      if (epMatch) {
        episodeHint = parseInt(epMatch[1], 10);
        mediaTypeHint = 'tv';
        working = working.replace(epMatch[0], ' ');
      }
    }

    // 5. Clean title
    const cleanTitle = working.replace(/\s+/g, ' ').trim();

    return {
      rawQuery: raw,
      cleanTitle: cleanTitle || raw,
      seasonHint,
      episodeHint,
      yearHint,
      mediaTypeHint
    };
  }

  // Compute similarity score between two normalized titles (0 - 100)
  computeSimilarity(str1: string, str2: string): number {
    const s1 = this.normalizeText(str1);
    const s2 = this.normalizeText(str2);
    if (s1 === s2) return 100;
    if (!s1 || !s2) return 0;

    // Exact word sequence match
    if (s1.includes(s2) || s2.includes(s1)) {
      const minLen = Math.min(s1.length, s2.length);
      const maxLen = Math.max(s1.length, s2.length);
      return Math.round((minLen / maxLen) * 92);
    }

    // Word token overlap
    const tokens1 = new Set(s1.split(' ').filter(Boolean));
    const tokens2 = new Set(s2.split(' ').filter(Boolean));
    let intersection = 0;
    for (const t of tokens1) {
      if (tokens2.has(t)) intersection++;
    }
    const union = new Set([...tokens1, ...tokens2]).size;
    if (union === 0) return 0;
    return Math.round((intersection / union) * 85);
  }

  // ---------------------------------------------------------------------------
  // RESOLUTION CORE
  // ---------------------------------------------------------------------------

  // Find verified match from canonical content registry by alias or normalized title
  findCanonicalEntry(queryText: string): (ContentIdentity & { canonicalTmdbId: number }) | null {
    const norm = this.normalizeText(queryText);
    if (!norm) return null;

    // 1. Exact alias match
    for (const item of CANONICAL_REGISTRY) {
      if (this.normalizeText(item.canonicalTitle) === norm) {
        return { ...item, canonicalTmdbId: item.tmdbId };
      }
      for (const alias of item.aliases) {
        if (this.normalizeText(alias) === norm) {
          return { ...item, canonicalTmdbId: item.tmdbId };
        }
      }
    }

    return null;
  }

  // Check if query corresponds to an ambiguous abbreviation requiring candidate selection
  checkAmbiguousAbbreviation(queryText: string): CandidateTitle[] | null {
    const norm = this.normalizeText(queryText);
    if (AMBIGUOUS_ABBREVIATIONS[norm]) {
      return AMBIGUOUS_ABBREVIATIONS[norm];
    }
    return null;
  }

  // Helper for checking ambiguous query and returning candidate list
  resolveWithAmbiguity(queryText: string): { ambiguous: boolean; candidates?: CandidateTitle[] } {
    const candidates = this.checkAmbiguousAbbreviation(queryText);
    if (candidates && candidates.length > 0) {
      return { ambiguous: true, candidates };
    }
    return { ambiguous: false };
  }

  async resolveMedia(query: ResolveQuery): Promise<ResolveResult> {
    const parsed = this.parseQuery(query.title);
    const effectiveSeason = query.seasonNumber ?? parsed.seasonHint;
    const effectiveEpisode = query.episodeNumber ?? parsed.episodeHint;

    // 1. Check for ambiguous abbreviations that require candidate display
    if (query.allowCandidates) {
      const candidates = this.checkAmbiguousAbbreviation(parsed.cleanTitle);
      if (candidates) {
        return {
          media: null,
          mapping: null,
          isAmbiguous: true,
          candidates,
          resolutionReason: `Ambiguous abbreviation "${parsed.cleanTitle}" requires candidate selection.`
        };
      }
    }

    // 2. Direct ID resolution if TMDB ID is provided
    if (query.tmdbId) {
      const type = query.mediaType || parsed.mediaTypeHint || 'movie';
      const media = await tmdb.getDetails(type, query.tmdbId);
      if (media) {
        const mapping: IdMapping = {
          internalId: media.id,
          title: media.title,
          year: media.year,
          mediaType: type,
          tmdbId: query.tmdbId,
          tvdbId: media.tvdbId || query.tvdbId,
          imdbId: media.imdbId || query.imdbId,
          confidenceScore: 100,
          resolvedAt: new Date().toISOString()
        };
        db.saveIdMapping(mapping);
        return {
          media,
          mapping,
          seasonHint: effectiveSeason,
          episodeHint: effectiveEpisode,
          resolutionReason: 'Direct TMDB ID match'
        };
      }
    }

    // 3. Check Canonical Registry for verified matches (solves Bleach TYBW vs Bleach, JJK, Naruto, etc.)
    const canonical = this.findCanonicalEntry(parsed.cleanTitle) || this.findCanonicalEntry(query.title);
    if (canonical) {
      const media = await tmdb.getDetails(canonical.mediaType, canonical.tmdbId);
      if (media) {
        const mapping: IdMapping = {
          internalId: media.id,
          title: canonical.canonicalTitle,
          year: canonical.year,
          mediaType: canonical.mediaType,
          tmdbId: canonical.tmdbId,
          tvdbId: canonical.tvdbId || media.tvdbId,
          imdbId: canonical.imdbId || media.imdbId,
          confidenceScore: 100,
          resolvedAt: new Date().toISOString()
        };
        db.saveIdMapping(mapping);
        return {
          media,
          mapping,
          seasonHint: effectiveSeason,
          episodeHint: effectiveEpisode,
          resolutionReason: `Canonical registry verified match: ${canonical.distinctionNote}`
        };
      }
    }

    // 4. Check cached ID mapping in database
    const cachedMapping = db.getIdMapping({
      tmdbId: query.tmdbId,
      tvdbId: query.tvdbId,
      title: parsed.cleanTitle
    });

    if (cachedMapping && cachedMapping.tmdbId) {
      const media = await tmdb.getDetails(cachedMapping.mediaType, cachedMapping.tmdbId);
      if (media) {
        return {
          media,
          mapping: cachedMapping,
          seasonHint: effectiveSeason,
          episodeHint: effectiveEpisode,
          resolutionReason: 'Database cached ID mapping match'
        };
      }
    }

    // 5. Search TMDB with cleaned title (ignoring season/episode noise)
    const targetSearchTitle = parsed.cleanTitle || query.title;
    if (targetSearchTitle) {
      const searchRes = await tmdb.searchMulti(targetSearchTitle);
      const requestedType = query.mediaType || parsed.mediaTypeHint;
      let candidates = searchRes.results;
      if (requestedType) {
        candidates = candidates.filter(r => r.mediaType === requestedType);
      }

      if (candidates.length > 0) {
        let bestMatch = candidates[0];
        let bestScore = this.computeSimilarity(targetSearchTitle, bestMatch.title);

        const targetYear = query.year ?? parsed.yearHint;
        if (targetYear && bestMatch.year) {
          if (targetYear === bestMatch.year) bestScore += 15;
          else if (Math.abs(targetYear - bestMatch.year) > 2) bestScore -= 20;
        }

        for (const cand of candidates.slice(1)) {
          let score = this.computeSimilarity(targetSearchTitle, cand.title);
          if (targetYear && cand.year === targetYear) score += 15;
          if (score > bestScore) {
            bestMatch = cand;
            bestScore = score;
          }
        }

        if (bestScore >= 50 && bestMatch.tmdbId) {
          const media = await tmdb.getDetails(bestMatch.mediaType, bestMatch.tmdbId);
          if (media) {
            const mapping: IdMapping = {
              internalId: media.id,
              title: media.title,
              year: media.year,
              mediaType: bestMatch.mediaType,
              tmdbId: bestMatch.tmdbId,
              tvdbId: media.tvdbId,
              imdbId: media.imdbId,
              confidenceScore: Math.min(100, bestScore),
              resolvedAt: new Date().toISOString()
            };
            db.saveIdMapping(mapping);
            return {
              media,
              mapping,
              seasonHint: effectiveSeason,
              episodeHint: effectiveEpisode,
              resolutionReason: `TMDB Search Best Match (${bestScore}% confidence)`
            };
          }
        }
      }
    }

    // Secondary Fallback (TVDB) for TV shows when TMDB could not resolve the title
    if (query.mediaType !== 'movie' && targetSearchTitle && tvdb.isConfigured()) {
      try {
        const tvdbResults = await tvdb.searchSeries(targetSearchTitle);
        if (tvdbResults && tvdbResults.length > 0) {
          const top = tvdbResults[0];
          const tvdbId = Number(top.tvdb_id || top.id);
          if (!isNaN(tvdbId) && tvdbId > 0) {
            // Try cross-referencing back to TMDB first
            const foundTmdb = await tmdb.findByTvdbId(tvdbId);
            if (foundTmdb?.tmdbId) {
              const media = await tmdb.getDetails('tv', foundTmdb.tmdbId);
              if (media) {
                const mapping: IdMapping = {
                  internalId: media.id,
                  title: media.title,
                  year: media.year,
                  mediaType: 'tv',
                  tmdbId: foundTmdb.tmdbId,
                  tvdbId,
                  imdbId: media.imdbId,
                  confidenceScore: 85,
                  resolvedAt: new Date().toISOString()
                };
                db.saveIdMapping(mapping);
                return {
                  media,
                  mapping,
                  seasonHint: effectiveSeason,
                  episodeHint: effectiveEpisode,
                  resolutionReason: 'TVDB Search -> TMDB Cross-Reference'
                };
              }
            }

            // Otherwise return TVDB extended series metadata directly
            const tvdbSeries = await tvdb.getSeriesExtended(tvdbId);
            if (tvdbSeries) {
              const media: NormalizedMedia = {
                id: `tvdb-${tvdbId}`,
                tvdbId,
                imdbId: tvdbSeries.imdbId,
                title: tvdbSeries.name || targetSearchTitle,
                mediaType: 'tv',
                year: tvdbSeries.year,
                overview: tvdbSeries.overview || '',
                genres: tvdbSeries.genres || [],
                voteAverage: tvdbSeries.score || 0,
                voteCount: 0,
                posterUrl: tvdbSeries.posterUrl || '',
                backdropUrl: tvdbSeries.backdropUrl || '',
                status: tvdbSeries.status,
                numberOfSeasons: tvdbSeries.seasons?.length,
                seasons: tvdbSeries.seasons?.map((s: any) => ({
                  seasonNumber: s.seasonNumber,
                  name: s.name || `Season ${s.seasonNumber}`,
                  episodeCount: s.episodeCount || 0,
                  overview: s.overview || '',
                  posterUrl: s.posterUrl
                })),
                metadataAuthority: 'tvdb'
              };
              return {
                media,
                mapping: null,
                seasonHint: effectiveSeason,
                episodeHint: effectiveEpisode,
                resolutionReason: 'TVDB Secondary Fallback Match'
              };
            }
          }
        }
      } catch {
        // non-fatal
      }
    }

    return { media: null, mapping: null, seasonHint: effectiveSeason, episodeHint: effectiveEpisode };
  }

  // Central artwork resolver — TMDB first, TVDB field-level fallback only when TMDB artwork is missing
  async resolveArtwork(params: {
    title: string;
    mediaType: 'movie' | 'tv' | 'episode';
    tmdbPoster?: string;
    tmdbBackdrop?: string;
    tmdbEpisodeStill?: string;
    tmdbId?: number;
    tvdbId?: number;
    seasonNumber?: number;
    episodeNumber?: number;
  }): Promise<ResolvedArtwork> {
    const initials = params.title
      .split(' ')
      .slice(0, 2)
      .map(w => w[0]?.toUpperCase() || '')
      .join('') || 'NC';

    const gradients = [
      'from-emerald-900 to-slate-950',
      'from-teal-900 to-neutral-950',
      'from-green-950 to-emerald-950',
      'from-lime-950 to-slate-900'
    ];
    const hash = params.title.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const fallbackGradient = gradients[hash % gradients.length];

    let episodeStillUrl: string | undefined = params.tmdbEpisodeStill || undefined;
    let posterUrl = params.tmdbPoster || '';
    let backdropUrl = params.tmdbBackdrop || '';
    let sourceProvider: 'tmdb' | 'tvdb' | 'nuvio' | 'curated_fallback' = 'tmdb';

    // 1. TMDB First for episode still if not already supplied
    if (params.mediaType === 'episode' && !episodeStillUrl && params.tmdbId && params.seasonNumber && params.episodeNumber) {
      try {
        const tmdbEp = await tmdb.getEpisodeDetails(params.tmdbId, params.seasonNumber, params.episodeNumber);
        if (tmdbEp?.stillUrl) {
          episodeStillUrl = tmdbEp.stillUrl;
          sourceProvider = 'tmdb';
        }
      } catch {
        // non-fatal
      }
    }

    // 2. TVDB Secondary Fallback — ONLY if episode still, poster, or backdrop is still missing
    const needsStill = params.mediaType === 'episode' && !episodeStillUrl && Boolean(params.seasonNumber && params.episodeNumber);
    const needsSeriesArt = params.mediaType !== 'movie' && (!posterUrl || !backdropUrl);

    if (needsStill || needsSeriesArt) {
      let effectiveTvdbId = params.tvdbId;
      if (!effectiveTvdbId && params.tmdbId) {
        effectiveTvdbId = tvdb.resolveTvdbId(params.tmdbId, params.title) || undefined;
      }

      if (effectiveTvdbId && needsStill && params.seasonNumber && params.episodeNumber) {
        const tvdbStill = await tvdb.resolveEpisodeStill(effectiveTvdbId, params.seasonNumber, params.episodeNumber);
        if (tvdbStill) {
          episodeStillUrl = tvdbStill;
          sourceProvider = 'tvdb';
        }
      }

      if (effectiveTvdbId && needsSeriesArt) {
        try {
          const tvdbSeries = await tvdb.getSeriesExtended(effectiveTvdbId);
          if (tvdbSeries) {
            if (!posterUrl && tvdbSeries.posterUrl) {
              posterUrl = tvdbSeries.posterUrl;
              sourceProvider = 'tvdb';
            }
            if (!backdropUrl && tvdbSeries.backdropUrl) {
              backdropUrl = tvdbSeries.backdropUrl;
              sourceProvider = 'tvdb';
            }
          }
        } catch {
          // non-fatal
        }
      }
    }

    if (!posterUrl && !episodeStillUrl) {
      sourceProvider = 'curated_fallback';
    }

    return {
      posterUrl,
      backdropUrl,
      episodeStillUrl,
      sourceProvider,
      fallbackInitials: initials,
      fallbackGradient
    };
  }
}

export const resolver = new MetadataResolver();
