/**
 * Unified Genre, Demographic & Anime Taxonomy Engine
 *
 * Strictly separates:
 *   - 'genre'          (conventional genres: Action, Adventure, Drama, Thriller, Psychological, etc.)
 *   - 'demographic'    (editorial target demographics: Shounen, Seinen, Shoujo, Josei)
 *   - 'anime-category' (anime-native storytelling categories: Isekai, Mecha, Slice of Life, School)
 *   - 'theme'          (cross-genre thematic classifications: Dark Fantasy, Supernatural, Martial Arts, etc.)
 *
 * Metadata priority:
 *   - Rankings (Top 10 & ranked leaderboards): MDBList (mandatory)
 *   - General genre discovery & filtering: TMDB native discovery (primary) -> TVDB (secondary) -> MDBList (final fallback)
 */

export type ClassificationKind = 'genre' | 'demographic' | 'anime-category' | 'theme';
export type GenreScope = 'general' | 'anime';

export interface GenreCollectionSpec {
  id: string;
  title: string;
  subtitle: string;
  /** Optional MDBList slug when this collection is a ranked MDBList curation */
  mdblistSlug?: string;
  /** Native TMDB discover filters when powered by TMDB */
  tmdbGenreIds?: number[];
  tmdbMovieGenreIds?: number[];
  tmdbTvGenreIds?: number[];
  tmdbKeywordIds?: string;
  sortBy?: string;
  minVoteCount?: number;
  minYear?: number;
  maxYear?: number;
  animeOnly?: boolean;
  mediaType?: 'movie' | 'tv' | 'all';
}

export interface GenreDefinition {
  id: string;
  slug: string;
  name: string;
  classification: ClassificationKind;
  classificationLabel: string;
  /** Legacy compatibility field */
  category: 'mainstream' | 'anime' | 'demographic' | 'theme';
  description: string;
  animeDescription?: string;
  accentHex: string;
  tmdbMovieGenreId?: number;
  tmdbTvGenreId?: number;
  /** Verified TMDB keyword IDs (OR-joined with '|') for native TMDB /discover queries */
  tmdbKeywordIds?: string;
  /** Whether this classification primarily belongs to anime */
  animeFocused?: boolean;
  /** Whether this genre is featured in the General Entertainment directory */
  inGeneralDirectory?: boolean;
  /** Whether this genre is featured in the Anime directory */
  inAnimeDirectory?: boolean;
  /** Mandatory MDBList public list slugs for Top 10 & ranked leaderboards */
  mdblistGeneralSlug?: string;
  mdblistGeneralTvSlug?: string;
  mdblistAnimeSlug?: string;
  mdblistAnimeTrendingSlug?: string;
  /** Curated sub-collections tailored specifically to this genre */
  collections?: GenreCollectionSpec[];
  /** Keywords/aliases from TMDB, TVDB, or MDBList that map cleanly to this classification */
  aliases: string[];
}

