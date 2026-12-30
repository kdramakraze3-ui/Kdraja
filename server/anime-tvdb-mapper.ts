import { SeasonInfo, EpisodeInfo } from './types.js';

export interface AnimeSeasonArc {
  seasonNumber: number;
  seasonTitle: string;
  tvdbSeasonId?: number;
  year?: number;
  overview?: string;
  episodeCount?: number;
  absoluteStartEpisode?: number;
  absoluteEndEpisode?: number;
  fillerEpisodes?: number[];
}

export interface AnimeFillerInfo {
  status: 'manga_canon' | 'anime_canon' | 'mixed' | 'filler';
  label: string;
  description: string;
  canSkip: boolean;
}

export interface AnimeTvdbEntry {
  tmdbId: number;
  tvdbId: number;
  imdbId: string;
  canonicalTitle: string;
  romajiTitle?: string;
  totalEpisodes?: number;
  seasons: AnimeSeasonArc[];
  defaultSeasonOrdering: 'aired' | 'absolute' | 'dvd';
  fillerIntervals?: Array<{
    start: number;
    end: number;
    status: 'filler' | 'anime_canon' | 'mixed';
    label: string;
    description: string;
  }>;
}

// Canonical Anime Database: TVDB Decided Metadata, IMDb ID mapping (for AIOstreams / Torrentio compatibility),
// Arcs, Absolute Ordering, and AniSync Filler tracking.
export const CANONICAL_ANIME_CATALOG: Record<number, AnimeTvdbEntry> = {
  // Attack on Titan (TMDB 1429, TVDB 267440, IMDb tt2560140)
  1429: {
    tmdbId: 1429,
    tvdbId: 267440,
    imdbId: 'tt2560140',
    canonicalTitle: 'Attack on Titan',
    romajiTitle: 'Shingeki no Kyojin',
    totalEpisodes: 89,
    defaultSeasonOrdering: 'aired',
    seasons: [
      {
        seasonNumber: 1,
        seasonTitle: 'Season 1: Fall of Shiganshina & Battle of Trost',
        year: 2013,
        episodeCount: 25,
        absoluteStartEpisode: 1,
        absoluteEndEpisode: 25,
        overview: 'Humanity lives behind three colossal walls until the Colossal and Armored Titans breach Wall Maria.'
      },
      {
        seasonNumber: 2,
        seasonTitle: 'Season 2: Clash of the Titans',
        year: 2017,
        episodeCount: 12,
        absoluteStartEpisode: 26,
        absoluteEndEpisode: 37,
        overview: 'Beast Titan appears within Wall Rose as traitors in the Scout Regiment reveal their identities.'
      },
      {
        seasonNumber: 3,
        seasonTitle: 'Season 3: Royal Government & Return to Shiganshina',
        year: 2018,
        episodeCount: 22,
        absoluteStartEpisode: 38,
        absoluteEndEpisode: 59,
        overview: 'Erwin and Levi lead the coup against the fake king, culminating in the battle to reclaim Wall Maria.'
      },
      {
        seasonNumber: 4,
        seasonTitle: 'Season 4: The Final Season & The Rumbling',
        year: 2020,
        episodeCount: 30,
        absoluteStartEpisode: 60,
        absoluteEndEpisode: 89,
        overview: 'The war between Marley and Eldia reaches its climax as Eren initiates the cataclysmic Rumbling.'
      }
    ]
  },

  // Jujutsu Kaisen (TMDB 95479, TVDB 371971, IMDb tt12343534)
  95479: {
    tmdbId: 95479,
    tvdbId: 371971,
    imdbId: 'tt12343534',
    canonicalTitle: 'Jujutsu Kaisen',
    romajiTitle: 'Jujutsu Kaisen',
    totalEpisodes: 47,
    defaultSeasonOrdering: 'aired',
    seasons: [
      {
        seasonNumber: 1,
        seasonTitle: 'Season 1: Cursed Womb & Goodwill Event Arc',
        year: 2020,
        episodeCount: 24,
        absoluteStartEpisode: 1,
        absoluteEndEpisode: 24,
        overview: 'Yuji Itadori joins Tokyo Jujutsu High after consuming Ryomen Sukuna\'s cursed finger.'
      },
      {
        seasonNumber: 2,
        seasonTitle: 'Season 2: Hidden Inventory & Shibuya Incident',
        year: 2023,
        episodeCount: 23,
        absoluteStartEpisode: 25,
        absoluteEndEpisode: 47,
        overview: 'Satoru Gojo\'s past in 2006 leads to the devastating Shibuya station massacre on Halloween 2018.'
      }
    ]
  },

  // Demon Slayer: Kimetsu no Yaiba (TMDB 85937, TVDB 352872, IMDb tt9335498)
  85937: {
    tmdbId: 85937,
    tvdbId: 352872,
    imdbId: 'tt9335498',
    canonicalTitle: 'Demon Slayer: Kimetsu no Yaiba',
    romajiTitle: 'Kimetsu no Yaiba',
    totalEpisodes: 63,
    defaultSeasonOrdering: 'aired',
    seasons: [
      {
        seasonNumber: 1,
        seasonTitle: 'Season 1: Tanjiro Kamado, Unwavering Resolve Arc',
        year: 2019,
        episodeCount: 26,
        absoluteStartEpisode: 1,
        absoluteEndEpisode: 26,
        overview: 'Tanjiro undergoes rigorous training with Urokodaki and enters the Final Selection.'
      },
      {
        seasonNumber: 2,
        seasonTitle: 'Season 2: Mugen Train & Entertainment District Arc',
        year: 2021,
        episodeCount: 18,
        absoluteStartEpisode: 27,
        absoluteEndEpisode: 44,
        overview: 'Rengoku battles Akaza aboard the Mugen Train, followed by the Sound Hashira\'s infiltration of Yoshiwara.'
      },
      {
        seasonNumber: 3,
        seasonTitle: 'Season 3: Swordsmith Village Arc',
        year: 2023,
        episodeCount: 11,
        absoluteStartEpisode: 45,
        absoluteEndEpisode: 55,
        overview: 'Tanjiro travels to the hidden Swordsmith Village and fights Upper Ranks Hantengu and Gyokko.'
      },
      {
        seasonNumber: 4,
        seasonTitle: 'Season 4: Hashira Training Arc',
        year: 2024,
        episodeCount: 8,
        absoluteStartEpisode: 56,
        absoluteEndEpisode: 63,
        overview: 'The Demon Slayer Corps conducts intensive training ahead of Muzan Kibutsuji\'s assault on the Infinity Castle.'
      }
    ]
  },

  // Solo Leveling (TMDB 213713 / 209867, TVDB 422055, IMDb tt21209876)
  213713: {
    tmdbId: 213713,
    tvdbId: 422055,
    imdbId: 'tt21209876',
    canonicalTitle: 'Solo Leveling',
    romajiTitle: 'Ore dake Level Up na Ken',
    totalEpisodes: 25,
    defaultSeasonOrdering: 'aired',
    seasons: [
      {
        seasonNumber: 1,
        seasonTitle: 'Season 1: Arise from the Shadow',
        year: 2024,
        episodeCount: 12,
        absoluteStartEpisode: 1,
        absoluteEndEpisode: 12,
        overview: 'The Weakest Hunter Sung Jinwoo awakens a mysterious quest system in the Double Dungeon.'
      },
      {
        seasonNumber: 2,
        seasonTitle: 'Season 2: Arise from the Shadow - ReAwakening',
        year: 2025,
        episodeCount: 13,
        absoluteStartEpisode: 13,
        absoluteEndEpisode: 25,
        overview: 'Shadow Monarch Jinwoo defends humanity against red gate monarchs and high-rank dungeon breaks.'
      }
    ]
  },

  // My Hero Academia (TMDB 65930, TVDB 305288, IMDb tt5626028)
  65930: {
    tmdbId: 65930,
    tvdbId: 305288,
    imdbId: 'tt5626028',
    canonicalTitle: 'My Hero Academia',
    romajiTitle: 'Boku no Hero Academia',
    totalEpisodes: 159,
    defaultSeasonOrdering: 'aired',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1: U.A. High Entrance & U.S.J. Attack', year: 2016, episodeCount: 13, absoluteStartEpisode: 1, absoluteEndEpisode: 13 },
      { seasonNumber: 2, seasonTitle: 'Season 2: U.A. Sports Festival & Hero Killer Stain', year: 2017, episodeCount: 25, absoluteStartEpisode: 14, absoluteEndEpisode: 38 },
      { seasonNumber: 3, seasonTitle: 'Season 3: Forest Training Camp & All Might vs All For One', year: 2018, episodeCount: 25, absoluteStartEpisode: 39, absoluteEndEpisode: 63 },
      { seasonNumber: 4, seasonTitle: 'Season 4: Shie Hassaikai (Overhaul) & U.A. School Festival', year: 2019, episodeCount: 25, absoluteStartEpisode: 64, absoluteEndEpisode: 88 },
      { seasonNumber: 5, seasonTitle: 'Season 5: Joint Training & My Villain Academia', year: 2021, episodeCount: 25, absoluteStartEpisode: 89, absoluteEndEpisode: 113 },
      { seasonNumber: 6, seasonTitle: 'Season 6: Paranormal Liberation War & Dark Deku', year: 2022, episodeCount: 25, absoluteStartEpisode: 114, absoluteEndEpisode: 138 },
      { seasonNumber: 7, seasonTitle: 'Season 7: Final War Arc', year: 2024, episodeCount: 21, absoluteStartEpisode: 139, absoluteEndEpisode: 159 }
    ]
  },

  // Bleach (Original Bleach TMDB 30984, TVDB 74796, IMDb tt0434665)
  30984: {
    tmdbId: 30984,
    tvdbId: 74796,
    imdbId: 'tt0434665',
    canonicalTitle: 'Bleach',
    romajiTitle: 'Bleach',
    totalEpisodes: 366,
    defaultSeasonOrdering: 'absolute',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1: Substitute Shinigami Arc', year: 2004, episodeCount: 20, absoluteStartEpisode: 1, absoluteEndEpisode: 20 },
      { seasonNumber: 2, seasonTitle: 'Season 2: Soul Society: The Sneak Entry Arc', year: 2005, episodeCount: 21, absoluteStartEpisode: 21, absoluteEndEpisode: 41 },
      { seasonNumber: 3, seasonTitle: 'Season 3: Soul Society: The Rescue Arc', year: 2005, episodeCount: 22, absoluteStartEpisode: 42, absoluteEndEpisode: 63 },
      { seasonNumber: 4, seasonTitle: 'Season 4: The Bount Arc (Filler Arc)', year: 2006, episodeCount: 28, absoluteStartEpisode: 64, absoluteEndEpisode: 91 },
      { seasonNumber: 5, seasonTitle: 'Season 5: Bount Assault on Soul Society Arc (Filler Arc)', year: 2006, episodeCount: 18, absoluteStartEpisode: 92, absoluteEndEpisode: 109 },
      { seasonNumber: 6, seasonTitle: 'Season 6: Arrancar: The Arrival Arc', year: 2007, episodeCount: 22, absoluteStartEpisode: 110, absoluteEndEpisode: 131 },
      { seasonNumber: 7, seasonTitle: 'Season 7: Arrancar: The Hueco Mundo Sneak Entry Arc', year: 2007, episodeCount: 20, absoluteStartEpisode: 132, absoluteEndEpisode: 151 },
      { seasonNumber: 8, seasonTitle: 'Season 8: The Fierce Fight Arc', year: 2007, episodeCount: 16, absoluteStartEpisode: 152, absoluteEndEpisode: 167 },
      { seasonNumber: 9, seasonTitle: 'Season 9: The New Captain Shusuke Amagai Arc (Filler Arc)', year: 2008, episodeCount: 22, absoluteStartEpisode: 168, absoluteEndEpisode: 189 },
      { seasonNumber: 10, seasonTitle: 'Season 10: Arrancar vs. Shinigami Arc', year: 2008, episodeCount: 16, absoluteStartEpisode: 190, absoluteEndEpisode: 205 },
      { seasonNumber: 11, seasonTitle: 'Season 11: The Past Arc (Turn Back the Pendulum)', year: 2009, episodeCount: 7, absoluteStartEpisode: 206, absoluteEndEpisode: 212 },
      { seasonNumber: 12, seasonTitle: 'Season 12: Decisive Battle of Karakura Arc', year: 2009, episodeCount: 17, absoluteStartEpisode: 213, absoluteEndEpisode: 229 },
      { seasonNumber: 13, seasonTitle: 'Season 13: Zanpakuto: The Alternate Tale Arc (Filler Arc)', year: 2009, episodeCount: 36, absoluteStartEpisode: 230, absoluteEndEpisode: 265 },
      { seasonNumber: 14, seasonTitle: 'Season 14: Arrancar: Downfall Arc', year: 2010, episodeCount: 51, absoluteStartEpisode: 266, absoluteEndEpisode: 316 },
      { seasonNumber: 15, seasonTitle: 'Season 15: Gotei 13 Invading Army Arc (Filler Arc)', year: 2011, episodeCount: 26, absoluteStartEpisode: 317, absoluteEndEpisode: 342 },
      { seasonNumber: 16, seasonTitle: 'Season 16: The Lost Agent Arc (Fullbringer)', year: 2011, episodeCount: 24, absoluteStartEpisode: 343, absoluteEndEpisode: 366 }
    ],
    fillerIntervals: [
      { start: 64, end: 109, status: 'filler', label: '⚠️ Bount Arc (Filler)', description: 'Non-canon anime original vampire Bount storyline. Safe to skip.' },
      { start: 168, end: 189, status: 'filler', label: '⚠️ Shusuke Amagai Arc (Filler)', description: 'Anime original Kasumioji clan & new captain storyline. Safe to skip.' },
      { start: 230, end: 265, status: 'filler', label: '⚠️ Zanpakuto Rebellion (Filler)', description: 'Muramasa awakens Zanpakuto spirits. High quality animation, but non-canon.' },
      { start: 317, end: 342, status: 'filler', label: '⚠️ Gotei 13 Invading Army (Filler)', description: 'Reigai mod souls mimic Gotei 13 captains. Safe to skip.' }
    ]
  },

  // Bleach: Thousand-Year Blood War (TMDB 214756, TVDB 400030, IMDb tt14986406)
  214756: {
    tmdbId: 214756,
    tvdbId: 400030,
    imdbId: 'tt14986406',
    canonicalTitle: 'Bleach: Thousand-Year Blood War',
    romajiTitle: 'Bleach: Sennen Kessen-hen',
    totalEpisodes: 39,
    defaultSeasonOrdering: 'aired',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1 (Part 1): The Blood Warfare', year: 2022, episodeCount: 13, absoluteStartEpisode: 1, absoluteEndEpisode: 13, overview: 'Yhwach and the Quincy Wandenreich invade the Soul Society.' },
      { seasonNumber: 2, seasonTitle: 'Season 2 (Part 2): The Separation', year: 2023, episodeCount: 13, absoluteStartEpisode: 14, absoluteEndEpisode: 26, overview: 'The Royal Guard fights the Schutzstaffel in the Soul King Palace.' },
      { seasonNumber: 3, seasonTitle: 'Season 3 (Part 3): The Conflict', year: 2024, episodeCount: 13, absoluteStartEpisode: 27, absoluteEndEpisode: 39, overview: 'Ichigo confronts Yhwach as the Almighty awakens.' }
    ]
  },

  // Naruto: Shippuden (TMDB 46260, TVDB 79349, IMDb tt0877057)
  46260: {
    tmdbId: 46260,
    tvdbId: 79349,
    imdbId: 'tt0877057',
    canonicalTitle: 'Naruto: Shippuden',
    romajiTitle: 'Naruto Shippuuden',
    totalEpisodes: 500,
    defaultSeasonOrdering: 'absolute',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1: Kazekage Rescue Mission', year: 2007, episodeCount: 32, absoluteStartEpisode: 1, absoluteEndEpisode: 32 },
      { seasonNumber: 2, seasonTitle: 'Season 2: Long-Awaited Reunion (Tenchi Bridge)', year: 2007, episodeCount: 21, absoluteStartEpisode: 33, absoluteEndEpisode: 53 },
      { seasonNumber: 3, seasonTitle: 'Season 3: Twelve Guardian Shinobi (Filler Arc)', year: 2008, episodeCount: 18, absoluteStartEpisode: 54, absoluteEndEpisode: 71 },
      { seasonNumber: 4, seasonTitle: 'Season 4: Immortal Devastators: Hidan and Kakuzu', year: 2008, episodeCount: 17, absoluteStartEpisode: 72, absoluteEndEpisode: 88 },
      { seasonNumber: 5, seasonTitle: 'Season 5: Three-Tails\' Appearance (Filler Arc)', year: 2008, episodeCount: 24, absoluteStartEpisode: 89, absoluteEndEpisode: 112 },
      { seasonNumber: 6, seasonTitle: 'Season 6: Master\'s Prophecy & Vengeance (Jiraiya vs Pain)', year: 2009, episodeCount: 31, absoluteStartEpisode: 113, absoluteEndEpisode: 143 },
      { seasonNumber: 7, seasonTitle: 'Season 7: Six-Tails Unleashed (Filler Arc)', year: 2009, episodeCount: 8, absoluteStartEpisode: 144, absoluteEndEpisode: 151 },
      { seasonNumber: 8, seasonTitle: 'Season 8: Two Saviors (Pain\'s Assault)', year: 2010, episodeCount: 24, absoluteStartEpisode: 152, absoluteEndEpisode: 175 },
      { seasonNumber: 9, seasonTitle: 'Season 9: Past Arc: The Locus of Konoha (Filler Arc)', year: 2010, episodeCount: 21, absoluteStartEpisode: 176, absoluteEndEpisode: 196 },
      { seasonNumber: 10, seasonTitle: 'Season 10: Five Kage Summit', year: 2011, episodeCount: 25, absoluteStartEpisode: 197, absoluteEndEpisode: 221 },
      { seasonNumber: 11, seasonTitle: 'Season 11: Paradise on the Ship (Filler Arc)', year: 2011, episodeCount: 21, absoluteStartEpisode: 222, absoluteEndEpisode: 242 },
      { seasonNumber: 12, seasonTitle: 'Season 12: Nine-Tails Taming & Fate\'s Outset', year: 2012, episodeCount: 33, absoluteStartEpisode: 243, absoluteEndEpisode: 275 },
      { seasonNumber: 13, seasonTitle: 'Season 13: Seven Shinobi Swordsmen', year: 2012, episodeCount: 20, absoluteStartEpisode: 276, absoluteEndEpisode: 295 },
      { seasonNumber: 14, seasonTitle: 'Season 14: Fourth Shinobi World War: Climax', year: 2013, episodeCount: 25, absoluteStartEpisode: 296, absoluteEndEpisode: 320 },
      { seasonNumber: 15, seasonTitle: 'Season 15: Kakashi: Shadow of the ANBU Black Ops', year: 2014, episodeCount: 16, absoluteStartEpisode: 349, absoluteEndEpisode: 361 },
      { seasonNumber: 16, seasonTitle: 'Season 16: Kaguya Otsutsuki Strikes', year: 2016, episodeCount: 20, absoluteStartEpisode: 458, absoluteEndEpisode: 479 },
      { seasonNumber: 17, seasonTitle: 'Season 17: Naruto and Sasuke: The Final Battle', year: 2016, episodeCount: 21, absoluteStartEpisode: 480, absoluteEndEpisode: 500 }
    ],
    fillerIntervals: [
      { start: 57, end: 71, status: 'filler', label: '⚠️ Twelve Guardian Shinobi (Filler)', description: 'Sora pseudojinchuriki filler arc. Safe to skip.' },
      { start: 91, end: 112, status: 'filler', label: '⚠️ Three-Tails Appearance (Filler)', description: 'Guren and Yukimaru filler arc. Safe to skip.' },
      { start: 144, end: 151, status: 'filler', label: '⚠️ Six-Tails Unleashed (Filler)', description: 'Utakata filler arc. Safe to skip.' },
      { start: 170, end: 171, status: 'filler', label: '⚠️ Naruto Legacy (Filler)', description: 'Recap filler episode.' },
      { start: 176, end: 196, status: 'filler', label: '⚠️ Locus of Konoha (Filler)', description: 'Flashback filler episodes. Safe to skip.' },
      { start: 223, end: 242, status: 'filler', label: '⚠️ Paradise on the Ship (Filler)', description: 'Sea voyage filler episodes. Safe to skip.' },
      { start: 257, end: 260, status: 'filler', label: '⚠️ Two-Man Team (Filler)', description: 'Flashback filler.' },
      { start: 279, end: 281, status: 'filler', label: '⚠️ White Zetsu Trap (Filler)', description: 'War filler side stories.' },
      { start: 284, end: 295, status: 'filler', label: '⚠️ Power (Chikara) Special (Filler)', description: 'High-budget 6-episode anime special.' },
      { start: 303, end: 320, status: 'filler', label: '⚠️ War Side Stories (Filler)', description: 'Reanimated shinobi filler fights.' },
      { start: 347, end: 361, status: 'anime_canon', label: '🔵 Kakashi ANBU Arc (Anime Canon)', description: 'Canon-adjacent backstory supervised by Masashi Kishimoto.' },
      { start: 394, end: 413, status: 'filler', label: '⚠️ In Naruto\'s Footsteps: Chunin Exam (Filler)', description: 'Sand Village Chunin exams filler.' },
      { start: 427, end: 450, status: 'filler', label: '⚠️ Jiraiya Ninja Scrolls (Filler)', description: 'Infinite Tsukuyomi dream filler. Safe to skip.' }
    ]
  },

  // One Piece (TMDB 37854, TVDB 81797, IMDb tt0388629) — Xperience 23-season layout
  37854: {
    tmdbId: 37854,
    tvdbId: 81797,
    imdbId: 'tt0388629',
    canonicalTitle: 'One Piece',
    romajiTitle: 'One Piece',
    totalEpisodes: 1179,
    defaultSeasonOrdering: 'aired',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1', year: 1999, episodeCount: 8, absoluteStartEpisode: 1, absoluteEndEpisode: 8 },
      { seasonNumber: 2, seasonTitle: 'Season 2', year: 1999, episodeCount: 22, absoluteStartEpisode: 9, absoluteEndEpisode: 30 },
      { seasonNumber: 3, seasonTitle: 'Season 3', year: 2000, episodeCount: 17, absoluteStartEpisode: 31, absoluteEndEpisode: 47 },
      { seasonNumber: 4, seasonTitle: 'Season 4', year: 2000, episodeCount: 13, absoluteStartEpisode: 48, absoluteEndEpisode: 60 },
      { seasonNumber: 5, seasonTitle: 'Season 5', year: 2001, episodeCount: 9, absoluteStartEpisode: 61, absoluteEndEpisode: 69 },
      { seasonNumber: 6, seasonTitle: 'Season 6', year: 2001, episodeCount: 22, absoluteStartEpisode: 70, absoluteEndEpisode: 91 },
      { seasonNumber: 7, seasonTitle: 'Season 7', year: 2001, episodeCount: 39, absoluteStartEpisode: 92, absoluteEndEpisode: 130 },
      { seasonNumber: 8, seasonTitle: 'Season 8', year: 2002, episodeCount: 13, absoluteStartEpisode: 131, absoluteEndEpisode: 143 },
      { seasonNumber: 9, seasonTitle: 'Season 9', year: 2003, episodeCount: 52, absoluteStartEpisode: 144, absoluteEndEpisode: 195 },
      { seasonNumber: 10, seasonTitle: 'Season 10', year: 2004, episodeCount: 31, absoluteStartEpisode: 196, absoluteEndEpisode: 226 },
      { seasonNumber: 11, seasonTitle: 'Season 11', year: 2005, episodeCount: 99, absoluteStartEpisode: 227, absoluteEndEpisode: 325 },
      { seasonNumber: 12, seasonTitle: 'Season 12', year: 2007, episodeCount: 56, absoluteStartEpisode: 326, absoluteEndEpisode: 381 },
      { seasonNumber: 13, seasonTitle: 'Season 13', year: 2008, episodeCount: 100, absoluteStartEpisode: 382, absoluteEndEpisode: 481 },
      { seasonNumber: 14, seasonTitle: 'Season 14', year: 2011, episodeCount: 35, absoluteStartEpisode: 482, absoluteEndEpisode: 516 },
      { seasonNumber: 15, seasonTitle: 'Season 15', year: 2011, episodeCount: 62, absoluteStartEpisode: 517, absoluteEndEpisode: 578 },
      { seasonNumber: 16, seasonTitle: 'Season 16', year: 2013, episodeCount: 49, absoluteStartEpisode: 579, absoluteEndEpisode: 627 },
      { seasonNumber: 17, seasonTitle: 'Season 17', year: 2014, episodeCount: 118, absoluteStartEpisode: 628, absoluteEndEpisode: 745 },
      { seasonNumber: 18, seasonTitle: 'Season 18', year: 2016, episodeCount: 33, absoluteStartEpisode: 746, absoluteEndEpisode: 778 },
      { seasonNumber: 19, seasonTitle: 'Season 19', year: 2017, episodeCount: 98, absoluteStartEpisode: 779, absoluteEndEpisode: 876 },
      { seasonNumber: 20, seasonTitle: 'Season 20', year: 2019, episodeCount: 14, absoluteStartEpisode: 877, absoluteEndEpisode: 890 },
      { seasonNumber: 21, seasonTitle: 'Season 21', year: 2019, episodeCount: 194, absoluteStartEpisode: 891, absoluteEndEpisode: 1084 },
      { seasonNumber: 22, seasonTitle: 'Season 22', year: 2023, episodeCount: 70, absoluteStartEpisode: 1085, absoluteEndEpisode: 1154 },
      { seasonNumber: 23, seasonTitle: 'Season 23', year: 2026, episodeCount: 25, absoluteStartEpisode: 1155, absoluteEndEpisode: 1179 }
    ],
    fillerIntervals: [
      { start: 54, end: 61, status: 'filler', label: '⚠️ Warship Island (Filler)', description: 'Apis & Millennium Dragon filler.' },
      { start: 131, end: 143, status: 'filler', label: '⚠️ Post-Alabasta & Rainbow Mist (Filler)', description: 'Straw Hat side stories.' },
      { start: 196, end: 206, status: 'anime_canon', label: '🔵 G-8 Marine Base Arc (Fan Favorite)', description: 'Outstanding non-canon Marine base arc with Commander Jonathan.' },
      { start: 220, end: 228, status: 'filler', label: '⚠️ Ocean\'s Dream & Foxy Return (Filler)', description: 'Memory theft side arc.' },
      { start: 326, end: 336, status: 'filler', label: '⚠️ Lovely Land / Ice Hunter (Filler)', description: 'Accino family side arc.' },
      { start: 382, end: 384, status: 'filler', label: '⚠️ Spa Island (Filler)', description: 'Resort filler.' }
    ]
  },

  // Frieren: Beyond Journey's End (TMDB 209867, TVDB 426865, IMDb tt22248376)
  209867: {
    tmdbId: 209867,
    tvdbId: 426865,
    imdbId: 'tt22248376',
    canonicalTitle: 'Frieren: Beyond Journey\'s End',
    romajiTitle: 'Sousou no Frieren',
    totalEpisodes: 40,
    defaultSeasonOrdering: 'aired',
    seasons: [
      {
        seasonNumber: 1,
        seasonTitle: 'Season 1: Journey to Ende & Aura the Guillotine',
        year: 2023,
        episodeCount: 16,
        absoluteStartEpisode: 1,
        absoluteEndEpisode: 16,
        overview: 'After defeating the Demon King with the Hero Party, elven mage Frieren sets out on a journey to Ende with Fern and Stark to understand humanity and reunite with Himmel.'
      },
      {
        seasonNumber: 2,
        seasonTitle: 'Season 2: First Class Mage Exam Arc',
        year: 2024,
        episodeCount: 12,
        absoluteStartEpisode: 17,
        absoluteEndEpisode: 28,
        overview: 'In the magical metropolis of Äußerst, Frieren and Fern undertake the grueling First-Class Mage Exam administered by the Continental Magic Association and Great Mage Serie.'
      },
      {
        seasonNumber: 3,
        seasonTitle: 'Season 3: Northern Plateau & Macht of the Golden Land',
        year: 2026,
        episodeCount: 12,
        absoluteStartEpisode: 29,
        absoluteEndEpisode: 40,
        overview: 'Venturing deep into the perilous Northern Plateau toward Aureole, Frieren faces the demon sage Macht of the Golden Land, ancient curses, and the mysteries of El Dorado.'
      }
    ]
  },

  // Chainsaw Man (TMDB 114410, TVDB 393433, IMDb tt13616990)
  114410: {
    tmdbId: 114410,
    tvdbId: 393433,
    imdbId: 'tt13616990',
    canonicalTitle: 'Chainsaw Man',
    romajiTitle: 'Chainsaw Man',
    totalEpisodes: 12,
    defaultSeasonOrdering: 'aired',
    seasons: [
      {
        seasonNumber: 1,
        seasonTitle: 'Season 1: Public Safety Devil Hunter Arc',
        year: 2022,
        episodeCount: 12,
        absoluteStartEpisode: 1,
        absoluteEndEpisode: 12,
        overview: 'Denji merges with Pochita to become Chainsaw Man and joins Makima\'s Public Safety division.'
      }
    ]
  },

  // Spy x Family (TMDB 120089, TVDB 403810, IMDb tt13706018)
  120089: {
    tmdbId: 120089,
    tvdbId: 403810,
    imdbId: 'tt13706018',
    canonicalTitle: 'Spy x Family',
    romajiTitle: 'Spy x Family',
    totalEpisodes: 37,
    defaultSeasonOrdering: 'aired',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1: Operation Strix', year: 2022, episodeCount: 25, absoluteStartEpisode: 1, absoluteEndEpisode: 25 },
      { seasonNumber: 2, seasonTitle: 'Season 2: Cruise Adventure & Great Family', year: 2023, episodeCount: 12, absoluteStartEpisode: 26, absoluteEndEpisode: 37 }
    ]
  },

  // Vinland Saga (TMDB 89006, TVDB 359247, IMDb tt10233448)
  89006: {
    tmdbId: 89006,
    tvdbId: 359247,
    imdbId: 'tt10233448',
    canonicalTitle: 'Vinland Saga',
    romajiTitle: 'Vinland Saga',
    totalEpisodes: 48,
    defaultSeasonOrdering: 'aired',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1: War in England & Askeladd Arc', year: 2019, episodeCount: 24, absoluteStartEpisode: 1, absoluteEndEpisode: 24 },
      { seasonNumber: 2, seasonTitle: 'Season 2: Ketil\'s Farm & Slave Arc', year: 2023, episodeCount: 24, absoluteStartEpisode: 25, absoluteEndEpisode: 48 }
    ]
  },

  // Dandadan (TMDB 240411, TVDB 442220, IMDb tt30217412)
  240411: {
    tmdbId: 240411,
    tvdbId: 442220,
    imdbId: 'tt30217412',
    canonicalTitle: 'Dandadan',
    romajiTitle: 'Dandadan',
    totalEpisodes: 12,
    defaultSeasonOrdering: 'aired',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1: Turbo Granny & Alien Encounters', year: 2024, episodeCount: 12, absoluteStartEpisode: 1, absoluteEndEpisode: 12 }
    ]
  },

  // Blue Lock (TMDB 135157, TVDB 408018, IMDb tt15239678)
  135157: {
    tmdbId: 135157,
    tvdbId: 408018,
    imdbId: 'tt15239678',
    canonicalTitle: 'Blue Lock',
    romajiTitle: 'Blue Lock',
    totalEpisodes: 38,
    defaultSeasonOrdering: 'aired',
    seasons: [
      { seasonNumber: 1, seasonTitle: 'Season 1: Blue Lock Selection Trials', year: 2022, episodeCount: 24, absoluteStartEpisode: 1, absoluteEndEpisode: 24 },
      { seasonNumber: 2, seasonTitle: 'Season 2: U-20 Japan Match Arc', year: 2024, episodeCount: 14, absoluteStartEpisode: 25, absoluteEndEpisode: 38 }
    ]
  }
};

