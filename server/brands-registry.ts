import { NormalizedMediaStub } from './types.js';

export type BrandCategory = 'studio' | 'network' | 'ott' | 'anime-studio' | 'kdrama-studio';

export interface BrandGenreConfig {
  id: number | string;
  name: string;
  mediaType?: 'movie' | 'tv';
}

export interface BrandDefinition {
  id: string;
  name: string;
  shortName?: string;
  category: BrandCategory;
  tagline: string;
  description: string;
  accentColor: string;
  badgeColor: string;
  gradient: string;
  backdropUrl: string;
  tmdbCompanyId?: number | string;
  tmdbNetworkId?: number | string;
  tmdbWatchProviderId?: number | string;
  addonProviderCode?: string;
  watchRegion?: string;
  defaultMediaType: 'movie' | 'tv' | 'both';
  isAnimeOnly?: boolean;
  genreConfigs?: BrandGenreConfig[];
  fallbackItems: NormalizedMediaStub[];
}

export const BRANDS_REGISTRY: Record<string, BrandDefinition> = {
  // ==========================================
  // 1. STUDIOS
  // ==========================================
  'warner-bros': {
    id: 'warner-bros',
    name: 'Warner Bros. Pictures',
    shortName: 'Warner Bros.',
    category: 'studio',
    tagline: 'A Century of Legendary Storytelling & Iconic Franchises',
    description: 'Home to the DC Universe, Wizarding World, The Matrix, Dune, The Lord of the Rings, and groundbreaking cinematic masterpieces.',
    accentColor: '#00508f',
    badgeColor: 'bg-blue-600/20 text-blue-400 border-blue-500/30',
    gradient: 'from-blue-900/60 via-indigo-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/8rpDcsfLJypbO6vREc0547VKqEv.jpg',
    tmdbCompanyId: 174,
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 878, name: 'Science Fiction', mediaType: 'movie' },
      { id: 28, name: 'Action & Adventure', mediaType: 'movie' },
      { id: 14, name: 'Fantasy', mediaType: 'movie' },
      { id: 35, name: 'Comedy', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-693134',
        tmdbId: 693134,
        title: 'Dune: Part Two',
        mediaType: 'movie',
        year: 2024,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/8b8R8l88Qje9dn9OE8PY05Nxl1X.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg',
        overview: 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.',
        genres: ['Science Fiction', 'Adventure']
      },
      {
        id: 'tmdb-movie-155',
        tmdbId: 155,
        title: 'The Dark Knight',
        mediaType: 'movie',
        year: 2008,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/dqK9Hag1054tghRQSqLSfrkvQnA.jpg',
        overview: 'Batman raises the stakes in his war on crime with the help of Lt. Jim Gordon and District Attorney Harvey Dent.',
        genres: ['Action', 'Crime', 'Drama']
      },
      {
        id: 'tmdb-movie-27205',
        tmdbId: 27205,
        title: 'Inception',
        mediaType: 'movie',
        year: 2010,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg',
        overview: 'Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets.',
        genres: ['Action', 'Science Fiction', 'Adventure']
      },
      {
        id: 'tmdb-movie-157336',
        tmdbId: 157336,
        title: 'Interstellar',
        mediaType: 'movie',
        year: 2014,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
        overview: 'The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel.',
        genres: ['Adventure', 'Drama', 'Science Fiction']
      }
    ]
  },

  'universal': {
    id: 'universal',
    name: 'Universal Pictures',
    shortName: 'Universal',
    category: 'studio',
    tagline: 'Pioneers of Cinematic Imagination & Blockbuster Epics',
    description: 'Renowned for Oppenheimer, Jurassic Park, Fast & Furious, Illumination, and over a century of timeless film innovation.',
    accentColor: '#1d4ed8',
    badgeColor: 'bg-blue-600/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-900/60 via-slate-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
    tmdbCompanyId: 33,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 28, name: 'Action & Thrillers', mediaType: 'movie' },
      { id: 878, name: 'Sci-Fi & Adventure', mediaType: 'movie' },
      { id: 18, name: 'Prestige Drama', mediaType: 'movie' },
      { id: 16, name: 'Animated Hits', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-872585',
        tmdbId: 872585,
        title: 'Oppenheimer',
        mediaType: 'movie',
        year: 2023,
        voteAverage: 8.1,
        posterUrl: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
        overview: 'The story of J. Robert Oppenheimer’s role in the development of the atomic bomb during World War II.',
        genres: ['Drama', 'History']
      },
      {
        id: 'tmdb-movie-329',
        tmdbId: 329,
        title: 'Jurassic Park',
        mediaType: 'movie',
        year: 1993,
        voteAverage: 8.0,
        posterUrl: 'https://image.tmdb.org/t/p/w500/oU7Oq2kFAAlGqbU4VoAE36g4ho1.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/y6mmLdK14i4aPsmHkCq3n4M01q9.jpg',
        overview: 'A wealthy entrepreneur secretly creates a theme park featuring living dinosaurs drawn from prehistoric DNA.',
        genres: ['Adventure', 'Science Fiction']
      }
    ]
  },

  'paramount': {
    id: 'paramount',
    name: 'Paramount Pictures',
    shortName: 'Paramount',
    category: 'studio',
    tagline: 'Stars Above the Mountain — Classic & Modern Spectacles',
    description: 'Creators of The Godfather, Mission: Impossible, Top Gun, Titanic, Transformers, and Star Trek feature films.',
    accentColor: '#0284c7',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    gradient: 'from-sky-950/60 via-blue-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg',
    tmdbCompanyId: 4,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 28, name: 'Action Spectacles', mediaType: 'movie' },
      { id: 53, name: 'Suspense & Thrillers', mediaType: 'movie' },
      { id: 878, name: 'Sci-Fi Expeditions', mediaType: 'movie' },
      { id: 18, name: 'Classic Drama', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-361743',
        tmdbId: 361743,
        title: 'Top Gun: Maverick',
        mediaType: 'movie',
        year: 2022,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/62HCnUTziyWcpDaBO2i1DX17ljH.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg',
        overview: 'After thirty years, Maverick is still pushing the envelope as a top naval aviator.',
        genres: ['Action', 'Drama']
      },
      {
        id: 'tmdb-movie-238',
        tmdbId: 238,
        title: 'The Godfather',
        mediaType: 'movie',
        year: 1972,
        voteAverage: 8.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/3bhkrj58Vtu7enYsRolD1fZdja1.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/tmU7GeKVybMWF92GImsGZxwAhAp.jpg',
        overview: 'Spanning the years 1945 to 1955, a chronicle of the fictional Italian-American Corleone crime family.',
        genres: ['Drama', 'Crime']
      }
    ]
  },

  'sony-pictures': {
    id: 'sony-pictures',
    name: 'Sony Pictures / Columbia',
    shortName: 'Sony Pictures',
    category: 'studio',
    tagline: 'Spider-Man, Columbia Classics, and Cutting-Edge Entertainment',
    description: 'Home of the Spider-Verse, Ghostbusters, Jumanji, Men in Black, and PlayStation Productions cinema.',
    accentColor: '#2563eb',
    badgeColor: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30',
    gradient: 'from-blue-900/60 via-indigo-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
    tmdbCompanyId: '5|34',
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 28, name: 'Action & Superheroes', mediaType: 'movie' },
      { id: 16, name: 'Animated Adventures', mediaType: 'movie' },
      { id: 35, name: 'Comedy', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-569094',
        tmdbId: 569094,
        title: 'Spider-Man: Across the Spider-Verse',
        mediaType: 'movie',
        year: 2023,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
        overview: 'Miles Morales catapults across the Multiverse, encountering a team of Spider-People charged with protecting its existence.',
        genres: ['Animation', 'Action', 'Adventure']
      }
    ]
  },

  '20th-century': {
    id: '20th-century',
    name: '20th Century Studios',
    shortName: '20th Century',
    category: 'studio',
    tagline: 'Avatar, Alien, Predator, and Visionary Cinema',
    description: 'Iconic creator of Avatar, Alien, Predator, Die Hard, Planet of the Apes, and Oscar-winning dramas.',
    accentColor: '#d97706',
    badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    gradient: 'from-amber-950/60 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/s16H6tpK2utvwDtzZ8Qy4qm5Emw.jpg',
    tmdbCompanyId: '127928|25',
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 878, name: 'Sci-Fi Universes', mediaType: 'movie' },
      { id: 28, name: 'High-Stakes Action', mediaType: 'movie' },
      { id: 27, name: 'Horror & Thrillers', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-76600',
        tmdbId: 76600,
        title: 'Avatar: The Way of Water',
        mediaType: 'movie',
        year: 2022,
        voteAverage: 7.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/t6HIqrRAclMCA60NsSmeqe9RmNV.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/s16H6tpK2utvwDtzZ8Qy4qm5Emw.jpg',
        overview: 'Set more than a decade after the events of the first film, learn the story of the Sully family.',
        genres: ['Science Fiction', 'Adventure', 'Action']
      }
    ]
  },

  'disney': {
    id: 'disney',
    name: 'Walt Disney Pictures',
    shortName: 'Disney',
    category: 'studio',
    tagline: 'Timeless Magic, Enchanting Fairy Tales & Family Wonders',
    description: 'The world’s most beloved animations, live-action classics, musicals, and family adventures across generations.',
    accentColor: '#0063e5',
    badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    gradient: 'from-blue-900/60 via-sky-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/jG5v9frjhU6q9p0iS3PzT6C9aW0.jpg',
    tmdbCompanyId: 2,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 16, name: 'Animated Classics', mediaType: 'movie' },
      { id: 10751, name: 'Family & Magic', mediaType: 'movie' },
      { id: 14, name: 'Fantasy & Adventure', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-8587',
        tmdbId: 8587,
        title: 'The Lion King',
        mediaType: 'movie',
        year: 1994,
        voteAverage: 8.3,
        posterUrl: 'https://image.tmdb.org/t/p/w500/sKCr78MXSLixwmZ8DyJLrpMsd15.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/wXsQvli6saWqja51pYxXNG1LFIU.jpg',
        overview: 'A young lion prince flees his kingdom only to learn the true meaning of responsibility and bravery.',
        genres: ['Animation', 'Family', 'Drama']
      }
    ]
  },

  'marvel': {
    id: 'marvel',
    name: 'Marvel Studios',
    shortName: 'Marvel',
    category: 'studio',
    tagline: 'The Marvel Cinematic Universe — Earth’s Mightiest Heroes',
    description: 'Avengers, Iron Man, Spider-Man, Guardians of the Galaxy, and the epic Multiverse Saga that redefined cinema.',
    accentColor: '#e62429',
    badgeColor: 'bg-red-600/20 text-red-400 border-red-500/30',
    gradient: 'from-red-950/70 via-rose-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
    tmdbCompanyId: 420,
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Superhero Action', mediaType: 'movie' },
      { id: 878, name: 'Cosmic & Sci-Fi', mediaType: 'movie' },
      { id: 12, name: 'Multiverse Expeditions', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-299534',
        tmdbId: 299534,
        title: 'Avengers: Endgame',
        mediaType: 'movie',
        year: 2019,
        voteAverage: 8.3,
        posterUrl: 'https://image.tmdb.org/t/p/w500/or06FN3Dka5tukK1e9sl16pB3iy.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
        overview: 'After devastating events wiped out half of all life, the remaining Avengers assemble to undo Thanos’s actions.',
        genres: ['Adventure', 'Science Fiction', 'Action']
      },
      {
        id: 'tmdb-movie-299536',
        tmdbId: 299536,
        title: 'Avengers: Infinity War',
        mediaType: 'movie',
        year: 2018,
        voteAverage: 8.3,
        posterUrl: 'https://image.tmdb.org/t/p/w500/7WsyChQLEftFiDOVTGkv3hFpyyt.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/mDfJG3LC3Dqb67AZ52x3Z0jU0uB.jpg',
        overview: 'As the Avengers and their allies continue to protect the world, a new danger emerges from the cosmic shadows.',
        genres: ['Adventure', 'Action', 'Science Fiction']
      }
    ]
  },

  'pixar': {
    id: 'pixar',
    name: 'Pixar Animation Studios',
    shortName: 'Pixar',
    category: 'studio',
    tagline: 'Heartfelt Stories & Groundbreaking Computer Animation',
    description: 'Creators of Toy Story, Inside Out, Coco, Finding Nemo, The Incredibles, and unforgettable emotional journeys.',
    accentColor: '#38bdf8',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    gradient: 'from-sky-900/60 via-slate-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/xg27NrXi7EgDXUrHVvgWu7amMrv.jpg',
    tmdbCompanyId: 3,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 16, name: 'Animated Masterpieces', mediaType: 'movie' },
      { id: 10751, name: 'Family Journeys', mediaType: 'movie' },
      { id: 35, name: 'Comedy & Charm', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-1022789',
        tmdbId: 1022789,
        title: 'Inside Out 2',
        mediaType: 'movie',
        year: 2024,
        voteAverage: 7.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/xg27NrXi7EgDXUrHVvgWu7amMrv.jpg',
        overview: 'Teenager Riley’s mind headquarters is undergoing a sudden demolition to make room for brand new emotions.',
        genres: ['Animation', 'Family', 'Adventure']
      },
      {
        id: 'tmdb-movie-354912',
        tmdbId: 354912,
        title: 'Coco',
        mediaType: 'movie',
        year: 2017,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/gGEsBPAijhVUFoiNpgZXqRVWJt2.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/askg3SMvhqEl4OL52YuvdtY40Yb.jpg',
        overview: 'Aspiring musician Miguel enters the Land of the Dead to find his great-great-grandfather.',
        genres: ['Animation', 'Family', 'Fantasy']
      }
    ]
  },

  'lucasfilm': {
    id: 'lucasfilm',
    name: 'Lucasfilm',
    shortName: 'Lucasfilm',
    category: 'studio',
    tagline: 'A Long Time Ago in a Galaxy Far, Far Away...',
    description: 'Architects of the Star Wars galaxy, Indiana Jones, Willow, and state-of-the-art visual effects via ILM.',
    accentColor: '#eab308',
    badgeColor: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
    gradient: 'from-amber-950/60 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/k29v3m9q8zPz4wF8P3qKz0z4q0z.jpg',
    tmdbCompanyId: 1,
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 878, name: 'Galactic Sci-Fi', mediaType: 'movie' },
      { id: 12, name: 'Epic Adventures', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-82856',
        tmdbId: 82856,
        title: 'The Mandalorian',
        mediaType: 'tv',
        year: 2019,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/eU1i6eHXlzMOlEq0ku1R07Ym7wp.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/o76ZDm8PS9791XvKi8dqUbRfs4h.jpg',
        overview: 'After the fall of the Galactic Empire, a lone gunfighter makes his way through the outer reaches of the lawless galaxy.',
        genres: ['Sci-Fi & Fantasy', 'Action & Adventure']
      }
    ]
  },

  'dreamworks': {
    id: 'dreamworks',
    name: 'DreamWorks Animation',
    shortName: 'DreamWorks',
    category: 'studio',
    tagline: 'Laughter, Adventure, and Boundless Imagination',
    description: 'Iconic home of Shrek, How to Train Your Dragon, Kung Fu Panda, Madagascar, and The Bad Guys.',
    accentColor: '#38bdf8',
    badgeColor: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
    gradient: 'from-sky-950/60 via-blue-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/kXfqcdQKsToO0OUXHcrrNCHDBzO.jpg',
    tmdbCompanyId: 521,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 16, name: 'Animated Adventures', mediaType: 'movie' },
      { id: 35, name: 'Comedy & Satire', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-315162',
        tmdbId: 315162,
        title: 'Puss in Boots: The Last Wish',
        mediaType: 'movie',
        year: 2022,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/kuf6dutpsT0vSVgvicvEZI76VNY.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/kXfqcdQKsToO0OUXHcrrNCHDBzO.jpg',
        overview: 'Puss in Boots discovers that his passion for adventure has taken its toll: he has burned through eight of his nine lives.',
        genres: ['Animation', 'Adventure', 'Comedy']
      }
    ]
  },

  'lionsgate': {
    id: 'lionsgate',
    name: 'Lionsgate',
    shortName: 'Lionsgate',
    category: 'studio',
    tagline: 'High-Octane Action, Thrillers & Pop Culture Phenomena',
    description: 'Home of John Wick, The Hunger Games, Saw, Knives Out, and boundary-pushing cinema.',
    accentColor: '#f97316',
    badgeColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    gradient: 'from-orange-950/60 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/h8gHn0OzUrILvdv929NZL0x9j4W.jpg',
    tmdbCompanyId: 1632,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 28, name: 'Adrenaline Action', mediaType: 'movie' },
      { id: 53, name: 'Dark Thrillers', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-603692',
        tmdbId: 603692,
        title: 'John Wick: Chapter 4',
        mediaType: 'movie',
        year: 2023,
        voteAverage: 7.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/vZloFAK7NKnMGKE7Um7R7Fk9yoc.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/h8gHn0OzUrILvdv929NZL0x9j4W.jpg',
        overview: 'With the price on his head ever increasing, John Wick uncovers a path to defeating The High Table.',
        genres: ['Action', 'Thriller', 'Crime']
      }
    ]
  },

  'a24': {
    id: 'a24',
    name: 'A24',
    shortName: 'A24',
    category: 'studio',
    tagline: 'Boutique Independent Cinema & Provocative Masterpieces',
    description: 'Visionary indie powerhouse behind Everything Everywhere All at Once, Hereditary, Past Lives, and Euphoria.',
    accentColor: '#10b981',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    gradient: 'from-emerald-950/60 via-zinc-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/i0F3qI0mK1m9o0mK1m9o0mK1m9.jpg',
    tmdbCompanyId: 41077,
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 18, name: 'Auteur Drama', mediaType: 'movie' },
      { id: 27, name: 'Psychological Horror', mediaType: 'movie' },
      { id: 35, name: 'Absurdist Comedy', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-545611',
        tmdbId: 545611,
        title: 'Everything Everywhere All at Once',
        mediaType: 'movie',
        year: 2022,
        voteAverage: 7.8,
        posterUrl: 'https://image.tmdb.org/t/p/w500/w3LxiVYPqrlzpP5YEM49wTGb2D5.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/i0F3qI0mK1m9o0mK1m9o0mK1m9.jpg',
        overview: 'An aging Chinese immigrant is swept up in an insane adventure where she alone can save what’s important to her.',
        genres: ['Action', 'Adventure', 'Science Fiction']
      }
    ]
  },

  'ghibli': {
    id: 'ghibli',
    name: 'Studio Ghibli',
    shortName: 'Ghibli',
    category: 'studio',
    tagline: 'Hayao Miyazaki’s Hand-Drawn Anime Masterworks',
    description: 'Spirited Away, Princess Mononoke, My Neighbor Totoro, Howl’s Moving Castle, and The Boy and the Heron.',
    accentColor: '#0ea5e9',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    gradient: 'from-sky-950/60 via-teal-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/mSDsSDwaP3E7dEfUPWy4J0djt4O.jpg',
    tmdbCompanyId: 10342,
    defaultMediaType: 'movie',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 16, name: 'Hand-Crafted Anime', mediaType: 'movie' },
      { id: 14, name: 'Magical Fantasy', mediaType: 'movie' },
      { id: 10751, name: 'Heartwarming Tales', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-129',
        tmdbId: 129,
        title: 'Spirited Away',
        mediaType: 'movie',
        year: 2001,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/mSDsSDwaP3E7dEfUPWy4J0djt4O.jpg',
        overview: 'A young girl, Chihiro, becomes trapped in a strange new world of spirits and must find the courage to save her parents.',
        genres: ['Animation', 'Family', 'Fantasy']
      }
    ]
  },

  'dc': {
    id: 'dc',
    name: 'DC Studios',
    shortName: 'DC',
    category: 'studio',
    tagline: 'Iconic Superheroes, Gotham Noir & Multiverse Epics',
    description: 'Home of The Dark Knight Trilogy, Joker, The Batman, Superman, Justice League, and Peacemaker.',
    accentColor: '#3b82f6',
    badgeColor: 'bg-blue-600/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/75 via-slate-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/w780/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
    tmdbCompanyId: '9993|429',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Action & Blockbusters', mediaType: 'movie' },
      { id: 878, name: 'Sci-Fi & Multiverse', mediaType: 'movie' },
      { id: 80, name: 'Gotham Crime & Noir', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  'blumhouse': {
    id: 'blumhouse',
    name: 'Blumhouse Productions',
    shortName: 'Blumhouse',
    category: 'studio',
    tagline: 'Modern Horror, Psychological Thrillers & Cultural Phenomenon Films',
    description: 'Producers of Get Out, M3GAN, Split, The Black Phone, Halloween, and Whiplash.',
    accentColor: '#ef4444',
    badgeColor: 'bg-red-600/20 text-red-300 border-red-500/30',
    gradient: 'from-red-950/75 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/w780/A4j8S6mo02FfHRIzXg5k0g49uA2.jpg',
    tmdbCompanyId: 3172,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 27, name: 'Blumhouse Horror', mediaType: 'movie' },
      { id: 53, name: 'Psychological Thrillers', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  'focus-features': {
    id: 'focus-features',
    name: 'Focus Features',
    shortName: 'Focus',
    category: 'studio',
    tagline: 'Acclaimed Auteur Cinema & Prestige Award Contenders',
    description: 'Home of Eternal Sunshine of the Spotless Mind, Phantom Thread, Lost in Translation, Conclave, and Nosferatu.',
    accentColor: '#f59e0b',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    gradient: 'from-amber-950/70 via-stone-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/8Z8d8kdQW2z7V7E5bJj1fK3gR3k.jpg',
    tmdbCompanyId: 10146,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 18, name: 'Prestige Drama', mediaType: 'movie' },
      { id: 53, name: 'Arthouse Thrillers', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  'searchlight': {
    id: 'searchlight',
    name: 'Searchlight Pictures',
    shortName: 'Searchlight',
    category: 'studio',
    tagline: 'Oscar-Winning Independent Cinema & Bold Storytelling',
    description: 'Studio behind Poor Things, Nomadland, The Banshees of Inisherin, Jojo Rabbit, and The Grand Budapest Hotel.',
    accentColor: '#eab308',
    badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    gradient: 'from-yellow-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/bL1twg55kivJ2sMmepziihBsm5t.jpg',
    tmdbCompanyId: 43,
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 18, name: 'Award-Winning Drama', mediaType: 'movie' },
      { id: 35, name: 'Sharp Dark Comedy', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  // ==========================================
  // 2. TV NETWORKS
  // ==========================================
  'hbo': {
    id: 'hbo',
    name: 'HBO',
    shortName: 'HBO',
    category: 'network',
    tagline: 'It’s Not TV. It’s HBO. Prestige Drama & Groundbreaking Series',
    description: 'Home of Game of Thrones, Succession, The Sopranos, The Wire, Chernobyl, The Last of Us, and Euphoria.',
    accentColor: '#8b5cf6',
    badgeColor: 'bg-purple-600/20 text-purple-300 border-purple-500/30',
    gradient: 'from-purple-950/70 via-indigo-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    tmdbNetworkId: 49,
    tmdbCompanyId: 3268,
    addonProviderCode: 'max',
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Prestige Drama', mediaType: 'tv' },
      { id: 80, name: 'Crime & Noir', mediaType: 'tv' },
      { id: 35, name: 'Award-Winning Comedy', mediaType: 'tv' },
      { id: 99, name: 'Documentary Series', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-1399',
        tmdbId: 1399,
        title: 'Game of Thrones',
        mediaType: 'tv',
        year: 2011,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/2OMB0ynKlyIenMJWI2Dy9IWT4c.jpg',
        overview: 'Seven noble families fight for control of the mythical land of Westeros.',
        genres: ['Sci-Fi & Fantasy', 'Drama', 'Action & Adventure']
      },
      {
        id: 'tmdb-tv-100088',
        tmdbId: 100088,
        title: 'The Last of Us',
        mediaType: 'tv',
        year: 2023,
        voteAverage: 8.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/uKvVjHNqB5VmOrdxqAt2V7JMrRI.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
        overview: 'Twenty years after modern civilization has been destroyed, Joel is hired to smuggle Ellie out of an oppressive quarantine zone.',
        genres: ['Drama', 'Sci-Fi & Fantasy', 'Action & Adventure']
      },
      {
        id: 'tmdb-tv-76331',
        tmdbId: 76331,
        title: 'Succession',
        mediaType: 'tv',
        year: 2018,
        voteAverage: 8.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/7udW8aLz7XQY3aV5C2F6hB7v1n9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/w79Qj9yY7H3CqJ0lJ5p8v7Y7u5I.jpg',
        overview: 'The Roy family is known for controlling the biggest media and entertainment company in the world.',
        genres: ['Drama']
      }
    ]
  },

  'showtime': {
    id: 'showtime',
    name: 'Showtime',
    shortName: 'Showtime',
    category: 'network',
    tagline: 'Bold, Fearless & Uncompromising Original Television',
    description: 'Creators of Dexter, Homeland, Billions, Yellowjackets, Shameless, and Ray Donovan.',
    accentColor: '#ef4444',
    badgeColor: 'bg-red-600/20 text-red-400 border-red-500/30',
    gradient: 'from-red-950/70 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9r5p7R3G5Q1uN2j4q0n7v8k1m9.jpg',
    tmdbNetworkId: 67,
    tmdbCompanyId: 4343,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Intense Drama', mediaType: 'tv' },
      { id: 80, name: 'Crime & Mystery', mediaType: 'tv' },
      { id: 35, name: 'Dark Comedy', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-1405',
        tmdbId: 1405,
        title: 'Dexter',
        mediaType: 'tv',
        year: 2006,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/58H6CtF5iIOOaqUR3G3SN8b5I6m.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/9r5p7R3G5Q1uN2j4q0n7v8k1m9.jpg',
        overview: 'Dexter Morgan, a blood-spatter analyst for the Miami Metro Police Department, also leads a secret life as a serial killer.',
        genres: ['Crime', 'Drama', 'Mystery']
      }
    ]
  },

  'cbs': {
    id: 'cbs',
    name: 'CBS',
    shortName: 'CBS',
    category: 'network',
    tagline: 'America’s Most Watched Network — Procedural & Comedy Royalty',
    description: 'Home of NCIS, The Big Bang Theory, Young Sheldon, Survivor, Criminal Minds, and FBI.',
    accentColor: '#3b82f6',
    badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    gradient: 'from-blue-950/60 via-slate-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
    tmdbNetworkId: 16,
    tmdbCompanyId: 1081,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 80, name: 'Crime & Procedurals', mediaType: 'tv' },
      { id: 35, name: 'Hit Sitcoms', mediaType: 'tv' },
      { id: 18, name: 'Primetime Drama', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-71712',
        tmdbId: 71712,
        title: 'Young Sheldon',
        mediaType: 'tv',
        year: 2017,
        voteAverage: 8.0,
        posterUrl: 'https://image.tmdb.org/t/p/w500/MpdROQREOBgEGuhxCSrDRfOiUM.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/ncCdtBvnGIB18zffr8E5svfZsbp.jpg',
        overview: 'The early life of child genius Sheldon Cooper, seen later in The Big Bang Theory.',
        genres: ['Comedy', 'Family']
      }
    ]
  },

  'abc': {
    id: 'abc',
    name: 'ABC',
    shortName: 'ABC',
    category: 'network',
    tagline: 'Emotional Journeys, Medical Dramas & Pop Culture Hits',
    description: 'Home of Grey’s Anatomy, Modern Family, Lost, The Rookie, Abbott Elementary, and The Good Doctor.',
    accentColor: '#f59e0b',
    badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    gradient: 'from-amber-950/60 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/daOHNvmAmHQxDYrfsX07j3I24P4.jpg',
    tmdbNetworkId: 2,
    tmdbCompanyId: 19366,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Emotional Drama', mediaType: 'tv' },
      { id: 35, name: 'Family & Workplace Comedy', mediaType: 'tv' },
      { id: 80, name: 'Crime & Investigations', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-1416',
        tmdbId: 1416,
        title: 'Grey\'s Anatomy',
        mediaType: 'tv',
        year: 2005,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/daOHNvmAmHQxDYrfsX07j3I24P4.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/edmk8xjGBsYVIf4QtLY9WMa9RVn.jpg',
        overview: 'Follows the personal and professional lives of a group of doctors at Seattle’s Grey Sloan Memorial Hospital.',
        genres: ['Drama']
      }
    ]
  },

  'nbc': {
    id: 'nbc',
    name: 'NBC',
    shortName: 'NBC',
    category: 'network',
    tagline: 'Must-See TV — The Greatest Comedies & High-Drama Franchises',
    description: 'Creators of The Office, Friends, Brooklyn Nine-Nine, This Is Us, Law & Order, and Chicago Fire.',
    accentColor: '#10b981',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    gradient: 'from-emerald-950/60 via-teal-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
    tmdbNetworkId: 6,
    tmdbCompanyId: 1502,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 35, name: 'Legendary Sitcoms', mediaType: 'tv' },
      { id: 80, name: 'Law & Order Universe', mediaType: 'tv' },
      { id: 18, name: 'Heartfelt Drama', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-2316',
        tmdbId: 2316,
        title: 'The Office',
        mediaType: 'tv',
        year: 2005,
        voteAverage: 8.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/qWnJzyZhyy74gjpSjIXWmuk0ifX.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/w0w6mBf3cK82Yc0Z7p9o0M0.jpg',
        overview: 'The everyday lives of office employees in the Scranton, Pennsylvania branch of the fictional Dunder Mifflin Paper Company.',
        genres: ['Comedy']
      }
    ]
  },

  'fox': {
    id: 'fox',
    name: 'FOX',
    shortName: 'FOX',
    category: 'network',
    tagline: 'Animation Domination, Cult Classics & Edge-of-Seat Thrills',
    description: 'Home of The Simpsons, Family Guy, Prison Break, 24, House, and Bob’s Burgers.',
    accentColor: '#38bdf8',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    gradient: 'from-sky-950/60 via-slate-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/z8T0d2C0V0q9p1iS0PzT6C9aW0.jpg',
    tmdbNetworkId: 19,
    tmdbCompanyId: 1556,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 16, name: 'Animation Domination', mediaType: 'tv' },
      { id: 18, name: 'Cult Suspense & Drama', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-456',
        tmdbId: 456,
        title: 'The Simpsons',
        mediaType: 'tv',
        year: 1989,
        voteAverage: 8.0,
        posterUrl: 'https://image.tmdb.org/t/p/w500/zI3E29ipAfd4HJ0FbgVTTeEwT03.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/hpU2cHC9tk90hG7IQekoqv6vGmO.jpg',
        overview: 'Set in Springfield, the average American town, the show focuses on the antics of the Simpson family.',
        genres: ['Family', 'Animation', 'Comedy']
      }
    ]
  },

  'fx': {
    id: 'fx',
    name: 'FX',
    shortName: 'FX',
    category: 'network',
    tagline: 'Fearless Storytelling, Masterclass Production & Sharp Wit',
    description: 'Home of The Bear, Shōgun, Fargo, American Horror Story, Sons of Anarchy, and It’s Always Sunny in Philadelphia.',
    accentColor: '#eab308',
    badgeColor: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
    gradient: 'from-amber-950/70 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    tmdbNetworkId: 88,
    tmdbCompanyId: 15990,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Prestige Drama & Miniseries', mediaType: 'tv' },
      { id: 80, name: 'Anthology Crime', mediaType: 'tv' },
      { id: 35, name: 'Sharp Satirical Comedy', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-126308',
        tmdbId: 126308,
        title: 'Shōgun',
        mediaType: 'tv',
        year: 2024,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
        overview: 'In Japan in the year 1600, Lord Yoshii Toranaga is fighting for his life as his enemies on the Council of Regents unite against him.',
        genres: ['Drama', 'War & Politics']
      },
      {
        id: 'tmdb-tv-136315',
        tmdbId: 136315,
        title: 'The Bear',
        mediaType: 'tv',
        year: 2022,
        voteAverage: 8.3,
        posterUrl: 'https://image.tmdb.org/t/p/w500/sH58vau8UvTzJjN0eQ7z8k9uB2q.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
        overview: 'A young chef from the fine dining world returns to Chicago to run his family’s sandwich shop.',
        genres: ['Comedy', 'Drama']
      }
    ]
  },

  'amc': {
    id: 'amc',
    name: 'AMC',
    shortName: 'AMC',
    category: 'network',
    tagline: 'Television Masterpieces — Breaking Bad, The Walking Dead, Mad Men',
    description: 'Creators of the Breaking Bad universe, Better Call Saul, The Walking Dead franchise, and Mad Men.',
    accentColor: '#f97316',
    badgeColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    gradient: 'from-orange-950/70 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
    tmdbNetworkId: 174,
    tmdbCompanyId: 23242,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Iconic Dramas', mediaType: 'tv' },
      { id: 80, name: 'Crime Masterpieces', mediaType: 'tv' },
      { id: 10765, name: 'Apocalyptic Sci-Fi', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-1396',
        tmdbId: 1396,
        title: 'Breaking Bad',
        mediaType: 'tv',
        year: 2008,
        voteAverage: 8.9,
        posterUrl: 'https://image.tmdb.org/t/p/w500/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
        overview: 'Walter White, a New Mexico chemistry teacher, is diagnosed with Stage III cancer and given a prognosis of two years left to live.',
        genres: ['Drama', 'Crime']
      },
      {
        id: 'tmdb-tv-60059',
        tmdbId: 60059,
        title: 'Better Call Saul',
        mediaType: 'tv',
        year: 2015,
        voteAverage: 8.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/fC2HDm5t0kHsf72TmFvKi0iqg2f.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/hPea3Qy5Gd6Og40R2UmrNVdgx08.jpg',
        overview: 'The trials and tribulations of criminal lawyer Jimmy McGill in the time leading up to establishing his strip-mall law office in Albuquerque.',
        genres: ['Crime', 'Drama']
      }
    ]
  },

  'bbc': {
    id: 'bbc',
    name: 'BBC',
    shortName: 'BBC',
    category: 'network',
    tagline: 'World-Class British Drama, Documentaries & Sci-Fi Legends',
    description: 'Creators of Sherlock, Doctor Who, Peaky Blinders, Fleabag, Planet Earth, and Luther.',
    accentColor: '#38bdf8',
    badgeColor: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
    gradient: 'from-sky-950/60 via-slate-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/vN0A2A1mJ7v4Q0n7v8k1m9.jpg',
    tmdbNetworkId: '4|332',
    tmdbCompanyId: 3324,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 80, name: 'British Mystery & Crime', mediaType: 'tv' },
      { id: 18, name: 'Period & Modern Drama', mediaType: 'tv' },
      { id: 99, name: 'Natural History & Nature', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-19885',
        tmdbId: 19885,
        title: 'Sherlock',
        mediaType: 'tv',
        year: 2010,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/7WTsnHkbA0FaG6R9egfAEuq4ClV.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/f9hn0qWp1iS0PzT6C9aW0.jpg',
        overview: 'A modern update finds the famous sleuth and his doctor partner solving crime in 21st century London.',
        genres: ['Crime', 'Drama', 'Mystery']
      },
      {
        id: 'tmdb-tv-60574',
        tmdbId: 60574,
        title: 'Peaky Blinders',
        mediaType: 'tv',
        year: 2013,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/vUUqzWa2LnHIVqkaKVlVGkVcZIW.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/c85Q0PzT6C9aW0.jpg',
        overview: 'A gangster family epic set in 1919 Birmingham, England and centered on a gang who sew razor blades in the peaks of their caps.',
        genres: ['Drama', 'Crime']
      }
    ]
  },

  'the-cw': {
    id: 'the-cw',
    name: 'The CW',
    shortName: 'The CW',
    category: 'network',
    tagline: 'Arrowverse Heroes, Supernatural Sagas & Teen Drama Icons',
    description: 'Home of Supernatural, The Flash, Arrow, The Vampire Diaries, Riverdale, and Superman & Lois.',
    accentColor: '#10b981',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    gradient: 'from-emerald-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    tmdbNetworkId: 71,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 10765, name: 'Sci-Fi & Supernatural', mediaType: 'tv' },
      { id: 18, name: 'Drama Series', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'pbs': {
    id: 'pbs',
    name: 'PBS',
    shortName: 'PBS',
    category: 'network',
    tagline: 'Masterpiece Period Drama, NOVA Science & Prestige Documentaries',
    description: 'Broadcast home of Downton Abbey, Ken Burns documentaries, NOVA, Frontline, and All Creatures Great and Small.',
    accentColor: '#2563eb',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/70 via-slate-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/x2RS3uTcsJJ9Ifj2cgKCgodxpHQ.jpg',
    tmdbNetworkId: 14,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 99, name: 'NOVA & Documentaries', mediaType: 'tv' },
      { id: 18, name: 'Masterpiece Drama', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'adult-swim': {
    id: 'adult-swim',
    name: 'Adult Swim',
    shortName: 'Adult Swim',
    category: 'network',
    tagline: 'Cult Late-Night Animation, Absurdist Comedy & Toonami',
    description: 'Creators of Rick and Morty, Samurai Jack, Primal, Smiling Friends, and Venture Bros.',
    accentColor: '#f4f4f5',
    badgeColor: 'bg-zinc-400/20 text-zinc-200 border-zinc-400/30',
    gradient: 'from-zinc-900/80 via-neutral-950/70 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    tmdbNetworkId: 80,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 16, name: 'Adult Animation', mediaType: 'tv' },
      { id: 35, name: 'Late-Night Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'cartoon-network': {
    id: 'cartoon-network',
    name: 'Cartoon Network',
    shortName: 'CN',
    category: 'network',
    tagline: 'Beloved Animated Classics & Adventure Series',
    description: 'Home of Adventure Time, Regular Show, Steven Universe, Ben 10, Samurai Jack, and Teen Titans.',
    accentColor: '#06b6d4',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    gradient: 'from-cyan-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uXDfjJbdP4ijW5hWSBrPrlKpxab.jpg',
    tmdbNetworkId: 56,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 16, name: 'Animated Originals', mediaType: 'tv' },
      { id: 10759, name: 'Action & Adventure', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'nickelodeon': {
    id: 'nickelodeon',
    name: 'Nickelodeon',
    shortName: 'Nick',
    category: 'network',
    tagline: 'Iconic Animated Series & Family Favorites',
    description: 'Home of Avatar: The Last Airbender, SpongeBob SquarePants, Teenage Mutant Ninja Turtles, and Korra.',
    accentColor: '#f97316',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
    gradient: 'from-orange-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uXDfjJbdP4ijW5hWSBrPrlKpxab.jpg',
    tmdbNetworkId: 13,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 16, name: 'Nicktoons & Animation', mediaType: 'tv' },
      { id: 10751, name: 'Kids & Family', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'freeform': {
    id: 'freeform',
    name: 'Freeform',
    shortName: 'Freeform',
    category: 'network',
    tagline: 'Young Adult Drama, Mystery & Genre Series',
    description: 'Home of Pretty Little Liars, The Fosters, Shadowhunters, Siren, and Cruel Summer.',
    accentColor: '#ec4899',
    badgeColor: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
    gradient: 'from-pink-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    tmdbNetworkId: 1265,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'YA Drama & Mystery', mediaType: 'tv' },
      { id: 35, name: 'Comedy Series', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'history': {
    id: 'history',
    name: 'History',
    shortName: 'HISTORY',
    category: 'network',
    tagline: 'Historical Epics, Vikings & Documentary Series',
    description: 'Home of Vikings, Knightfall, Project Blue Book, and flagship historical docuseries.',
    accentColor: '#ca8a04',
    badgeColor: 'bg-yellow-600/20 text-yellow-300 border-yellow-500/30',
    gradient: 'from-amber-950/75 via-stone-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/2OMB0ynKlyIenMJWI2Dy9IWT4c.jpg',
    tmdbNetworkId: 65,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 10759, name: 'Historical Action', mediaType: 'tv' },
      { id: 99, name: 'History Docuseries', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'ifc': {
    id: 'ifc',
    name: 'IFC',
    shortName: 'IFC',
    category: 'network',
    tagline: 'Offbeat Indie Comedy, Sketch & Cult Originals',
    description: 'Home of Portlandia, Brockmire, Documentary Now!, and Baron von Sketch.',
    accentColor: '#84cc16',
    badgeColor: 'bg-lime-500/20 text-lime-300 border-lime-500/30',
    gradient: 'from-lime-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/bL1twg55kivJ2sMmepziihBsm5t.jpg',
    tmdbNetworkId: 124,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 35, name: 'Indie Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'mtv': {
    id: 'mtv',
    name: 'MTV',
    shortName: 'MTV',
    category: 'network',
    tagline: 'Pop Culture Hits, Teen Wolf & Reality Competition Icons',
    description: 'Home of Teen Wolf, Scream, The Challenge, and iconic animated & music-driven series.',
    accentColor: '#facc15',
    badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    gradient: 'from-yellow-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
    tmdbNetworkId: 33,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Scripted & Genre Hits', mediaType: 'tv' },
      { id: 10764, name: 'Reality & Pop Culture', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'paramount-network': {
    id: 'paramount-network',
    name: 'Paramount Network',
    shortName: 'Paramount',
    category: 'network',
    tagline: 'Yellowstone Western Epics & Prestige Cable Drama',
    description: 'Home of Yellowstone, Waco, Bar Rescue, and Taylor Sheridan cable television.',
    accentColor: '#2563eb',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/70 via-slate-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    tmdbNetworkId: 2076,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Western & Drama', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'tbs': {
    id: 'tbs',
    name: 'TBS',
    shortName: 'TBS',
    category: 'network',
    tagline: 'Primetime Comedy, American Dad! & Sci-Fi Sitcoms',
    description: 'Home of American Dad!, Miracle Workers, Search Party, People of Earth, and Wrecked.',
    accentColor: '#0ea5e9',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    gradient: 'from-sky-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
    tmdbNetworkId: 68,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 35, name: 'TBS Comedies', mediaType: 'tv' },
      { id: 16, name: 'Animated Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'trutv': {
    id: 'trutv',
    name: 'truTV',
    shortName: 'truTV',
    category: 'network',
    tagline: 'Unscripted Comedy, Impractical Jokers & Offbeat Hits',
    description: 'Home of Impractical Jokers, Tacoma FD, Adam Ruins Everything, and At Home with Amy Sedaris.',
    accentColor: '#22c55e',
    badgeColor: 'bg-green-500/20 text-green-300 border-green-500/30',
    gradient: 'from-green-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
    tmdbNetworkId: 359,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 35, name: 'Comedy & Sketch', mediaType: 'tv' },
      { id: 10764, name: 'Reality Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'tv-land': {
    id: 'tv-land',
    name: 'TV Land',
    shortName: 'TV Land',
    category: 'network',
    tagline: 'Beloved Sitcoms & Feel-Good Comedy Series',
    description: 'Home of Younger, Hot in Cleveland, Teachers, and classic multi-cam comedy.',
    accentColor: '#f59e0b',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    gradient: 'from-amber-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
    tmdbNetworkId: 397,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 35, name: 'Sitcoms & Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'tokyo-mx': {
    id: 'tokyo-mx',
    name: 'Tokyo MX',
    shortName: 'TOKYO MX',
    category: 'network',
    tagline: 'Premier Japanese Anime Broadcast Hub',
    description: 'Japanese broadcast home for flagship seasonal anime, Demon Slayer, Attack on Titan, and Fate.',
    accentColor: '#06b6d4',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    gradient: 'from-cyan-950/75 via-slate-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/mDFJg3LC3Dqb67AZ52x3Z0jU0uB.jpg',
    tmdbNetworkId: 614,
    defaultMediaType: 'tv',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 16, name: 'Anime Simulcasts', mediaType: 'tv' },
      { id: 10759, name: 'Action Anime', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'tv-tokyo': {
    id: 'tv-tokyo',
    name: 'TV Tokyo',
    shortName: 'TV TOKYO',
    category: 'network',
    tagline: 'Legendary Shonen Anime Broadcast Powerhouse',
    description: 'Historic broadcast home of Naruto, Bleach, Pokémon, Spy × Family, and Chainsaw Man.',
    accentColor: '#ef4444',
    badgeColor: 'bg-red-500/20 text-red-300 border-red-500/30',
    gradient: 'from-red-950/75 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/q2E18ybZg0KkpR8nBOH6kiG715k.jpg',
    tmdbNetworkId: 98,
    defaultMediaType: 'tv',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 16, name: 'Anime Series', mediaType: 'tv' },
      { id: 10759, name: 'Shonen Legends', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  // ==========================================
  // 3. OTT PLATFORMS
  // ==========================================
  'netflix': {
    id: 'netflix',
    name: 'Netflix',
    shortName: 'Netflix',
    category: 'ott',
    tagline: 'World’s Leading Streaming Service — Original Series & Global Hits',
    description: 'Stranger Things, Squid Game, Wednesday, The Crown, Red Notice, One Piece live action, and premier global originals.',
    accentColor: '#e50914',
    badgeColor: 'bg-red-600/20 text-red-400 border-red-500/30',
    gradient: 'from-red-950/70 via-rose-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
    tmdbWatchProviderId: 8,
    tmdbNetworkId: 213,
    addonProviderCode: 'nfx',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Popular Netflix Action', mediaType: 'movie' },
      { id: 53, name: 'Netflix Thrillers', mediaType: 'movie' },
      { id: 35, name: 'Netflix Comedies', mediaType: 'tv' },
      { id: 99, name: 'Netflix Documentaries', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-66732',
        tmdbId: 66732,
        title: 'Stranger Things',
        mediaType: 'tv',
        year: 2016,
        voteAverage: 8.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/49WJfeN0moxb9IPfGn8AIqMGskD.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
        overview: 'When a young boy vanishes, a small town uncovers a mystery involving secret experiments, terrifying supernatural forces and one strange little girl.',
        genres: ['Sci-Fi & Fantasy', 'Drama', 'Mystery']
      },
      {
        id: 'tmdb-tv-93405',
        tmdbId: 93405,
        title: 'Squid Game',
        mediaType: 'tv',
        year: 2021,
        voteAverage: 7.8,
        posterUrl: 'https://image.tmdb.org/t/p/w500/dDlG1v78Qy1oM0q5nF6hB7v1n9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/dK12GKu1n1K2b7W6V8Y7u5I.jpg',
        overview: 'Hundreds of cash-strapped players accept a strange invitation to compete in children’s games with deadly high stakes.',
        genres: ['Action & Adventure', 'Mystery', 'Drama']
      }
    ]
  },

  'prime-video': {
    id: 'prime-video',
    name: 'Amazon Prime Video',
    shortName: 'Prime Video',
    category: 'ott',
    tagline: 'Amazon Originals, Global Blockbusters & Groundbreaking Shows',
    description: 'Home of The Boys, The Lord of the Rings: The Rings of Power, Reacher, Invincible, and Fallout.',
    accentColor: '#00a8e1',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    gradient: 'from-sky-950/70 via-blue-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/mo11Vf1oY6GKu1n1K2b7W6V8Y.jpg',
    tmdbWatchProviderId: '9|119',
    tmdbNetworkId: 1024,
    addonProviderCode: 'amp',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Prime Action Hits', mediaType: 'movie' },
      { id: 878, name: 'Prime Sci-Fi & Fantasy', mediaType: 'tv' },
      { id: 53, name: 'Prime Thrillers', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-76479',
        tmdbId: 76479,
        title: 'The Boys',
        mediaType: 'tv',
        year: 2019,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/2zmTngn1tYC1AvfnNDBpQI4vlBu.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/mGVrXeIehIgAvFI7O4q5VQsXEG.jpg',
        overview: 'A fun and irreverent take on what happens when superheroes abuse their superpowers rather than use them for good.',
        genres: ['Sci-Fi & Fantasy', 'Action & Adventure']
      },
      {
        id: 'tmdb-tv-106379',
        tmdbId: 106379,
        title: 'Fallout',
        mediaType: 'tv',
        year: 2024,
        voteAverage: 8.3,
        posterUrl: 'https://image.tmdb.org/t/p/w500/AnsZu4f7v7C1V9p8o0M0.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/mo11Vf1oY6GKu1n1K2b7W6V8Y.jpg',
        overview: 'The story of haves and have-nots in a world in which there’s almost nothing left to have after a nuclear apocalypse.',
        genres: ['Action & Adventure', 'Sci-Fi & Fantasy']
      }
    ]
  },

  'apple-tv': {
    id: 'apple-tv',
    name: 'Apple TV+',
    shortName: 'Apple TV+',
    category: 'ott',
    tagline: 'Award-Winning Prestige Cinema, World-Building Sci-Fi & Dramas',
    description: 'Creators of Ted Lasso, Severance, Foundation, The Morning Show, Silo, For All Mankind, and Killers of the Flower Moon.',
    accentColor: '#a1a1aa',
    badgeColor: 'bg-zinc-400/20 text-zinc-300 border-zinc-400/30',
    gradient: 'from-zinc-800/60 via-stone-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNdFaF8IRneP.jpg',
    tmdbWatchProviderId: 350,
    tmdbNetworkId: 2552,
    addonProviderCode: 'atp',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 878, name: 'Apple High-Concept Sci-Fi', mediaType: 'tv' },
      { id: 18, name: 'Apple Prestige Drama', mediaType: 'tv' },
      { id: 35, name: 'Apple Acclaimed Comedy', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-97546',
        tmdbId: 97546,
        title: 'Ted Lasso',
        mediaType: 'tv',
        year: 2020,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/3m1uS4k9n7v8k1m9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/9faGSFi5jam6pDWGNdFaF8IRneP.jpg',
        overview: 'Ted Lasso, an American college football coach, is hired to manage a British soccer team.',
        genres: ['Comedy', 'Drama']
      },
      {
        id: 'tmdb-tv-112888',
        tmdbId: 112888,
        title: 'Severance',
        mediaType: 'tv',
        year: 2022,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/y6mmLdK14i4aPsmHkCq3n4M01q9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg',
        overview: 'Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives.',
        genres: ['Drama', 'Mystery', 'Sci-Fi & Fantasy']
      }
    ]
  },

  'disney-plus': {
    id: 'disney-plus',
    name: 'Disney+',
    shortName: 'Disney+',
    category: 'ott',
    tagline: 'The Ultimate Streaming Destination for Disney, Marvel, Star Wars & Pixar',
    description: 'Loki, The Mandalorian, WandaVision, Percy Jackson, Ahsoka, and the entire catalog of Disney animation.',
    accentColor: '#0063e5',
    badgeColor: 'bg-blue-600/20 text-blue-400 border-blue-500/30',
    gradient: 'from-blue-950/70 via-indigo-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/k29v3m9q8zPz4wF8P3qKz0z4q0z.jpg',
    tmdbWatchProviderId: 337,
    tmdbNetworkId: 2739,
    addonProviderCode: 'dnp',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 10765, name: 'Star Wars & Marvel Series', mediaType: 'tv' },
      { id: 16, name: 'Disney & Pixar Animation', mediaType: 'movie' },
      { id: 10751, name: 'Family Adventures', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-84958',
        tmdbId: 84958,
        title: 'Loki',
        mediaType: 'tv',
        year: 2021,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/voHUmlvjysvGyxN93m7v1n9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/k29v3m9q8zPz4wF8P3qKz0z4q0z.jpg',
        overview: 'After stealing the Tesseract, the mercurial villain Loki is brought to the Time Variance Authority.',
        genres: ['Drama', 'Sci-Fi & Fantasy']
      }
    ]
  },

  'hulu': {
    id: 'hulu',
    name: 'Hulu',
    shortName: 'Hulu',
    category: 'ott',
    tagline: 'Cutting-Edge Streaming — Hulu Originals, FX Hits & Award Winners',
    description: 'Only Murders in the Building, The Handmaid’s Tale, The Bear, Shōgun, and current-season television.',
    accentColor: '#1ce783',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    gradient: 'from-emerald-950/70 via-teal-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
    tmdbWatchProviderId: 15,
    tmdbNetworkId: 453,
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 35, name: 'Hulu Comedies & Satire', mediaType: 'tv' },
      { id: 80, name: 'Hulu Mystery & True Crime', mediaType: 'tv' },
      { id: 18, name: 'Hulu Dramas', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-108978',
        tmdbId: 108978,
        title: 'Only Murders in the Building',
        mediaType: 'tv',
        year: 2021,
        voteAverage: 8.3,
        posterUrl: 'https://image.tmdb.org/t/p/w500/3m1uS4k9n7v8k1m9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
        overview: 'Three strangers who share an obsession with true crime suddenly find themselves wrapped up in one.',
        genres: ['Comedy', 'Crime', 'Mystery']
      }
    ]
  },

  'sst': {
    id: 'sst',
    name: 'SkyShowtime',
    shortName: 'SkyShowtime',
    category: 'ott',
    tagline: 'Universal, DreamWorks, Paramount, Nickelodeon & Showtime Exclusives',
    description: 'Home of blockbuster movies, new series, and exclusive entertainment from Universal Pictures, DreamWorks, Paramount, Showtime, and Nickelodeon.',
    accentColor: '#4f46e5',
    badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
    gradient: 'from-indigo-950/70 via-slate-900/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
    tmdbWatchProviderId: 1773,
    addonProviderCode: 'sst',
    watchRegion: 'GB',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Blockbuster Action', mediaType: 'movie' },
      { id: 18, name: 'Exclusive Series', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'max': {
    id: 'max',
    name: 'Max',
    shortName: 'Max',
    category: 'ott',
    tagline: 'The One to Watch for HBO, Warner Bros., DC & Discovery',
    description: 'House of the Dragon, Succession, Dune, The Batman, Studio Ghibli, and DC Extended Universe.',
    accentColor: '#6366f1',
    badgeColor: 'bg-indigo-600/20 text-indigo-400 border-indigo-500/30',
    gradient: 'from-indigo-950/70 via-purple-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    tmdbWatchProviderId: '1899|384',
    tmdbCompanyId: '174|3268',
    tmdbNetworkId: '3186|49',
    addonProviderCode: 'hbm',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 10765, name: 'Max Sci-Fi & Fantasy', mediaType: 'tv' },
      { id: 18, name: 'Max Prestige Drama', mediaType: 'tv' },
      { id: 28, name: 'DC & Blockbuster Action', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-94997',
        tmdbId: 94997,
        title: 'House of the Dragon',
        mediaType: 'tv',
        year: 2022,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/7QMsOTMUswcwcvnvPoq4p.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
        overview: 'The Targaryen dynasty is at the absolute apex of its power, with more than 15 dragons under their yoke.',
        genres: ['Drama', 'Action & Adventure', 'Sci-Fi & Fantasy']
      }
    ]
  },

  'paramount-plus': {
    id: 'paramount-plus',
    name: 'Paramount+',
    shortName: 'Paramount+',
    category: 'ott',
    tagline: 'Star Trek Universe, Yellowstone, Halo & Blockbuster Movies',
    description: 'Home of Tulsa King, Star Trek: Strange New Worlds, Mayor of Kingstown, 1923, and Top Gun.',
    accentColor: '#0284c7',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    gradient: 'from-blue-950/70 via-sky-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg',
    tmdbWatchProviderId: '531|1853|2303|582',
    tmdbCompanyId: '4|9223',
    tmdbNetworkId: '4330|16|67',
    addonProviderCode: 'pmp',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 10765, name: 'Star Trek & Sci-Fi', mediaType: 'tv' },
      { id: 80, name: 'Crime & Sheridan Universe', mediaType: 'tv' },
      { id: 28, name: 'Paramount Cinema Hits', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-113988',
        tmdbId: 113988,
        title: 'Tulsa King',
        mediaType: 'tv',
        year: 2022,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/3m1uS4k9n7v8k1m9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg',
        overview: 'Following his release from prison, New York mafia capo Dwight "The General" Manfredi is exiled to Tulsa, Oklahoma.',
        genres: ['Crime', 'Drama']
      }
    ]
  },

  'peacock': {
    id: 'peacock',
    name: 'Peacock',
    shortName: 'Peacock',
    category: 'ott',
    tagline: 'Universal Cinema, NBC Hits & Bingeable Originals',
    description: 'Home of Oppenheimer, Ted, Poker Face, Bel-Air, The Traitors, and premier comedy.',
    accentColor: '#10b981',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    gradient: 'from-emerald-950/70 via-teal-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
    tmdbWatchProviderId: '386|387',
    tmdbCompanyId: 33,
    tmdbNetworkId: '3353|6',
    addonProviderCode: 'pcp',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 35, name: 'Peacock Comedies', mediaType: 'tv' },
      { id: 80, name: 'Mystery & Whodunits', mediaType: 'tv' },
      { id: 28, name: 'Universal Action Movies', mediaType: 'movie' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-117581',
        tmdbId: 117581,
        title: 'Poker Face',
        mediaType: 'tv',
        year: 2023,
        voteAverage: 7.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/3m1uS4k9n7v8k1m9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
        overview: 'Charlie has an extraordinary ability to determine when someone is lying. She hits the road and solves strange crimes.',
        genres: ['Mystery', 'Comedy', 'Crime']
      }
    ]
  },

  'crunchyroll': {
    id: 'crunchyroll',
    name: 'Crunchyroll',
    shortName: 'Crunchyroll',
    category: 'ott',
    tagline: 'The World’s Largest Anime Library — Simulcasts, Dubs & Films',
    description: 'Demon Slayer, Jujutsu Kaisen, Attack on Titan, Solo Leveling, One Piece, Chainsaw Man, and thousands of anime series.',
    accentColor: '#f97316',
    badgeColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    gradient: 'from-orange-950/80 via-amber-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg',
    tmdbWatchProviderId: 283,
    tmdbNetworkId: 1112,
    defaultMediaType: 'tv',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 28, name: 'Popular Action Anime', mediaType: 'tv' },
      { id: 14, name: 'Popular Fantasy Anime', mediaType: 'tv' },
      { id: 10749, name: 'Popular Romance Anime', mediaType: 'tv' },
      { id: 12, name: 'Popular Adventure Anime', mediaType: 'tv' },
      { id: 35, name: 'Popular Comedy Anime', mediaType: 'tv' },
      { id: 9648, name: 'Popular Supernatural Anime', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-85937',
        tmdbId: 85937,
        title: 'Demon Slayer: Kimetsu no Yaiba',
        mediaType: 'tv',
        year: 2019,
        voteAverage: 8.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/nTvM4mhqZlHIIVUQEZgtgpfl7jw.jpg',
        overview: 'Tanjiro Kamado, a kindhearted boy who sells charcoal for a living, finds his family slaughtered by a demon.',
        genres: ['Animation', 'Action & Adventure', 'Sci-Fi & Fantasy']
      },
      {
        id: 'tmdb-tv-95479',
        tmdbId: 95479,
        title: 'Jujutsu Kaisen',
        mediaType: 'tv',
        year: 2020,
        voteAverage: 8.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/hFWP5HkbVEe40grXSUwYQ0pM9a3.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
        overview: 'Yuji Itadori, a high schooler with incredible strength, swallows a cursed talisman and plunges into the jujutsu world.',
        genres: ['Animation', 'Action & Adventure', 'Sci-Fi & Fantasy']
      },
      {
        id: 'tmdb-tv-1429',
        tmdbId: 1429,
        title: 'Attack on Titan',
        mediaType: 'tv',
        year: 2013,
        voteAverage: 8.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/mDFJg3LC3Dqb67AZ52x3Z0jU0uB.jpg',
        overview: 'After his hometown is destroyed and his mother is killed, young Eren Jaeger vows to cleanse the earth of the giant humanoid Titans.',
        genres: ['Animation', 'Sci-Fi & Fantasy', 'Action & Adventure']
      },
      {
        id: 'tmdb-tv-127532',
        tmdbId: 127532,
        title: 'Solo Leveling',
        mediaType: 'tv',
        year: 2024,
        voteAverage: 8.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/geCRueV3ElhRTr0xtJuClJknQd7.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/2OMB0ynKlyIenMJWI2Dy9IWT4c.jpg',
        overview: 'Sung Jinwoo, known as the weakest hunter of all mankind, is fatally wounded in a high-rank dungeon and receives a mysterious quest.',
        genres: ['Animation', 'Action & Adventure', 'Sci-Fi & Fantasy']
      }
    ]
  },

  'sonyliv': {
    id: 'sonyliv',
    name: 'Sony LIV',
    shortName: 'Sony LIV',
    category: 'ott',
    tagline: 'Critically Acclaimed Indian Thrillers, UEFA Champions League & Originals',
    description: 'Scam 1992, Rocket Boys, Maharani, Gullak, Indian cinema blockbusters and live sports.',
    accentColor: '#f97316',
    badgeColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    gradient: 'from-orange-950/70 via-amber-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/mo11Vf1oY6GKu1n1K2b7W6V8Y.jpg',
    tmdbWatchProviderId: 237,
    tmdbNetworkId: 3148,
    addonProviderCode: 'sonyliv',
    watchRegion: 'IN',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 80, name: 'Acclaimed Crime & Thrillers', mediaType: 'tv' },
      { id: 18, name: 'Biographical & Historical Drama', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-111803',
        tmdbId: 111803,
        title: 'Scam 1992: The Harshad Mehta Story',
        mediaType: 'tv',
        year: 2020,
        voteAverage: 8.7,
        posterUrl: 'https://image.tmdb.org/t/p/w500/3m1uS4k9n7v8k1m9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/mo11Vf1oY6GKu1n1K2b7W6V8Y.jpg',
        overview: 'Set in 1980s and 90s Bombay, follows the life of Harshad Mehta, a stockbroker who took the stock market to dizzying heights.',
        genres: ['Drama', 'Crime']
      }
    ]
  },

  'zee5': {
    id: 'zee5',
    name: 'ZEE5',
    shortName: 'ZEE5',
    category: 'ott',
    tagline: 'Multi-Language Indian Cinema, Regional Exclusives & Original Web Shows',
    description: 'Original series in Hindi, Tamil, Telugu, Malayalam, Marathi, Bengali, and Punjabi cinema blockbusters.',
    accentColor: '#ec4899',
    badgeColor: 'bg-pink-500/20 text-pink-400 border-pink-500/30',
    gradient: 'from-pink-950/70 via-purple-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
    tmdbWatchProviderId: 232,
    tmdbNetworkId: 2590,
    addonProviderCode: 'zee',
    watchRegion: 'IN',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Regional Action Hits', mediaType: 'movie' },
      { id: 18, name: 'ZEE5 Original Drama', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-movie-579974',
        tmdbId: 579974,
        title: 'RRR',
        mediaType: 'movie',
        year: 2022,
        voteAverage: 7.8,
        posterUrl: 'https://image.tmdb.org/t/p/w500/wE0q2oxn90z2v8k1m9.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
        overview: 'A fictional history of two legendary revolutionaries’ journey away from home before they began fighting for their country in the 1920s.',
        genres: ['Action', 'Drama']
      }
    ]
  },

  'jiohotstar': {
    id: 'jiohotstar',
    name: 'JioHotstar',
    shortName: 'JioHotstar',
    category: 'ott',
    tagline: 'Blockbusters, Hotstar Specials, HBO & Premier Cricket Streaming',
    description: 'Special Ops, Criminal Justice, Aarya, Marvel & Disney in regional languages, and major Indian releases.',
    accentColor: '#3b82f6',
    badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    gradient: 'from-blue-950/70 via-indigo-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
    tmdbWatchProviderId: '122|2336',
    tmdbNetworkId: 3919,
    addonProviderCode: 'jhs',
    watchRegion: 'IN',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 80, name: 'Hotstar Crime Thrillers', mediaType: 'tv' },
      { id: 28, name: 'Action Blockbusters', mediaType: 'movie' },
      { id: 18, name: 'Original Series', mediaType: 'tv' }
    ],
    fallbackItems: [
      {
        id: 'tmdb-tv-100411',
        tmdbId: 100411,
        title: 'Special OPS',
        mediaType: 'tv',
        year: 2020,
        voteAverage: 7.9,
        posterUrl: '',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
        overview: 'Himmat Singh of Research and Analysis Wing draws similar patterns in terrorist attacks and is convinced a single person is behind it.',
        genres: ['Crime', 'Action & Adventure', 'Drama']
      }
    ]
  },

  'amc-plus': {
    id: 'amc-plus',
    name: 'AMC+',
    shortName: 'AMC+',
    category: 'ott',
    tagline: 'Critically Acclaimed Originals, Shudder Horror & Sundance Cinema',
    description: 'Home of The Walking Dead universe, Interview with the Vampire, Dark Winds, Mad Men, and indie film curation.',
    accentColor: '#10b981',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    gradient: 'from-emerald-950/70 via-zinc-900/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
    tmdbWatchProviderId: 526,
    tmdbNetworkId: 174,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 18, name: 'Prestige Drama', mediaType: 'tv' },
      { id: 27, name: 'Horror & Supernatural', mediaType: 'movie' },
      { id: 80, name: 'Crime & Suspense', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'shudder': {
    id: 'shudder',
    name: 'Shudder',
    shortName: 'Shudder',
    category: 'ott',
    tagline: 'The Premier Streaming Service for Horror, Thriller & Cult Terror',
    description: 'Curated cult horror, supernatural chillers, genre festival hits, and terrifying Shudder Originals.',
    accentColor: '#dc2626',
    badgeColor: 'bg-red-600/20 text-red-400 border-red-500/30',
    gradient: 'from-red-950/80 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/h8gHn0OzUrILvdv929NZL0x9j4W.jpg',
    tmdbWatchProviderId: 99,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 27, name: 'Featured Horror', mediaType: 'movie' },
      { id: 53, name: 'Dark Thrillers', mediaType: 'movie' },
      { id: 9648, name: 'Supernatural & Mystery', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'starz': {
    id: 'starz',
    name: 'STARZ',
    shortName: 'STARZ',
    category: 'ott',
    tagline: 'Bold Original Drama, Period Epics & Blockbuster Cinema',
    description: 'Outlander, Power Book Universe, P-Valley, BMF, and high-profile theatrical releases.',
    accentColor: '#38bdf8',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    gradient: 'from-slate-900/80 via-sky-950/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
    tmdbWatchProviderId: '43|318',
    tmdbNetworkId: 318,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 18, name: 'STARZ Originals', mediaType: 'tv' },
      { id: 28, name: 'Action Blockbusters', mediaType: 'movie' },
      { id: 80, name: 'Crime & Power', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'mgm-plus': {
    id: 'mgm-plus',
    name: 'MGM+',
    shortName: 'MGM+',
    category: 'ott',
    tagline: 'Classic Studio Cinema, From, Godfather of Harlem & Originals',
    description: 'Home of MGM studio legends, From, Rogue Heroes, Billy the Kid, and blockbuster action.',
    accentColor: '#eab308',
    badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    gradient: 'from-amber-950/70 via-stone-900/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg',
    tmdbWatchProviderId: 34,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 18, name: 'MGM+ Originals', mediaType: 'tv' },
      { id: 28, name: 'Action & Classics', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  'mubi': {
    id: 'mubi',
    name: 'MUBI',
    shortName: 'MUBI',
    category: 'ott',
    tagline: 'Hand-Picked Auteur Cinema, Festival Winners & World Classics',
    description: 'Curated international arthouse cinema, Palme d’Or contenders, visionary directors, and restored classics.',
    accentColor: '#2563eb',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/70 via-indigo-950/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg',
    tmdbWatchProviderId: 11,
    watchRegion: 'US',
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 18, name: 'Auteur Cinema', mediaType: 'movie' },
      { id: 99, name: 'World Documentaries', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  'criterion': {
    id: 'criterion',
    name: 'The Criterion Channel',
    shortName: 'Criterion',
    category: 'ott',
    tagline: 'Essential Cinema History, Restored Classics & Director Spotlights',
    description: 'The finest restored international cinema, New Hollywood milestones, noir gems, and film school essentials.',
    accentColor: '#f4f4f5',
    badgeColor: 'bg-zinc-400/20 text-zinc-200 border-zinc-400/30',
    gradient: 'from-zinc-800/70 via-neutral-900/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/tmU7GeKVybMWF92GImsGZxwAhAp.jpg',
    tmdbWatchProviderId: 258,
    watchRegion: 'US',
    defaultMediaType: 'movie',
    genreConfigs: [
      { id: 18, name: 'Essential Drama', mediaType: 'movie' },
      { id: 80, name: 'Film Noir & Crime', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  'tubi-tv': {
    id: 'tubi-tv',
    name: 'Tubi TV',
    shortName: 'Tubi TV',
    category: 'ott',
    tagline: 'Deep Cult Favorites, Free Blockbusters & Genre Gems',
    description: 'Thousands of fan-favorite action movies, horror cult hits, classic series, and crowd-pleasing comedies.',
    accentColor: '#f97316',
    badgeColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    gradient: 'from-orange-950/70 via-purple-950/40 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg',
    tmdbWatchProviderId: 73,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Action Favorites', mediaType: 'movie' },
      { id: 27, name: 'Cult Horror', mediaType: 'movie' },
      { id: 35, name: 'Comedy Classics', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  'pluto-tv': {
    id: 'pluto-tv',
    name: 'Pluto TV',
    shortName: 'Pluto TV',
    category: 'ott',
    tagline: 'Timeless Cinema, Cult Series & Free On-Demand Channels',
    description: 'Stream Paramount classics, sci-fi icons, detective dramas, and comedy staples on demand.',
    accentColor: '#facc15',
    badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    gradient: 'from-amber-950/60 via-zinc-900/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg',
    tmdbWatchProviderId: 300,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 28, name: 'Action & Westerns', mediaType: 'movie' },
      { id: 18, name: 'Drama Classics', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'discovery-plus': {
    id: 'discovery-plus',
    name: 'Discovery+',
    shortName: 'Discovery+',
    category: 'ott',
    tagline: 'Real-World Exploration, True Crime, Nature & Unscripted Favorites',
    description: 'Home of Planet Earth, Shark Week, TLC, HGTV, Investigation Discovery, and epic natural history series.',
    accentColor: '#0284c7',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    gradient: 'from-sky-950/70 via-blue-950/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg',
    tmdbWatchProviderId: 520,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 99, name: 'Nature & Science Docs', mediaType: 'tv' },
      { id: 10764, name: 'Unscripted & Reality', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'crave': {
    id: 'crave',
    name: 'Crave',
    shortName: 'Crave',
    category: 'ott',
    tagline: 'Canada’s Home for HBO, Max Originals, Letterkenny & Cinema',
    description: 'Stream prestige HBO series, Crave Originals like Shoresy and Letterkenny, and major theatrical hits.',
    accentColor: '#2563eb',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/70 via-indigo-950/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    tmdbWatchProviderId: 230,
    watchRegion: 'CA',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 18, name: 'Crave Drama & HBO', mediaType: 'tv' },
      { id: 35, name: 'Canadian Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'curiosity-stream': {
    id: 'curiosity-stream',
    name: 'Curiosity Stream',
    shortName: 'Curiosity',
    category: 'ott',
    tagline: 'Award-Winning Science, History, Space & Nature Documentaries',
    description: 'Deep-dive factual filmmaking covering cosmos exploration, ancient history, wildlife, and technology.',
    accentColor: '#f59e0b',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    gradient: 'from-amber-950/60 via-stone-900/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
    tmdbWatchProviderId: 190,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 99, name: 'Science & Space Docs', mediaType: 'movie' },
      { id: 36, name: 'Historical Docs', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'hayu': {
    id: 'hayu',
    name: 'Hayu',
    shortName: 'Hayu',
    category: 'ott',
    tagline: 'All-Reality Television — Bravo Hits, Pop Culture & Docu-Soaps',
    description: 'The home of reality franchises including Real Housewives, Vanderpump Rules, Below Deck, and Top Chef.',
    accentColor: '#ec4899',
    badgeColor: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
    gradient: 'from-pink-950/70 via-purple-950/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
    tmdbWatchProviderId: 223,
    watchRegion: 'CA',
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 10764, name: 'Popular Reality Series', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  'magellan': {
    id: 'magellan',
    name: 'MagellanTV',
    shortName: 'Magellan',
    category: 'ott',
    tagline: 'Ad-Free Documentary Cinema — History, True Crime, Nature & Space',
    description: 'In-depth factual collections curated by filmmakers exploring ancient mysteries, science, and war history.',
    accentColor: '#06b6d4',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    gradient: 'from-cyan-950/70 via-slate-900/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
    tmdbWatchProviderId: 551,
    watchRegion: 'US',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 99, name: 'Feature Documentaries', mediaType: 'movie' }
    ],
    fallbackItems: []
  },

  // ==========================================
  // 4. ANIME STUDIOS
  // ==========================================
  'mappa': {
    id: 'mappa',
    name: 'MAPPA',
    shortName: 'MAPPA',
    category: 'anime-studio',
    tagline: 'Visceral Modern Shonen & High-Octane Japanese Animation',
    description: 'Creators of Jujutsu Kaisen, Chainsaw Man, Attack on Titan: The Final Season, Vinland Saga Season 2, and Hell’s Paradise.',
    accentColor: '#ef4444',
    badgeColor: 'bg-red-500/20 text-red-400 border-red-500/30',
    gradient: 'from-red-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    tmdbCompanyId: 21444,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Action Anime', mediaType: 'tv' },
      { id: 10765, name: 'Fantasy & Supernatural', mediaType: 'tv' },
      { id: 18, name: 'Drama Anime', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'ufotable': {
    id: 'ufotable',
    name: 'ufotable',
    shortName: 'ufotable',
    category: 'anime-studio',
    tagline: 'Industry-Defining Visual Effects & Sakuga Spectacle',
    description: 'Renowned for Demon Slayer: Kimetsu no Yaiba, Fate/Zero, Fate/stay night: Unlimited Blade Works, and The Garden of Sinners.',
    accentColor: '#f59e0b',
    badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    gradient: 'from-amber-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/nTvM4mhqNlHIvUkI1gVnW6XP7GG.jpg',
    tmdbCompanyId: 5887,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Action Anime', mediaType: 'tv' },
      { id: 10765, name: 'Fantasy Anime', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'madhouse': {
    id: 'madhouse',
    name: 'Madhouse',
    shortName: 'Madhouse',
    category: 'anime-studio',
    tagline: 'Masterpieces of Prestige Anime & Timeless Cinema',
    description: 'Home of Frieren: Beyond Journey’s End, Hunter x Hunter, Death Note, One-Punch Man, Monster, and Satoshi Kon films.',
    accentColor: '#38bdf8',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    gradient: 'from-sky-950/70 via-slate-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/dqZENchTd7lp5zht7BdlqM7RBhD.jpg',
    tmdbCompanyId: 3464,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10765, name: 'Fantasy & Adventure', mediaType: 'tv' },
      { id: 10759, name: 'Action Anime', mediaType: 'tv' },
      { id: 18, name: 'Drama & Thriller', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'kyoto-animation': {
    id: 'kyoto-animation',
    name: 'Kyoto Animation',
    shortName: 'KyoAni',
    category: 'anime-studio',
    tagline: 'Luminous Character Acting & Emotional Masterworks',
    description: 'Creators of Violet Evergarden, A Silent Voice, Clannad, Sound! Euphonium, Hyouka, and Nichijou.',
    accentColor: '#60a5fa',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/70 via-indigo-950/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/q2E18ybZg0KkpR8nBOH6kiG715k.jpg',
    tmdbCompanyId: 5438,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 18, name: 'Drama Anime', mediaType: 'tv' },
      { id: 35, name: 'Comedy & Slice of Life', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'wit-studio': {
    id: 'wit-studio',
    name: 'WIT STUDIO',
    shortName: 'Wit Studio',
    category: 'anime-studio',
    tagline: 'Kinetic Sakuga, Epic Fantasy & Bold Originals',
    description: 'Known for Attack on Titan (S1–S3), Spy x Family, Vinland Saga (S1), Ranking of Kings, and Vivy: Fluorite Eye’s Song.',
    accentColor: '#a78bfa',
    badgeColor: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
    gradient: 'from-violet-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/mDFJg3LC3Dqb67AZ52x3Z0jU0uB.jpg',
    tmdbCompanyId: 31058,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Action & Adventure', mediaType: 'tv' },
      { id: 10765, name: 'Fantasy Anime', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'bones': {
    id: 'bones',
    name: 'Studio Bones',
    shortName: 'Bones',
    category: 'anime-studio',
    tagline: 'Fluid Action Choreography & Beloved Shonen Epics',
    description: 'Home of Fullmetal Alchemist: Brotherhood, Mob Psycho 100, My Hero Academia, Bungo Stray Dogs, and Cowboy Bebop: The Movie.',
    accentColor: '#facc15',
    badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    gradient: 'from-yellow-950/60 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/A6tMQAo6t6eRFCPhsrShmxZLqFB.jpg',
    tmdbCompanyId: 2849,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Action Anime', mediaType: 'tv' },
      { id: 35, name: 'Comedy & Supernatural', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'a1-pictures': {
    id: 'a1-pictures',
    name: 'A-1 Pictures',
    shortName: 'A-1 Pictures',
    category: 'anime-studio',
    tagline: 'Blockbuster Anime Series & Global Simulcast Hits',
    description: 'Producers of Solo Leveling, Kaguya-sama: Love Is War, Sword Art Online, 86 Eighty-Six, Lycoris Recoil, and Your Lie in April.',
    accentColor: '#22d3ee',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    gradient: 'from-cyan-950/70 via-slate-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/2OMB0ynKlyIenMJWI2Dy9IWT4c.jpg',
    tmdbCompanyId: 13113,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Action Anime', mediaType: 'tv' },
      { id: 35, name: 'Romance & Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'cloverworks': {
    id: 'cloverworks',
    name: 'CloverWorks',
    shortName: 'CloverWorks',
    category: 'anime-studio',
    tagline: 'Expressive Storytelling & Contemporary Anime Gems',
    description: 'Creators of Bocchi the Rock!, Spy x Family, Horimiya, My Dress-Up Darling, and Rascal Does Not Dream of Bunny Girl Senpai.',
    accentColor: '#34d399',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    gradient: 'from-emerald-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/2OMB0ynKlyIenMJWI2Dy9IWT4c.jpg',
    tmdbCompanyId: 121589,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 35, name: 'Comedy & Slice of Life', mediaType: 'tv' },
      { id: 18, name: 'Drama & Romance', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'toei-animation': {
    id: 'toei-animation',
    name: 'Toei Animation',
    shortName: 'Toei Animation',
    category: 'anime-studio',
    tagline: 'The Legendary Pillar of Global Anime Franchises',
    description: 'Home of One Piece, Dragon Ball Z, Sailor Moon, Digimon, Slam Dunk, and decades of iconic Japanese animation.',
    accentColor: '#fb923c',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
    gradient: 'from-orange-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/2rmK7mnchw9Xr3XdiTFSxTTLXqv.jpg',
    tmdbCompanyId: 5542,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Shonen Adventure', mediaType: 'tv' },
      { id: 28, name: 'Theatrical Anime Action', mediaType: 'movie' }
    ],
    fallbackItems: []
  },
  'production-ig': {
    id: 'production-ig',
    name: 'Production I.G',
    shortName: 'Production I.G',
    category: 'anime-studio',
    tagline: 'Cyberpunk Visionaries & High-Energy Sports Drama',
    description: 'Creators of Haikyu!!, Ghost in the Shell, Psycho-Pass, Kaiju No. 8, and Heavenly Delusion.',
    accentColor: '#94a3b8',
    badgeColor: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
    gradient: 'from-slate-900/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/mDFJg3LC3Dqb67AZ52x3Z0jU0uB.jpg',
    tmdbCompanyId: 529,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10765, name: 'Sci-Fi & Cyberpunk', mediaType: 'tv' },
      { id: 10759, name: 'Action & Sports', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'studio-pierrot': {
    id: 'studio-pierrot',
    name: 'Studio Pierrot',
    shortName: 'Pierrot',
    category: 'anime-studio',
    tagline: 'Iconic Shonen Titans & Martial Arts Legends',
    description: 'Producers of Bleach, Naruto, Naruto Shippuden, Black Clover, Yu Yu Hakusho, and Tokyo Ghoul.',
    accentColor: '#f43f5e',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    gradient: 'from-rose-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/q2E18ybZg0KkpR8nBOH6kiG715k.jpg',
    tmdbCompanyId: 3234,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Shonen Action', mediaType: 'tv' },
      { id: 10765, name: 'Supernatural & Fantasy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'trigger': {
    id: 'trigger',
    name: 'Studio TRIGGER',
    shortName: 'TRIGGER',
    category: 'anime-studio',
    tagline: 'Unbridled Kinetic Energy & Stylistic Audacity',
    description: 'Creators of Cyberpunk: Edgerunners, Delicious in Dungeon, Kill la Kill, Promare, and Little Witch Academia.',
    accentColor: '#e879f9',
    badgeColor: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30',
    gradient: 'from-fuchsia-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    tmdbCompanyId: 50909,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Action Anime', mediaType: 'tv' },
      { id: 10765, name: 'Sci-Fi & Fantasy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'science-saru': {
    id: 'science-saru',
    name: 'Science SARU',
    shortName: 'Science SARU',
    category: 'anime-studio',
    tagline: 'Avant-Garde Motion & Inventive Visual Craft',
    description: 'Home of DAN DA DAN, Devilman Crybaby, Keep Your Hands Off Eizouken!, Scott Pilgrim Takes Off, and Ping Pong.',
    accentColor: '#facc15',
    badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    gradient: 'from-amber-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    tmdbCompanyId: 91520,
    defaultMediaType: 'both',
    isAnimeOnly: true,
    genreConfigs: [
      { id: 10759, name: 'Action & Supernatural', mediaType: 'tv' },
      { id: 35, name: 'Comedy & Experimental', mediaType: 'tv' }
    ],
    fallbackItems: []
  },

  // ==========================================
  // 5. K-DRAMA STUDIOS
  // ==========================================
  'studio-dragon': {
    id: 'studio-dragon',
    name: 'Studio Dragon',
    shortName: 'Studio Dragon',
    category: 'kdrama-studio',
    tagline: 'Asia’s Premier Prestige K-Drama Production Powerhouse',
    description: 'Creators of Crash Landing on You, Goblin, Queen of Tears, Vincenzo, Sweet Home, The Glory, and Alchemy of Souls.',
    accentColor: '#f59e0b',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    gradient: 'from-amber-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    tmdbCompanyId: 86418,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Prestige Drama', mediaType: 'tv' },
      { id: 35, name: 'Rom-Com & Comedy', mediaType: 'tv' },
      { id: 10765, name: 'Fantasy & Sci-Fi', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'sll-jtbc': {
    id: 'sll-jtbc',
    name: 'SLL / JTBC Studios',
    shortName: 'SLL · JTBC',
    category: 'kdrama-studio',
    tagline: 'Boundary-Pushing Korean Storytelling & Global Hits',
    description: 'Producers of All of Us Are Dead, Itaewon Class, Sky Castle, Reborn Rich, King the Land, and The World of the Married.',
    accentColor: '#38bdf8',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    gradient: 'from-sky-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    tmdbCompanyId: '87344|187996',
    tmdbNetworkId: 885,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'JTBC Drama Hits', mediaType: 'tv' },
      { id: 80, name: 'Crime & Mystery', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'tvn': {
    id: 'tvn',
    name: 'tvN Drama',
    shortName: 'tvN',
    category: 'kdrama-studio',
    tagline: 'Korea’s Iconic Home of Romance, Fantasy & Thrillers',
    description: 'Broadcast home of Reply 1988, Signal, Hospital Playlist, Lovely Runner, Twenty-Five Twenty-One, and Hotel Del Luna.',
    accentColor: '#ef4444',
    badgeColor: 'bg-red-500/20 text-red-300 border-red-500/30',
    gradient: 'from-red-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    tmdbNetworkId: 866,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'tvN Melodrama', mediaType: 'tv' },
      { id: 35, name: 'tvN Rom-Com', mediaType: 'tv' },
      { id: 9648, name: 'Mystery & Thriller', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'cj-enm': {
    id: 'cj-enm',
    name: 'CJ ENM',
    shortName: 'CJ ENM',
    category: 'kdrama-studio',
    tagline: 'Oscar-Winning Korean Cinema & Global Entertainment',
    description: 'Studio behind Parasite, Decision to Leave, Past Lives, The Handmaiden, Memories of Murder, and flagship Korean series.',
    accentColor: '#fb923c',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
    gradient: 'from-orange-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg',
    tmdbCompanyId: '7036|127541',
    defaultMediaType: 'both',
    genreConfigs: [
      { id: 53, name: 'Korean Thrillers', mediaType: 'movie' },
      { id: 18, name: 'Acclaimed Drama', mediaType: 'movie' }
    ],
    fallbackItems: []
  },
  'sbs': {
    id: 'sbs',
    name: 'SBS Drama',
    shortName: 'SBS',
    category: 'kdrama-studio',
    tagline: 'Blockbuster Korean Television & High-Stakes Thrillers',
    description: 'Home of Taxi Driver, Business Proposal, The Penthouse, My Love from the Star, and Vagabond.',
    accentColor: '#2563eb',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    tmdbNetworkId: 156,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 10759, name: 'Action & Revenge', mediaType: 'tv' },
      { id: 18, name: 'SBS Drama', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'mbc': {
    id: 'mbc',
    name: 'MBC Drama',
    shortName: 'MBC',
    category: 'kdrama-studio',
    tagline: 'Classic Historical Epics & Beloved Korean Television',
    description: 'Creators of My Dearest, Big Mouth, W: Two Worlds, Coffee Prince, and Weightlifting Fairy Kim Bok-joo.',
    accentColor: '#a855f7',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    gradient: 'from-purple-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    tmdbNetworkId: 97,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'Historical & Romance', mediaType: 'tv' },
      { id: 35, name: 'MBC Comedy', mediaType: 'tv' }
    ],
    fallbackItems: []
  },
  'kbs': {
    id: 'kbs',
    name: 'KBS Drama',
    shortName: 'KBS',
    category: 'kdrama-studio',
    tagline: 'Iconic Korean Public Broadcast Dramas',
    description: 'Home of Descendants of the Sun, Boys Over Flowers, Healer, When the Camellia Blooms, and Youth of May.',
    accentColor: '#14b8a6',
    badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
    gradient: 'from-teal-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    tmdbNetworkId: 342,
    defaultMediaType: 'tv',
    genreConfigs: [
      { id: 18, name: 'KBS Classics', mediaType: 'tv' },
      { id: 35, name: 'Family & Rom-Com', mediaType: 'tv' }
    ],
    fallbackItems: []
  }
};

export const STUDIOS_LIST = Object.values(BRANDS_REGISTRY).filter(b => b.category === 'studio');
export const NETWORKS_LIST = Object.values(BRANDS_REGISTRY).filter(b => b.category === 'network');
export const OTT_LIST = Object.values(BRANDS_REGISTRY).filter(b => b.category === 'ott');
export const ANIME_STUDIOS_LIST = Object.values(BRANDS_REGISTRY).filter(b => b.category === 'anime-studio');
export const KDRAMA_STUDIOS_LIST = Object.values(BRANDS_REGISTRY).filter(b => b.category === 'kdrama-studio');

const BRAND_ALIASES: Record<string, string> = {
  'hbo': 'max',
  'hbo-max': 'max',
  'skyshowtime': 'sst',
  'paramount-pictures': 'paramount',
  'warner': 'warner-bros',
  'amcplus': 'amc-plus',
  'amc+': 'amc-plus',
  'mgm': 'mgm-plus',
  'mgm+': 'mgm-plus',
  'mgmplus': 'mgm-plus',
  'tubi': 'tubi-tv',
  'pluto': 'pluto-tv',
  'discovery': 'discovery-plus',
  'discovery+': 'discovery-plus',
  'curiosity': 'curiosity-stream',
  'curiositystream': 'curiosity-stream',
  'magellantv': 'magellan',
  'dc-studios': 'dc',
  'blumhouse-productions': 'blumhouse',
  'focus': 'focus-features',
  'searchlight-pictures': 'searchlight',
  'cw': 'the-cw',
  'adultswim': 'adult-swim',
  'cartoonnetwork': 'cartoon-network',
  'paramountnetwork': 'paramount-network',
  'tvland': 'tv-land',
  'tokyomx': 'tokyo-mx',
  'tvtokyo': 'tv-tokyo',
  'sll': 'sll-jtbc',
  'jtbc': 'sll-jtbc'
};

export function resolveBrandDefinition(rawId: string): BrandDefinition | undefined {
  if (!rawId) return undefined;
  const clean = rawId.trim().toLowerCase();
  const canonical = BRAND_ALIASES[clean] || clean;
  return BRANDS_REGISTRY[canonical];
}