export const GENRE_TAXONOMY: GenreDefinition[] = [
  // =========================================================================
  // GENERAL ENTERTAINMENT & SHARED GENRES
  // =========================================================================
  {
    id: 'action',
    slug: 'action',
    name: 'Action',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'High-velocity set pieces, kinetic choreography, tactical showdowns, and relentless stakes across cinema, television, and battle anime.',
    animeDescription: 'Kinetic sakuga battles, tournament arcs, tactical combat systems, and adrenaline-charged anime clashes.',
    accentHex: '#e11d48',
    tmdbMovieGenreId: 28,
    tmdbTvGenreId: 10759,
    inGeneralDirectory: true,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'treb118/best-action-movies',
    mdblistGeneralTvSlug: 'ngalbraith/tv-top-action',
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-action-shows',
    collections: [
      {
        id: 'critically-acclaimed-action',
        title: 'Critically Acclaimed Action',
        subtitle: 'Highest voter-consensus action benchmarks',
        tmdbMovieGenreIds: [28],
        tmdbTvGenreIds: [10759],
        sortBy: 'vote_average.desc',
        minVoteCount: 400
      },
      {
        id: 'action-thrillers',
        title: 'High-Stakes Action Thrillers',
        subtitle: 'Espionage, tactical pursuits, and survival action',
        tmdbMovieGenreIds: [28, 53],
        tmdbTvGenreIds: [10759, 9648],
        sortBy: 'popularity.desc',
        minVoteCount: 150
      }
    ],
    aliases: ['action', 'action & adventure', 'battle', 'combat', 'fight', 'fighting']
  },
  {
    id: 'adventure',
    slug: 'adventure',
    name: 'Adventure',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Grand expeditions, uncharted frontiers, perilous quests, and sweeping journeys across mythic and earthly worlds.',
    animeDescription: 'Sweeping anime odysseys across fantastical continents, uncharted seas, and perilous guild frontiers.',
    accentHex: '#f59e0b',
    tmdbMovieGenreId: 12,
    tmdbTvGenreId: 10759,
    inGeneralDirectory: true,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'keithbarber/letterboxd-top-adventure',
    mdblistGeneralTvSlug: 'orangebyte/adventure',
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-adventure-shows',
    collections: [
      {
        id: 'epic-fantasy-expeditions',
        title: 'Epic Fantasy Expeditions',
        subtitle: 'Grand quests blending adventure and world-building',
        tmdbMovieGenreIds: [12, 14],
        tmdbTvGenreIds: [10759, 10765],
        sortBy: 'vote_average.desc',
        minVoteCount: 250
      },
      {
        id: 'modern-adventure-epics',
        title: 'Modern Adventure Epics',
        subtitle: 'Standout journeys released since 2020',
        tmdbMovieGenreIds: [12],
        tmdbTvGenreIds: [10759],
        minYear: 2020,
        sortBy: 'popularity.desc',
        minVoteCount: 100
      }
    ],
    aliases: ['adventure', 'quest', 'journey', 'expedition', 'travel', 'treasure hunt']
  },
  {
    id: 'drama',
    slug: 'drama',
    name: 'Drama',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Prestige character studies, moral reckonings, intimate family sagas, and emotionally resonant storytelling.',
    animeDescription: 'Deeply human anime portraits exploring grief, ambition, coming-of-age, and complex bonds.',
    accentHex: '#6366f1',
    tmdbMovieGenreId: 18,
    tmdbTvGenreId: 18,
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'keithbarber/letterboxd-top-dramas',
    mdblistGeneralTvSlug: 'metal7223/emmy-award-drama-show-nominees',
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-drama-shows',
    collections: [
      {
        id: 'prestige-character-studies',
        title: 'Prestige Character Studies',
        subtitle: 'Critically celebrated dramatic masterpieces',
        tmdbMovieGenreIds: [18],
        tmdbTvGenreIds: [18],
        sortBy: 'vote_average.desc',
        minVoteCount: 500
      },
      {
        id: 'crime-and-moral-drama',
        title: 'Moral Ambiguity & Crime Drama',
        subtitle: 'High-wire dramatic tension in the criminal underworld',
        tmdbMovieGenreIds: [18, 80],
        tmdbTvGenreIds: [18, 80],
        sortBy: 'vote_average.desc',
        minVoteCount: 250
      }
    ],
    aliases: ['drama', 'tragedy', 'melodrama', 'character study']
  },
  {
    id: 'thriller',
    slug: 'thriller',
    name: 'Thriller',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Razor-edge suspense, paranoid conspiracies, relentless cat-and-mouse chases, and white-knuckle twists.',
    accentHex: '#dc2626',
    tmdbMovieGenreId: 53,
    tmdbTvGenreId: 9648,
    tmdbKeywordIds: '10085|10714|156395',
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'keithbarber/letterboxd-top-thriller',
    mdblistGeneralTvSlug: 'snoak/thriller-shows',
    mdblistAnimeSlug: 'uzuoli9/anime-psychological',
    collections: [
      {
        id: 'edge-of-seat-suspense',
        title: 'Edge-of-Your-Seat Classics',
        subtitle: 'Acclaimed thrillers with tight narrative tension',
        tmdbMovieGenreIds: [53],
        tmdbTvGenreIds: [9648, 80],
        sortBy: 'vote_average.desc',
        minVoteCount: 400
      },
      {
        id: 'crime-thrillers',
        title: 'Noir & Crime Thrillers',
        subtitle: 'Investigations, heists, and dangerous double-crosses',
        tmdbMovieGenreIds: [53, 80],
        tmdbTvGenreIds: [80, 9648],
        sortBy: 'popularity.desc',
        minVoteCount: 150
      }
    ],
    aliases: ['thriller', 'suspense', 'cat and mouse', 'espionage', 'spy', 'tension', 'neo-noir']
  },
  {
    id: 'mystery',
    slug: 'mystery',
    name: 'Mystery',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Labyrinthine whodunits, cold-case obsessions, unreliable narrators, and clues hidden in plain sight.',
    accentHex: '#8b5cf6',
    tmdbMovieGenreId: 9648,
    tmdbTvGenreId: 9648,
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'throughout/best-mystery-movies',
    mdblistGeneralTvSlug: 'throughout/best-mystery-series',
    mdblistAnimeSlug: 'uzuoli9/anime-psychological',
    collections: [
      {
        id: 'detective-investigations',
        title: 'Masterclass Investigations',
        subtitle: 'Top-rated detective and mystery puzzles',
        tmdbMovieGenreIds: [9648],
        tmdbTvGenreIds: [9648],
        sortBy: 'vote_average.desc',
        minVoteCount: 300
      },
      {
        id: 'dark-mysteries',
        title: 'Dark & Atmospheric Mysteries',
        subtitle: 'Unsettling enigmas where every clue deepens the dread',
        tmdbMovieGenreIds: [9648, 53],
        tmdbTvGenreIds: [9648, 18],
        sortBy: 'popularity.desc',
        minVoteCount: 150
      }
    ],
    aliases: ['mystery', 'whodunit', 'investigation', 'conspiracy', 'unsolved', 'enigma']
  },
  {
    id: 'crime',
    slug: 'crime',
    name: 'Crime',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Underworld empires, intricate heists, methodical forensic hunts, and the thin line between law and corruption.',
    accentHex: '#f97316',
    tmdbMovieGenreId: 80,
    tmdbTvGenreId: 80,
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'master513/top-crime-movies',
    mdblistGeneralTvSlug: 'ngalbraith/tv-top-crime',
    collections: [
      {
        id: 'prestige-crime-sagas',
        title: 'Prestige Crime Sagas',
        subtitle: 'Defining syndicate, cartel, and detective storytelling',
        tmdbMovieGenreIds: [80, 18],
        tmdbTvGenreIds: [80, 18],
        sortBy: 'vote_average.desc',
        minVoteCount: 400
      },
      {
        id: 'forensic-and-investigative',
        title: 'Forensic & Investigative Hunts',
        subtitle: 'Cold-blooded cases and relentless pursuit',
        tmdbMovieGenreIds: [80, 9648],
        tmdbTvGenreIds: [80, 9648],
        sortBy: 'popularity.desc',
        minVoteCount: 150
      }
    ],
    aliases: ['crime', 'detective', 'serial killer', 'mafia', 'yakuza', 'heist', 'organized crime', 'police']
  },
  {
    id: 'horror',
    slug: 'horror',
    name: 'Horror',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Creeping dread, supernatural hauntings, folk nightmares, and uncompromising visions of terror.',
    accentHex: '#b91c1c',
    tmdbMovieGenreId: 27,
    tmdbTvGenreId: 9648,
    tmdbKeywordIds: '12339|6152',
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'smccrack/letterboxd-100-best-horror-movies',
    mdblistGeneralTvSlug: 'toothmaniac/top-horror-shows',
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-horror-shows',
    collections: [
      {
        id: 'elevated-horror',
        title: 'Acclaimed & Elevated Horror',
        subtitle: 'Atmospheric nightmares praised by critics and fans',
        tmdbMovieGenreIds: [27],
        tmdbTvGenreIds: [9648],
        tmdbKeywordIds: '12339|6152',
        sortBy: 'vote_average.desc',
        minVoteCount: 250
      },
      {
        id: 'supernatural-terrors',
        title: 'Supernatural & Occult Terrors',
        subtitle: 'Curses, hauntings, and unseen entities',
        tmdbMovieGenreIds: [27],
        tmdbTvGenreIds: [9648, 10765],
        tmdbKeywordIds: '6152|15001',
        sortBy: 'popularity.desc',
        minVoteCount: 100
      }
    ],
    aliases: ['horror', 'zombie', 'slasher', 'haunting', 'ghost', 'monster', 'body horror', 'gore']
  },
  {
    id: 'romance',
    slug: 'romance',
    name: 'Romance',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Slow-burn chemistry, bittersweet longing, luminous love stories, and timeless emotional connections.',
    accentHex: '#ec4899',
    tmdbMovieGenreId: 10749,
    tmdbTvGenreId: 18,
    tmdbKeywordIds: '9840|9673',
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'streetpig/top-romance-movies-rotten-tomatoes',
    mdblistGeneralTvSlug: 'snoak/popular-romance-shows',
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-shoujo-shows',
    collections: [
      {
        id: 'timeless-romantic-dramas',
        title: 'Timeless Romantic Dramas',
        subtitle: 'Poignant, critically revered love stories',
        tmdbMovieGenreIds: [10749, 18],
        tmdbTvGenreIds: [18],
        tmdbKeywordIds: '9840',
        sortBy: 'vote_average.desc',
        minVoteCount: 300
      },
      {
        id: 'romantic-comedies',
        title: 'Charming Romantic Comedies',
        subtitle: 'Sharp banter, warm chemistry, and feel-good escapes',
        tmdbMovieGenreIds: [10749, 35],
        tmdbTvGenreIds: [35],
        tmdbKeywordIds: '9840',
        sortBy: 'popularity.desc',
        minVoteCount: 120
      }
    ],
    aliases: ['romance', 'romantic', 'love', 'love triangle', 'romantic comedy', 'romcom']
  },
  {
    id: 'comedy',
    slug: 'comedy',
    name: 'Comedy',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Razor-sharp satire, ensemble brilliance, deadpan wit, and crowd-pleasing comedic escapades.',
    accentHex: '#eab308',
    tmdbMovieGenreId: 35,
    tmdbTvGenreId: 35,
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'ngalbraith/top-comedy',
    mdblistGeneralTvSlug: 'bacon666666/emmy-award-comedy-show-nominees',
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-comedy-shows',
    collections: [
      {
        id: 'smart-comedy-and-satire',
        title: 'Award-Worthy Comedy & Satire',
        subtitle: 'Highest-rated comedies across film and television',
        tmdbMovieGenreIds: [35],
        tmdbTvGenreIds: [35],
        sortBy: 'vote_average.desc',
        minVoteCount: 400
      },
      {
        id: 'action-and-adventure-comedy',
        title: 'Action-Packed Comedies',
        subtitle: 'Big laughs paired with blockbuster momentum',
        tmdbMovieGenreIds: [35, 28],
        tmdbTvGenreIds: [35, 10759],
        sortBy: 'popularity.desc',
        minVoteCount: 150
      }
    ],
    aliases: ['comedy', 'parody', 'satire', 'gag humor', 'slapstick', 'dark comedy']
  },
  {
    id: 'science-fiction',
    slug: 'science-fiction',
    name: 'Science Fiction',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Speculative futures, deep-space voyages, cybernetic ethics, and mind-bending encounters with the unknown.',
    accentHex: '#06b6d4',
    tmdbMovieGenreId: 878,
    tmdbTvGenreId: 10765,
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'jwalton4th/the-best-sci-fi-ever',
    mdblistGeneralTvSlug: 'a3sh/best-sci-fi-tv-shows-ever',
    collections: [
      {
        id: 'visionary-sci-fi',
        title: 'Visionary Sci-Fi Benchmarks',
        subtitle: 'Cerebral and visually groundbreaking speculative works',
        tmdbMovieGenreIds: [878],
        tmdbTvGenreIds: [10765],
        sortBy: 'vote_average.desc',
        minVoteCount: 400
      },
      {
        id: 'cyberpunk-and-dystopia',
        title: 'Cyberpunk & Near-Future Worlds',
        subtitle: 'Neon dystopias, AI dilemmas, and technological frontiers',
        tmdbMovieGenreIds: [878],
        tmdbTvGenreIds: [10765],
        tmdbKeywordIds: '12190|4565',
        sortBy: 'popularity.desc',
        minVoteCount: 50
      }
    ],
    aliases: ['science fiction', 'sci-fi', 'scifi', 'space', 'space opera', 'alien', 'futuristic', 'artificial intelligence']
  },
  {
    id: 'fantasy',
    slug: 'fantasy',
    name: 'Fantasy',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Arcane realms, mythic lore, warring kingdoms, and wondrous worlds forged beyond the laws of nature.',
    accentHex: '#a855f7',
    tmdbMovieGenreId: 14,
    tmdbTvGenreId: 10765,
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'keithbarber/letterboxd-top-fantasy',
    mdblistGeneralTvSlug: 'rizreflects/fantasy-movies',
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-isekai-shows',
    collections: [
      {
        id: 'high-fantasy-epics',
        title: 'High Fantasy Epics',
        subtitle: 'Sprawling magical kingdoms and mythic storytelling',
        tmdbMovieGenreIds: [14, 12],
        tmdbTvGenreIds: [10765, 10759],
        sortBy: 'vote_average.desc',
        minVoteCount: 300
      },
      {
        id: 'dark-and-gothic-fantasy',
        title: 'Dark & Gothic Realms',
        subtitle: 'Morally shadowed fantasy worlds with grave stakes',
        tmdbMovieGenreIds: [14],
        tmdbTvGenreIds: [10765],
        tmdbKeywordIds: '177895',
        sortBy: 'popularity.desc',
        minVoteCount: 40
      }
    ],
    aliases: ['fantasy', 'magic', 'sorcery', 'elves', 'dragon', 'wizard', 'high fantasy', 'mythical']
  },
  {
    id: 'psychological',
    slug: 'psychological',
    name: 'Psychological',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'theme',
    description: 'Fractured perception, battles of intellect, obsessive mind games, and deep explorations of the human psyche.',
    animeDescription: 'Cerebral anime mind-games, fractured identities, unreliable perception, and high-stakes psychological duels.',
    accentHex: '#7c3aed',
    tmdbKeywordIds: '272553|12565',
    inGeneralDirectory: true,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'k0meta/psychological-spiral',
    mdblistGeneralTvSlug: 'zulucs/detectiveserial-killerpsychological-thriller-tv',
    mdblistAnimeSlug: 'uzuoli9/anime-psychological',
    collections: [
      {
        id: 'mind-bending-cinema',
        title: 'Mind-Bending & Unreliable Narrators',
        subtitle: 'Stories that fracture certainty until the final frame',
        tmdbKeywordIds: '272553|12565',
        sortBy: 'vote_average.desc',
        minVoteCount: 100
      },
      {
        id: 'psychological-anime-duels',
        title: 'Psychological Anime Masterworks',
        subtitle: 'Intense anime studies of sanity, guilt, and strategy',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '272553|12565',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 30
      }
    ],
    aliases: ['psychological', 'mind game', 'mindfuck', 'paranoia', 'sanity', 'trauma', 'identity', 'manipulation', 'existential']
  },
  {
    id: 'psychological-thriller',
    slug: 'psychological-thriller',
    name: 'Psychological Thriller',
    classification: 'genre',
    classificationLabel: 'Subgenre',
    category: 'theme',
    description: 'High-wire suspense driven by manipulation, fractured trust, cat-and-mouse mind games, and escalating dread.',
    animeDescription: 'Razor-tense anime cat-and-mouse thrillers where intellect, deception, and survival collide.',
    accentHex: '#9333ea',
    tmdbMovieGenreId: 53,
    tmdbKeywordIds: '12565|272553',
    inGeneralDirectory: true,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'zulucs/detectiveserial-killerpsychological-thriller-tv',
    mdblistGeneralTvSlug: 'zulucs/detectiveserial-killerpsychological-thriller-tv',
    mdblistAnimeSlug: 'uzuoli9/anime-psychological',
    collections: [
      {
        id: 'cat-and-mouse-thrillers',
        title: 'Cat-and-Mouse Mind Games',
        subtitle: 'Relentless psychological duels and investigative dread',
        tmdbMovieGenreIds: [53],
        tmdbTvGenreIds: [9648],
        tmdbKeywordIds: '12565|272553',
        sortBy: 'vote_average.desc',
        minVoteCount: 80
      }
    ],
    aliases: ['psychological thriller', 'mind thriller', 'psych thriller']
  },
  {
    id: 'historical',
    slug: 'historical',
    name: 'Historical',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Period dramas, dynastic intrigue, samurai eras, and meticulously realized portraits of bygone centuries.',
    accentHex: '#d97706',
    tmdbMovieGenreId: 36,
    tmdbTvGenreId: 18,
    tmdbKeywordIds: '15126|12995|1462',
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'mouthtalk/top-historical-dramas-and-docuseries',
    mdblistGeneralTvSlug: 'mouthtalk/top-historical-dramas-and-docuseries',
    collections: [
      {
        id: 'prestige-period-epics',
        title: 'Prestige Period Epics',
        subtitle: 'Critically celebrated journeys through history',
        tmdbMovieGenreIds: [36],
        tmdbTvGenreIds: [18],
        tmdbKeywordIds: '15126|12995',
        sortBy: 'vote_average.desc',
        minVoteCount: 150
      },
      {
        id: 'feudal-and-samurai-eras',
        title: 'Feudal & Samurai Chronicles',
        subtitle: 'Honor, warfare, and intrigue in historical Japan',
        tmdbKeywordIds: '1462',
        sortBy: 'vote_average.desc',
        minVoteCount: 50
      }
    ],
    aliases: ['history', 'historical', 'period drama', 'feudal japan', 'edo period', 'samurai', 'taisho', 'medieval', 'ancient']
  },
  {
    id: 'war',
    slug: 'war',
    name: 'War',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Frontline survival, tactical campaigns, brotherhood under fire, and unflinching chronicles of conflict.',
    accentHex: '#64748b',
    tmdbMovieGenreId: 10752,
    tmdbTvGenreId: 10768,
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'ngalbraith/top-war',
    mdblistGeneralTvSlug: 'mouthtalk/top-historical-dramas-and-docuseries',
    collections: [
      {
        id: 'essential-war-cinema',
        title: 'Essential War Cinema & Series',
        subtitle: 'Landmark depictions of strategy, sacrifice, and survival',
        tmdbMovieGenreIds: [10752],
        tmdbTvGenreIds: [10768],
        sortBy: 'vote_average.desc',
        minVoteCount: 300
      }
    ],
    aliases: ['war', 'war & politics', 'warfare', 'world war', 'battlefield', 'soldier']
  },
  {
    id: 'sports',
    slug: 'sports',
    name: 'Sports',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'theme',
    description: 'Underdog comebacks, championship rivalries, athletic obsession, and high-stakes competitive drama.',
    accentHex: '#10b981',
    tmdbKeywordIds: '6075',
    inGeneralDirectory: true,
    inAnimeDirectory: false,
    mdblistGeneralSlug: 'hdlists/150-best-sports-movies-of-all-time',
    mdblistAnimeSlug: 'jak64950/anime-tv-sports',
    collections: [
      {
        id: 'championship-classics',
        title: 'Championship Classics',
        subtitle: 'Highest-rated sports dramas and competitive triumphs',
        tmdbKeywordIds: '6075',
        sortBy: 'vote_average.desc',
        minVoteCount: 150
      },
      {
        id: 'sports-anime-rivalries',
        title: 'Anime Tournament & Sports Rivalries',
        subtitle: 'Relentless training arcs and court-side tension',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '6075',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'popularity.desc',
        minVoteCount: 20
      }
    ],
    aliases: ['sports', 'sport', 'basketball', 'soccer', 'football', 'volleyball', 'boxing', 'baseball', 'tennis', 'racing', 'tournament']
  },

  // =========================================================================
  // ANIME DEMOGRAPHICS (Strictly classified as Demographic — never confused with genres)
  // =========================================================================
  {
    id: 'shounen',
    slug: 'shounen',
    name: 'Shounen',
    classification: 'demographic',
    classificationLabel: 'Anime Demographic',
    category: 'demographic',
    description: 'Editorial demographic rooted in youth manga magazines — celebrated for iconic rivalries, escalating power arcs, camaraderie, and unforgettable battles.',
    accentHex: '#f97316',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '207826|388864',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'mist3rclay/shounen',
    mdblistGeneralSlug: 'mist3rclay/shounen',
    collections: [
      {
        id: 'essential-battle-shounen',
        title: 'Essential Battle Shounen',
        subtitle: 'Highest-rated action-forward shounen phenomena',
        tmdbTvGenreIds: [16, 10759],
        tmdbKeywordIds: '207826',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 100
      },
      {
        id: 'modern-shounen-era',
        title: 'Modern Shounen Era (2020+)',
        subtitle: 'Next-generation shounen hits defining the current decade',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '207826',
        animeOnly: true,
        mediaType: 'tv',
        minYear: 2020,
        sortBy: 'popularity.desc',
        minVoteCount: 50
      }
    ],
    aliases: ['shounen', 'shonen', 'shōnen', 'battle shounen', 'weekly shonen jump', 'shonen jump']
  },
  {
    id: 'seinen',
    slug: 'seinen',
    name: 'Seinen',
    classification: 'demographic',
    classificationLabel: 'Anime Demographic',
    category: 'demographic',
    description: 'Adult-oriented manga & anime demographic known for moral complexity, psychological nuance, mature themes, and uncompromising storytelling.',
    accentHex: '#e11d48',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '195668',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'axee4/anime-seinen',
    mdblistGeneralSlug: 'axee4/anime-seinen',
    collections: [
      {
        id: 'acclaimed-seinen-masterpieces',
        title: 'Acclaimed Seinen Masterpieces',
        subtitle: 'Mature anime landmarks with enduring critical acclaim',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '195668',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 80
      },
      {
        id: 'dark-and-dramatic-seinen',
        title: 'Gritty Seinen Dramas',
        subtitle: 'Character-driven drama and high-stakes adult conflicts',
        tmdbTvGenreIds: [16, 18],
        tmdbKeywordIds: '195668',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'popularity.desc',
        minVoteCount: 40
      }
    ],
    aliases: ['seinen', 'adult animation', 'mature anime']
  },
  {
    id: 'shoujo',
    slug: 'shoujo',
    name: 'Shoujo',
    classification: 'demographic',
    classificationLabel: 'Anime Demographic',
    category: 'demographic',
    description: 'Editorial demographic centered on emotional resonance, interpersonal growth, lyrical romance, and expressive visual artistry.',
    accentHex: '#ec4899',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '206437|292887',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-shoujo-shows',
    mdblistGeneralSlug: 'weedaibhidh/anime-genres-shoujo-shows',
    collections: [
      {
        id: 'beloved-shoujo-classics',
        title: 'Beloved Shoujo Classics',
        subtitle: 'Highest-rated romantic and fantastical shoujo series',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '206437|292887',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 30
      }
    ],
    aliases: ['shoujo', 'shojo', 'shōjo', 'magical girl', 'mahou shoujo']
  },
  {
    id: 'josei',
    slug: 'josei',
    name: 'Josei',
    classification: 'demographic',
    classificationLabel: 'Anime Demographic',
    category: 'demographic',
    description: 'Adult women-oriented demographic prized for grounded, candid storytelling about careers, identity, art, and realistic relationships.',
    accentHex: '#db2777',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '229074',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'jak64950/anime-tv-josei',
    mdblistGeneralSlug: 'jak64950/anime-tv-josei',
    collections: [
      {
        id: 'essential-josei-series',
        title: 'Essential Josei Series',
        subtitle: 'Grounded, emotionally nuanced anime dramas',
        tmdbTvGenreIds: [16, 18],
        tmdbKeywordIds: '229074',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 10
      }
    ],
    aliases: ['josei', 'adult romance']
  },

  // =========================================================================
  // ANIME-SPECIFIC CATEGORIES & SUBGENRES
  // =========================================================================
  {
    id: 'isekai',
    slug: 'isekai',
    name: 'Isekai',
    classification: 'anime-category',
    classificationLabel: 'Anime Category',
    category: 'anime',
    description: 'Portal-world and reincarnation anime where protagonists navigate parallel realms, arcane RPG systems, and second chances at destiny.',
    accentHex: '#8b5cf6',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '237451|291482',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-isekai-shows',
    mdblistGeneralSlug: 'weedaibhidh/anime-genres-isekai-shows',
    collections: [
      {
        id: 'top-rated-isekai',
        title: 'Top-Rated Isekai Worlds',
        subtitle: 'Standout parallel-world anime with rich world-building',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '237451',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 80
      },
      {
        id: 'modern-isekai-hits',
        title: 'Recent Isekai Standouts (2021+)',
        subtitle: 'Popular contemporary reincarnations and portal epics',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '237451',
        animeOnly: true,
        mediaType: 'tv',
        minYear: 2021,
        sortBy: 'popularity.desc',
        minVoteCount: 30
      }
    ],
    aliases: ['isekai', 'another world', 'alternate world', 'reincarnation', 'portal fantasy', 'parallel world', 'transported to another world', 'video game world']
  },
  {
    id: 'mecha',
    slug: 'mecha',
    name: 'Mecha',
    classification: 'anime-category',
    classificationLabel: 'Anime Category',
    category: 'anime',
    description: 'Piloted mobile suits, towering biomechanical war machines, geopolitical space conflicts, and kinetic mechanical choreography.',
    accentHex: '#0ea5e9',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '10046|207473',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'weedaibhidh/anime-genres-mecha-shows',
    mdblistGeneralSlug: 'weedaibhidh/anime-genres-mecha-shows',
    collections: [
      {
        id: 'essential-mecha-classics',
        title: 'Iconic Mecha Landmarks',
        subtitle: 'Highest-rated giant robot epics and political war sagas',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '10046',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 50
      }
    ],
    aliases: ['mecha', 'giant robot', 'mech', 'robot', 'piloted robot', 'mobile suit', 'gundam']
  },
  {
    id: 'slice-of-life',
    slug: 'slice-of-life',
    name: 'Slice of Life',
    classification: 'anime-category',
    classificationLabel: 'Anime Category',
    category: 'anime',
    description: 'Restorative iyashikei rhythms, quiet everyday beauty, sunlit afternoons, and intimate observations of ordinary moments.',
    accentHex: '#22c55e',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '9914',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'swan/slice-of-life-anime',
    mdblistGeneralSlug: 'swan/slice-of-life-anime',
    collections: [
      {
        id: 'healing-slice-of-life',
        title: 'Acclaimed Iyashikei & Everyday Gems',
        subtitle: 'Highest-rated restorative and atmospheric anime series',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '9914',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 40
      }
    ],
    aliases: ['slice of life', 'iyashikei', 'daily life', 'everyday life', 'cozy', 'coming of age', 'way of life']
  },
  {
    id: 'school',
    slug: 'school',
    name: 'School',
    classification: 'anime-category',
    classificationLabel: 'Anime Category',
    category: 'anime',
    description: 'Academy rivalries, after-school clubs, magical institutions, and unforgettable youth dramas set within campus walls.',
    accentHex: '#3b82f6',
    tmdbTvGenreId: 16,
    tmdbMovieGenreId: 16,
    tmdbKeywordIds: '6270|10873',
    animeFocused: true,
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistAnimeSlug: 'jak64950/anime-tv-school',
    mdblistGeneralSlug: 'jak64950/anime-tv-school',
    collections: [
      {
        id: 'top-academy-anime',
        title: 'Top Academy & High School Anime',
        subtitle: 'Fan-favorite campus dramas, comedies, and supernatural schools',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '6270',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 60
      }
    ],
    aliases: ['school', 'high school', 'academy', 'school life', 'student', 'magic school', 'boarding school']
  },

  // =========================================================================
  // CROSS-MEDIA THEMES & ANIME GENRE SPECIALTIES
  // =========================================================================
  {
    id: 'supernatural',
    slug: 'supernatural',
    name: 'Supernatural',
    classification: 'theme',
    classificationLabel: 'Theme & Genre',
    category: 'theme',
    description: 'Cursed spirits, occult exorcisms, yokai folklore, and hidden metaphysical realms bleeding into everyday reality.',
    animeDescription: 'Cursed techniques, shinigami, yokai folklore, exorcists, and otherworldly powers colliding with the mortal world.',
    accentHex: '#14b8a6',
    tmdbKeywordIds: '6152|15001|290492',
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'rizreflects/supernatural-horror-movies',
    mdblistAnimeSlug: 'uzuoli9/anime-supernatural-series',
    collections: [
      {
        id: 'acclaimed-supernatural-anime',
        title: 'Top Supernatural & Occult Series',
        subtitle: 'Highest-rated tales of curses, spirits, and the paranormal',
        tmdbTvGenreIds: [16],
        tmdbKeywordIds: '6152|15001',
        animeOnly: true,
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 80
      }
    ],
    aliases: ['supernatural', 'paranormal', 'curse', 'cursed', 'exorcism', 'exorcist', 'spirit', 'yokai', 'demon', 'occult', 'possession', 'shinigami', 'soul reaper', 'sorcerer']
  },
  {
    id: 'martial-arts',
    slug: 'martial-arts',
    name: 'Martial Arts',
    classification: 'theme',
    classificationLabel: 'Theme & Genre',
    category: 'theme',
    description: 'Mastery of fist, blade, and discipline — from classic kung fu cinema and samurai duels to anime tournament spectacles.',
    animeDescription: 'Hand-to-hand mastery, dojo rivalries, swordsmanship, and disciplined combat choreography.',
    accentHex: '#f43f5e',
    tmdbKeywordIds: '780|184656|3436|9390|14934|779|1462',
    inGeneralDirectory: true,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'siskourso/martial-arts-movies',
    mdblistAnimeSlug: 'jak64950/anime-tv-martial-arts',
    collections: [
      {
        id: 'martial-arts-masters',
        title: 'Legendary Martial Arts Showdowns',
        subtitle: 'Highest-rated combat cinema and martial anime',
        tmdbKeywordIds: '779|1462',
        sortBy: 'vote_average.desc',
        minVoteCount: 60
      }
    ],
    aliases: ['martial arts', 'kung fu', 'karate', 'swordplay', 'katana', 'ninja', 'shinobi', 'samurai', 'sword fight']
  },
  {
    id: 'dark-fantasy',
    slug: 'dark-fantasy',
    name: 'Dark Fantasy',
    classification: 'theme',
    classificationLabel: 'Subgenre',
    category: 'theme',
    description: 'Shadowed empires, cursed bloodlines, brutal survival, and gothic worlds where magic extracts a devastating price.',
    animeDescription: 'Grimdark curses, demonic pacts, tragic antiheroes, and haunting anime realms.',
    accentHex: '#9f1239',
    tmdbKeywordIds: '177895',
    inGeneralDirectory: false,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'rizreflects/dark-fantasy-movies',
    mdblistAnimeSlug: 'georgegmathew12/dark-anime-shows',
    collections: [
      {
        id: 'grimdark-fantasy-essentials',
        title: 'Essential Dark Fantasy',
        subtitle: 'Highest-rated dark, gothic, and cursed fantasy worlds',
        tmdbKeywordIds: '177895',
        sortBy: 'vote_average.desc',
        minVoteCount: 50
      }
    ],
    aliases: ['dark fantasy', 'grimdark', 'eldritch', 'apocalyptic fantasy']
  },

  // --- Supporting Taxonomy Classifications (used for tagging & discovery) ---
  {
    id: 'animation',
    slug: 'animation',
    name: 'Animation',
    classification: 'genre',
    classificationLabel: 'Medium & Genre',
    category: 'mainstream',
    description: 'Hand-drawn classics, cutting-edge CG worlds, and boundary-pushing animated storytelling from studios worldwide.',
    accentHex: '#38bdf8',
    tmdbMovieGenreId: 16,
    tmdbTvGenreId: 16,
    inGeneralDirectory: true,
    mdblistGeneralSlug: 'galacticboy/best-anime',
    collections: [
      {
        id: 'acclaimed-animated-features',
        title: 'Acclaimed Animated Masterworks',
        subtitle: 'Highest-rated animated feature films and series',
        tmdbMovieGenreIds: [16],
        tmdbTvGenreIds: [16],
        sortBy: 'vote_average.desc',
        minVoteCount: 400
      },
      {
        id: 'modern-animation-standouts',
        title: 'Modern Animation Standouts (2020+)',
        subtitle: 'Celebrated contemporary animated releases',
        tmdbMovieGenreIds: [16],
        tmdbTvGenreIds: [16],
        minYear: 2020,
        sortBy: 'popularity.desc',
        minVoteCount: 100
      }
    ],
    aliases: ['animation', 'animated']
  },
  {
    id: 'anime',
    slug: 'anime',
    name: 'Anime',
    classification: 'anime-category',
    classificationLabel: 'Anime Hub',
    category: 'anime',
    description: 'Japanese animation spanning battle shounen, introspective seinen, luminous studio films, and currently airing seasonal simulcasts.',
    accentHex: '#f43f5e',
    tmdbMovieGenreId: 16,
    tmdbTvGenreId: 16,
    animeFocused: true,
    mdblistAnimeSlug: 'beerad1228/top-anime-shows',
    mdblistAnimeTrendingSlug: 'snoak/trending-anime-shows',
    mdblistGeneralSlug: 'beerad1228/top-anime-shows',
    collections: [
      {
        id: 'all-time-anime-benchmarks',
        title: 'All-Time Anime Benchmarks',
        subtitle: 'Highest-rated Japanese anime series and feature films',
        tmdbTvGenreIds: [16],
        tmdbMovieGenreIds: [16],
        animeOnly: true,
        sortBy: 'vote_average.desc',
        minVoteCount: 250
      },
      {
        id: 'modern-anime-phenomena',
        title: 'Modern Anime Phenomena (2020+)',
        subtitle: 'Defining anime series of the current decade',
        tmdbTvGenreIds: [16],
        animeOnly: true,
        mediaType: 'tv',
        minYear: 2020,
        sortBy: 'popularity.desc',
        minVoteCount: 100
      }
    ],
    aliases: ['anime', 'japanese animation', 'based on manga', 'based on light novel']
  },
  {
    id: 'documentary',
    slug: 'documentary',
    name: 'Documentary',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Real-world investigations, cultural portraits, nature filmmaking, and deeply reported non-fiction.',
    accentHex: '#0d9488',
    tmdbMovieGenreId: 99,
    tmdbTvGenreId: 99,
    inGeneralDirectory: true,
    mdblistGeneralSlug: 'mouthtalk/top-historical-dramas-and-docuseries',
    collections: [
      {
        id: 'acclaimed-docuseries-and-films',
        title: 'Critically Acclaimed Documentaries',
        subtitle: 'Highest-rated non-fiction cinema and investigative series',
        tmdbMovieGenreIds: [99],
        tmdbTvGenreIds: [99],
        sortBy: 'vote_average.desc',
        minVoteCount: 150
      },
      {
        id: 'true-crime-and-investigations',
        title: 'True Crime & Deep Investigations',
        subtitle: 'Gripping real-world mysteries and forensic chronicles',
        tmdbMovieGenreIds: [99, 80],
        tmdbTvGenreIds: [99, 80],
        sortBy: 'popularity.desc',
        minVoteCount: 50
      }
    ],
    aliases: ['documentary', 'docuseries']
  },
  {
    id: 'family',
    slug: 'family',
    name: 'Family',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'All-ages wonder, heartfelt animated features, and imaginative adventures crafted for every generation.',
    accentHex: '#fbbf24',
    tmdbMovieGenreId: 10751,
    tmdbTvGenreId: 10751,
    inGeneralDirectory: true,
    mdblistGeneralSlug: 'galacticboy/best-anime',
    collections: [
      {
        id: 'beloved-family-classics',
        title: 'Beloved Family Classics',
        subtitle: 'Timeless all-ages favorites with highest audience ratings',
        tmdbMovieGenreIds: [10751],
        tmdbTvGenreIds: [10751],
        sortBy: 'vote_average.desc',
        minVoteCount: 300
      },
      {
        id: 'family-adventure-escapades',
        title: 'Family Adventure Escapades',
        subtitle: 'Grand quests and imaginative worlds for the whole household',
        tmdbMovieGenreIds: [10751, 12],
        tmdbTvGenreIds: [10751, 10759],
        sortBy: 'popularity.desc',
        minVoteCount: 120
      }
    ],
    aliases: ['family', 'kids', 'children']
  },
  {
    id: 'music',
    slug: 'music',
    name: 'Music & Musical',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Electric concert energy, stage-to-screen musicals, jazz virtuosos, and stories propelled by unforgettable scores.',
    accentHex: '#a855f7',
    tmdbMovieGenreId: 10402,
    tmdbTvGenreId: 10402,
    tmdbKeywordIds: '6027|4344',
    inGeneralDirectory: true,
    mdblistAnimeSlug: 'jak64950/anime-tv-music',
    collections: [
      {
        id: 'popular-musicals',
        title: 'Popular & Acclaimed Musicals',
        subtitle: 'Iconic song-and-dance cinema and stage adaptations',
        tmdbMovieGenreIds: [10402],
        tmdbKeywordIds: '4344',
        sortBy: 'vote_average.desc',
        minVoteCount: 200
      }
    ],
    aliases: ['music', 'music / musical', 'music & musical', 'musical', 'band', 'idol', 'concert', 'musician', 'jazz', 'rock music']
  },
  {
    id: 'western',
    slug: 'western',
    name: 'Western',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Sun-bleached frontier justice, outlaws, high-noon standoffs, and revisionist legends of the West.',
    accentHex: '#b45309',
    tmdbMovieGenreId: 37,
    tmdbTvGenreId: 37,
    inGeneralDirectory: true,
    mdblistGeneralSlug: 'keithbarber/letterboxd-top-adventure',
    collections: [
      {
        id: 'essential-frontier-classics',
        title: 'Essential Frontier Classics',
        subtitle: 'Landmark western cinema and frontier television sagas',
        tmdbMovieGenreIds: [37],
        tmdbTvGenreIds: [37],
        sortBy: 'vote_average.desc',
        minVoteCount: 200
      },
      {
        id: 'modern-neo-westerns',
        title: 'Modern & Revisionist Westerns (2010+)',
        subtitle: 'Contemporary frontier grit and neo-western dramas',
        tmdbMovieGenreIds: [37],
        tmdbTvGenreIds: [37],
        minYear: 2010,
        sortBy: 'popularity.desc',
        minVoteCount: 60
      }
    ],
    aliases: ['western', 'outlaw', 'frontier']
  },
  {
    id: 'cyberpunk',
    slug: 'cyberpunk',
    name: 'Cyberpunk',
    classification: 'theme',
    classificationLabel: 'Theme & Subgenre',
    category: 'theme',
    description: 'High-tech, low-life neon megacities, neural implants, rogue AI, and corporate dystopias.',
    accentHex: '#06b6d4',
    tmdbKeywordIds: '12190|4565',
    mdblistGeneralSlug: 'jwalton4th/the-best-sci-fi-ever',
    mdblistAnimeSlug: 'axee4/anime-seinen',
    aliases: ['cyberpunk', 'cyborg', 'dystopia', 'dystopian', 'megacorporation', 'hacker', 'virtual reality', 'neon noir']
  },
  {
    id: 'time-travel',
    slug: 'time-travel',
    name: 'Time Travel',
    classification: 'theme',
    classificationLabel: 'Theme',
    category: 'theme',
    description: 'Temporal loops, butterfly effects, fractured timelines, and desperate races against history.',
    accentHex: '#6366f1',
    tmdbKeywordIds: '4379',
    mdblistGeneralSlug: 'jwalton4th/the-best-sci-fi-ever',
    mdblistAnimeSlug: 'uzuoli9/anime-psychological',
    aliases: ['time travel', 'time loop', 'timeline', 'alternate timeline']
  },
  {
    id: 'post-apocalyptic',
    slug: 'post-apocalyptic',
    name: 'Post-Apocalyptic',
    classification: 'theme',
    classificationLabel: 'Theme',
    category: 'theme',
    description: 'Ruined civilizations, scavenged frontiers, and resilient survivors rebuilding after collapse.',
    accentHex: '#78716c',
    tmdbKeywordIds: '359337|4458',
    mdblistGeneralSlug: 'jwalton4th/the-best-sci-fi-ever',
    mdblistAnimeSlug: 'georgegmathew12/dark-anime-shows',
    aliases: ['post-apocalyptic', 'apocalypse', 'survival', 'wasteland', 'end of the world']
  },
  {
    id: 'military',
    slug: 'military',
    name: 'Military',
    classification: 'theme',
    classificationLabel: 'Theme',
    category: 'theme',
    description: 'Strategic command, covert operations, and regimented warfare across historical and futuristic theaters.',
    accentHex: '#475569',
    tmdbKeywordIds: '158718|1956',
    mdblistGeneralSlug: 'ngalbraith/top-war',
    mdblistAnimeSlug: 'jak64950/anime-tv-military',
    aliases: ['military', 'army', 'special forces', 'tactical', 'mercenary']
  },
  {
    id: 'mythology',
    slug: 'mythology',
    name: 'Mythology',
    classification: 'theme',
    classificationLabel: 'Theme',
    category: 'theme',
    description: 'Ancient pantheons, mythic beasts, folklore legends, and modern reinterpretations of sacred epics.',
    accentHex: '#ca8a04',
    tmdbKeywordIds: '2035',
    mdblistGeneralSlug: 'hdlists/best-fantasy-movies-of-all-time',
    mdblistAnimeSlug: 'uzuoli9/anime-supernatural-series',
    aliases: ['mythology', 'folklore', 'gods', 'legend', 'norse mythology', 'greek mythology', 'japanese mythology']
  },
  {
    id: 'suspense',
    slug: 'suspense',
    name: 'Suspense',
    classification: 'theme',
    classificationLabel: 'Theme',
    category: 'theme',
    description: 'Slow-tightening tension, survival games, and breathless uncertainty from start to finish.',
    accentHex: '#b91c1c',
    tmdbKeywordIds: '10085|10714',
    mdblistGeneralSlug: 'keithbarber/letterboxd-top-thriller',
    aliases: ['suspense', 'survival game', 'death game', 'mystery thriller']
  },
  {
    id: 'k-drama',
    slug: 'k-drama',
    name: 'K-Drama',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Korean television series and cinema renowned for gripping thriller twists, heartfelt romance, and prestige production.',
    accentHex: '#ec4899',
    tmdbMovieGenreId: 18,
    tmdbTvGenreId: 18,
    inGeneralDirectory: true,
    mdblistGeneralSlug: 'snoak/popular-romance-movies',
    mdblistGeneralTvSlug: 'snoak/drama-shows',
    collections: [
      {
        id: 'acclaimed-korean-series',
        title: 'Highest-Rated Korean Series',
        subtitle: 'Standout K-Dramas across thriller, romance, and prestige drama',
        tmdbTvGenreIds: [18],
        mediaType: 'tv',
        sortBy: 'vote_average.desc',
        minVoteCount: 100
      }
    ],
    aliases: ['k-drama', 'kdrama', 'korean drama', 'k drama']
  },
  {
    id: 'romantic-comedy',
    slug: 'romantic-comedy',
    name: 'Romantic Comedy',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Sparkling banter, awkward meet-cutes, heartfelt warmth, and crowd-pleasing romantic escapades.',
    accentHex: '#fb7185',
    tmdbMovieGenreId: 10749,
    tmdbTvGenreId: 35,
    tmdbKeywordIds: '9799',
    inGeneralDirectory: true,
    mdblistGeneralSlug: 'hdlists/romantic-comedies-rotten-tomatoes-top-rated',
    collections: [
      {
        id: 'beloved-romcom-classics',
        title: 'Classic & Modern Rom-Coms',
        subtitle: 'Highest-rated romantic comedies on film and television',
        tmdbMovieGenreIds: [10749, 35],
        tmdbKeywordIds: '9799',
        sortBy: 'vote_average.desc',
        minVoteCount: 300
      }
    ],
    aliases: ['romantic comedy', 'romcom', 'rom-com']
  },
  {
    id: 'stand-up-comedy',
    slug: 'stand-up-comedy',
    name: 'Stand-Up Comedy',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Live comedy specials, razor-sharp observational sets, arena tours, and iconic solo performances.',
    accentHex: '#facc15',
    tmdbMovieGenreId: 35,
    tmdbTvGenreId: 35,
    tmdbKeywordIds: '9716',
    inGeneralDirectory: true,
    mdblistGeneralSlug: 'ngalbraith/top-comedy',
    collections: [
      {
        id: 'top-standup-specials',
        title: 'Top Rated Stand-Up Specials',
        subtitle: 'Critically acclaimed solo specials and comedy hours',
        tmdbKeywordIds: '9716',
        sortBy: 'vote_average.desc',
        minVoteCount: 150
      }
    ],
    aliases: ['stand-up comedy', 'standup comedy', 'stand-up', 'standup', 'comedy special']
  },
  {
    id: 'superhero',
    slug: 'superhero',
    name: 'Superhero',
    classification: 'genre',
    classificationLabel: 'Genre',
    category: 'mainstream',
    description: 'Comic-book blockbusters, masked vigilantes, multiverse crossovers, and serialized hero sagas.',
    accentHex: '#ef4444',
    tmdbKeywordIds: '9715',
    inGeneralDirectory: true,
    inAnimeDirectory: true,
    mdblistGeneralSlug: 'treb118/best-action-movies',
    collections: [
      {
        id: 'essential-superhero-cinema',
        title: 'All-Time Superhero Landmarks',
        subtitle: 'Highest-rated comic-book features and hero series',
        tmdbKeywordIds: '9715',
        sortBy: 'vote_average.desc',
        minVoteCount: 600
      }
    ],
    aliases: ['superhero', 'superheroes', 'comic book', 'vigilante', 'cape']
  }
];