export class AnimeTvdbMapper {
  /**
   * Returns full canonical metadata entry for an anime title by TMDB or TVDB ID.
   */
  getAnimeTvdbEntry(id: number): AnimeTvdbEntry | null {
    if (CANONICAL_ANIME_CATALOG[id]) {
      return CANONICAL_ANIME_CATALOG[id];
    }
    for (const entry of Object.values(CANONICAL_ANIME_CATALOG)) {
      if (entry.tvdbId === id) return entry;
    }
    return null;
  }

  /**
   * Season names and counts are resolved dynamically from Xperience + TMDB/TVDB
   * (never hardcoded from stale static catalogs).
   */
  getCanonicalArcTitle(_tmdbId: number, _seasonNumber: number): string | null {
    return null;
  }

  /**
   * Season availability is driven exclusively by Xperience.
   */
  getCuratedArcs(_tmdbId: number): AnimeSeasonArc[] | null {
    return null;
  }

  /**
   * Returns canonical IMDb ID for anime (crucial for AIOstreams / Torrentio / stream aggregators).
   */
  getCanonicalImdbId(tmdbId: number): string | null {
    const entry = this.getAnimeTvdbEntry(tmdbId);
    return entry?.imdbId || null;
  }

  /**
   * Returns canonical TVDB ID for anime.
   */
  getCanonicalTvdbId(tmdbId: number): number | null {
    const entry = this.getAnimeTvdbEntry(tmdbId);
    return entry?.tvdbId || null;
  }