export const GENERAL_DIRECTORY_GENRE_SLUGS: string[] = [
  'action',
  'adventure',
  'animation',
  'anime',
  'comedy',
  'crime',
  'documentary',
  'drama',
  'family',
  'fantasy',
  'historical',
  'horror',
  'k-drama',
  'martial-arts',
  'music',
  'mystery',
  'romance',
  'romantic-comedy',
  'science-fiction',
  'sports',
  'stand-up-comedy',
  'superhero',
  'thriller',
  'war',
  'western',
  'psychological',
  'psychological-thriller'
];

export const ANIME_DEMOGRAPHIC_SLUGS: string[] = [
  'shounen',
  'seinen',
  'shoujo',
  'josei'
];

export const ANIME_CATEGORY_SLUGS: string[] = [
  'isekai',
  'mecha',
  'slice-of-life',
  'school'
];

export const ANIME_GENRE_AND_THEME_SLUGS: string[] = [
  'action',
  'adventure',
  'supernatural',
  'martial-arts',
  'dark-fantasy',
  'psychological-thriller',
  'psychological'
];

export const EXPANDED_ANIME_GENRE_LIST: string[] = [
  'Action',
  'Adventure',
  'Shounen',
  'Seinen',
  'Shoujo',
  'Josei',
  'Isekai',
  'Mecha',
  'Slice of Life',
  'Supernatural',
  'Martial Arts',
  'Dark Fantasy',
  'Psychological Thriller',
  'Psychological',
  'School',
  'Fantasy',
  'Sci-Fi',
  'Thriller',
  'Mystery',
  'Romance',
  'Horror',
  'Historical',
  'Sports',
  'Drama',
  'Comedy',
  'Cyberpunk',
  'Time Travel',
  'Post-Apocalyptic',
  'Mythology'
];

export const EXPANDED_MAINSTREAM_GENRE_LIST: string[] = [
  'Action',
  'Adventure',
  'Animation',
  'Anime',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'Historical',
  'Horror',
  'K-Drama',
  'Martial Arts',
  'Music & Musical',
  'Mystery',
  'Psychological',
  'Psychological Thriller',
  'Romance',
  'Romantic Comedy',
  'Science Fiction',
  'Sports',
  'Stand-Up Comedy',
  'Superhero',
  'Supernatural',
  'Thriller',
  'War',
  'Western',
  'Dark Fantasy'
];

// Fast lookup maps
const GENRE_BY_KEY = new Map<string, GenreDefinition>();
const ALIAS_TO_GENRE_NAMES = new Map<string, string[]>();

for (const def of GENRE_TAXONOMY) {
  GENRE_BY_KEY.set(def.slug.toLowerCase(), def);
  GENRE_BY_KEY.set(def.id.toLowerCase(), def);
  GENRE_BY_KEY.set(def.name.toLowerCase(), def);
  for (const alias of def.aliases) {
    const key = alias.toLowerCase().trim();
    const existing = ALIAS_TO_GENRE_NAMES.get(key) || [];
    if (!existing.includes(def.name)) {
      existing.push(def.name);
      ALIAS_TO_GENRE_NAMES.set(key, existing);
    }
  }
}