  /**
   * Calculates the Absolute Episode number from Season Number & Episode Number.
   */
  getAbsoluteEpisodeNumber(tmdbId: number, seasonNumber: number, episodeNumber: number): number | null {
    const entry = this.getAnimeTvdbEntry(tmdbId);
    if (!entry) return null;

    const season = entry.seasons.find(s => s.seasonNumber === seasonNumber);
    if (!season || season.absoluteStartEpisode === undefined) {
      return null;
    }
    return season.absoluteStartEpisode + (episodeNumber - 1);
  }

  /**
   * Calculates the Aired Season & Episode from an Absolute Episode number.
   */
  getAiredFromAbsolute(tmdbId: number, absoluteEpisode: number): { seasonNumber: number; episodeNumber: number } | null {
    const entry = this.getAnimeTvdbEntry(tmdbId);
    if (!entry) return null;

    for (const season of entry.seasons) {
      if (
        season.absoluteStartEpisode !== undefined &&
        season.absoluteEndEpisode !== undefined &&
        absoluteEpisode >= season.absoluteStartEpisode &&
        absoluteEpisode <= season.absoluteEndEpisode
      ) {
        return {
          seasonNumber: season.seasonNumber,
          episodeNumber: absoluteEpisode - season.absoluteStartEpisode + 1
        };
      }
    }
    return null;
  }

  /**
   * Returns whether an episode is Canon or Filler with descriptive badge metadata.
   */
  getFillerStatus(tmdbId: number, seasonNumber: number, episodeNumber: number): AnimeFillerInfo | null {
    const entry = this.getAnimeTvdbEntry(tmdbId);
    if (!entry) {
      return null;
    }
    if (!entry.fillerIntervals || entry.fillerIntervals.length === 0) {
      return {
        status: 'manga_canon',
        label: 'Manga Canon',
        description: 'Faithful canonical manga storyline progression.',
        canSkip: false
      };
    }

    const abs = this.getAbsoluteEpisodeNumber(tmdbId, seasonNumber, episodeNumber);
    const targetEpisode = abs !== null ? abs : episodeNumber;

    for (const interval of entry.fillerIntervals) {
      if (targetEpisode >= interval.start && targetEpisode <= interval.end) {
        return {
          status: interval.status,
          label: interval.label,
          description: interval.description,
          canSkip: interval.status === 'filler'
        };
      }
    }

    return {
      status: 'manga_canon',
      label: 'Manga Canon',
      description: 'Official canonical manga storyline.',
      canSkip: false
    };
  }
}

export const animeTvdbMapper = new AnimeTvdbMapper();