export function slugifyGenre(nameOrSlug: string): string {
  const def = getGenreDefinition(nameOrSlug);
  if (def) return def.slug;
  return String(nameOrSlug || '')
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getGenreDefinition(nameOrSlug: string): GenreDefinition | undefined {
  const key = String(nameOrSlug || '').toLowerCase().trim();
  if (!key) return undefined;
  const direct = GENRE_BY_KEY.get(key);
  if (direct) return direct;

  // Try normalized slug form (e.g. "slice_of_life" or "slice of life" -> "slice-of-life")
  const slugged = key.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const bySlug = GENRE_BY_KEY.get(slugged);
  if (bySlug) return bySlug;

  // Common short aliases
  if (slugged === 'sci-fi' || slugged === 'scifi') return GENRE_BY_KEY.get('science-fiction');
  if (slugged === 'history') return GENRE_BY_KEY.get('historical');

  const aliasMatch = ALIAS_TO_GENRE_NAMES.get(key);
  if (aliasMatch && aliasMatch.length > 0) {
    return GENRE_BY_KEY.get(aliasMatch[0].toLowerCase());
  }
  return undefined;
}

export const CANONICAL_CINEMETA_GENRES = [
  { slug: 'action', name: 'Action', accentHex: '#e11d48', description: 'High-velocity set pieces, martial choreography, and relentless stakes.' },
  { slug: 'adventure', name: 'Adventure', accentHex: '#f59e0b', description: 'Expeditions into uncharted territory, mythic quests, and grand odysseys.' },
  { slug: 'animation', name: 'Animation', accentHex: '#38bdf8', description: 'Hand-drawn wonders, boundary-pushing CG worlds, and animated masterpieces.' },
  { slug: 'comedy', name: 'Comedy', accentHex: '#eab308', description: 'Razor-sharp satire, ensemble brilliance, deadpan wit, and laugh-out-loud humor.' },
  { slug: 'crime', name: 'Crime', accentHex: '#f97316', description: 'Underworld syndicates, intricate heists, forensic investigations, and moral noir.' },
  { slug: 'documentary', name: 'Documentary', accentHex: '#0d9488', description: 'Real-world investigations, nature cinematography, and extraordinary human stories.' },
  { slug: 'drama', name: 'Drama', accentHex: '#ec4899', description: 'Profound character journeys, intense emotional arcs, and timeless human conflict.' },
  { slug: 'family', name: 'Family', accentHex: '#fbbf24', description: 'All-ages adventures, heartwarming tales, and enchanting wonders for everyone.' },
  { slug: 'fantasy', name: 'Fantasy', accentHex: '#a855f7', description: 'Arcane magic, mythic beasts, fantastical realms, and otherworldly lore.' },
  { slug: 'history', name: 'History', accentHex: '#d97706', description: 'Authentic period dramas, dynastic wars, and meticulously realized historical sagas.' },
  { slug: 'horror', name: 'Horror', accentHex: '#b91c1c', description: 'Psychological terror, supernatural hauntings, visceral dread, and dark visions.' },
  { slug: 'mystery', name: 'Mystery', accentHex: '#8b5cf6', description: 'Perplexing puzzles, brilliant detectives, sudden twists, and buried secrets.' },
  { slug: 'romance', name: 'Romance', accentHex: '#f43f5e', description: 'Irresistible chemistry, slow-burn passion, bittersweet love, and modern courtship.' },
  { slug: 'sci-fi', name: 'Sci-Fi', accentHex: '#06b6d4', description: 'Space exploration, speculative technologies, cybernetics, and mind-bending futures.' },
  { slug: 'thriller', name: 'Thriller', accentHex: '#ef4444', description: 'Edge-of-your-seat tension, cat-and-mouse suspense, and ticking-clock stakes.' },
  { slug: 'war', name: 'War', accentHex: '#64748b', description: 'Frontline courage, tactical warfare, brotherhood under fire, and historical conflicts.' },
  { slug: 'western', name: 'Western', accentHex: '#b45309', description: 'Wild frontier justice, legendary gunslingers, outlaws, and revisionist epics.' },
  { slug: 'anime', name: 'Anime', accentHex: '#f43f5e', description: 'Iconic Japanese animation, battle shonen, seasonal simulcasts, and anime cinema.' }
];

/**
 * Returns structured directory listings separated strictly by classification kind so
 * demographics (Shounen, Seinen, Shoujo, Josei) and anime categories (Isekai, Mecha, etc.)
 * are never conflated with conventional genres.
 */
export function getGenreDirectory() {
  const pick = (slugs: string[], scope: GenreScope) =>
    slugs
      .map(s => getGenreDefinition(s))
      .filter((d): d is GenreDefinition => Boolean(d))
      .map(d => ({
        id: d.id,
        slug: d.slug,
        name: d.name,
        classification: d.classification,
        classificationLabel: d.classificationLabel,
        description: scope === 'anime' && d.animeDescription ? d.animeDescription : d.description,
        accentHex: d.accentHex,
        scope,
        animeFocused: Boolean(d.animeFocused),
        hasMdbListRanking: Boolean(scope === 'anime' ? (d.mdblistAnimeSlug || d.mdblistGeneralSlug) : (d.mdblistGeneralSlug || d.mdblistAnimeSlug))
      }));

  return {
    generalGenres: pick(GENERAL_DIRECTORY_GENRE_SLUGS, 'general'),
    animeDemographics: pick(ANIME_DEMOGRAPHIC_SLUGS, 'anime'),
    animeCategories: pick(ANIME_CATEGORY_SLUGS, 'anime'),
    animeGenres: pick(ANIME_GENRE_AND_THEME_SLUGS, 'anime')
  };
}

/**
 * Normalizes a single raw genre/keyword/tag string into canonical taxonomy names
 * using exact and word-boundary matching (never naive substring guessing).
 */
export function normalizeGenreString(raw: string): string[] {
  const clean = String(raw || '').trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();

  // Split composite TMDB TV genres into distinct canonical genres
  if (lower === 'action & adventure') return ['Action', 'Adventure'];
  if (lower === 'sci-fi & fantasy') return ['Science Fiction', 'Fantasy'];
  if (lower === 'war & politics') return ['War', 'Drama'];
  if (lower === 'sci-fi') return ['Science Fiction'];

  const exact = GENRE_BY_KEY.get(lower);
  if (exact) return [exact.name];

  const byAlias = ALIAS_TO_GENRE_NAMES.get(lower);
  if (byAlias && byAlias.length > 0) return byAlias;

  // Word-boundary match for multi-word TMDB keywords / TVDB tags (prevents false positives like "bromance" -> "Romance")
  const matched: string[] = [];
  for (const [alias, targets] of ALIAS_TO_GENRE_NAMES.entries()) {
    if (alias.length >= 5) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      if (regex.test(lower)) {
        for (const t of targets) {
          if (!matched.includes(t)) matched.push(t);
        }
      }
    }
  }
  return matched;
}

/**
 * Extracts a deduplicated multi-classification array strictly from reliable metadata providers:
 * 1. TMDB native genres + TMDB keywords (Primary)
 * 2. TVDB genres/tags (Secondary)
 * 3. Xperience / MDBList genres & themes (Final fallback)
 *
 * Does NOT invent demographics or genres via AI guesses or synopsis heuristics.
 */
export function extractExpandedGenres(params: {
  tmdbGenres?: Array<{ id?: number; name: string } | string>;
  tmdbKeywords?: Array<{ id?: number; name: string } | string>;
  tvdbGenres?: string[];
  xperienceGenres?: string[];
  mdblistThemes?: string[];
  isAnime?: boolean;
  overview?: string;
}): string[] {
  const result: string[] = [];
  const add = (g: string) => {
    if (g && !result.includes(g)) result.push(g);
  };

  // 1A. TMDB native genres (Primary)
  for (const item of params.tmdbGenres || []) {
    const rawName = typeof item === 'string' ? item : item?.name;
    if (!rawName) continue;
    const normalized = normalizeGenreString(rawName);
    if (normalized.length > 0) {
      normalized.forEach(add);
    } else {
      add(rawName);
    }
  }

  // Japanese Animation explicitly carries the Anime classification
  if (params.isAnime) {
    add('Anime');
  }

  // 1B. TMDB curated keywords (Primary classification enrichment)
  for (const kw of params.tmdbKeywords || []) {
    const rawName = typeof kw === 'string' ? kw : kw?.name;
    if (!rawName) continue;
    const normalized = normalizeGenreString(rawName);
    normalized.forEach(add);
  }

  // 2. TVDB genres/tags (Secondary enrichment)
  for (const g of params.tvdbGenres || []) {
    const normalized = normalizeGenreString(g);
    normalized.forEach(add);
  }

  // 3. Xperience / MDBList genres & themes (Final fallback enrichment)
  for (const g of params.xperienceGenres || []) {
    const normalized = normalizeGenreString(g);
    normalized.forEach(add);
  }
  for (const th of params.mdblistThemes || []) {
    const normalized = normalizeGenreString(th);
    normalized.forEach(add);
  }

  return result;
}

/**
 * Builds native TMDB /discover query parameters for any genre, demographic, or anime category.
 */
export function buildTmdbDiscoverParamsForGenre(
  genreNameOrSlug: string,
  mediaType: 'movie' | 'tv',
  options?: { animeOnly?: boolean; page?: number; sortBy?: string; minVoteCount?: number; minYear?: number; maxYear?: number }
): Record<string, string | number> {
  const def = getGenreDefinition(genreNameOrSlug);
  const page = options?.page || 1;
  const sortBy = options?.sortBy || 'popularity.desc';
  const isAnimeMode = Boolean(options?.animeOnly || def?.animeFocused);

  const params: Record<string, string | number> = {
    sort_by: sortBy,
    page
  };

  const genreIds: number[] = [];
  if (isAnimeMode) {
    genreIds.push(16);
    params.with_original_language = 'ja';
  }

  if (def) {
    const tmdbGenreId = mediaType === 'movie' ? def.tmdbMovieGenreId : def.tmdbTvGenreId;
    if (tmdbGenreId && !genreIds.includes(tmdbGenreId)) {
      genreIds.push(tmdbGenreId);
    }
    if (def.tmdbKeywordIds) {
      params.with_keywords = def.tmdbKeywordIds;
    }
  }

  if (genreIds.length > 0) {
    params.with_genres = genreIds.join(',');
  }

  if (options?.minVoteCount && options.minVoteCount > 0) {
    params['vote_count.gte'] = options.minVoteCount;
  } else if (sortBy === 'vote_average.desc') {
    params['vote_count.gte'] = isAnimeMode ? 35 : 150;
  }

  if (options?.minYear) {
    if (mediaType === 'movie') {
      params['primary_release_date.gte'] = `${options.minYear}-01-01`;
    } else {
      params['first_air_date.gte'] = `${options.minYear}-01-01`;
    }
  }
  if (options?.maxYear) {
    if (mediaType === 'movie') {
      params['primary_release_date.lte'] = `${options.maxYear}-12-31`;
    } else {
      params['first_air_date.lte'] = `${options.maxYear}-12-31`;
    }
  }

  return params;
}
