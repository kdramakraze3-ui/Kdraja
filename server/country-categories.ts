import { NormalizedMediaStub } from './types.js';
import { tmdb } from './tmdb.js';
import { mdblist } from './mdblist.js';
import { cinemetaCatalog } from './cinemeta-catalog.js';
import { titleContainsSeason } from './airing-engine.js';
import { contentRegionFilter } from './content-region-filter.js';
import { db } from './db.js';
import { anilistAnime, AniListAnimeBucket } from './anilist-anime.js';

interface CategoryMdbListMapping {
  listId: number;
  sort: 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
  filterGenre?: string;
  primary?: boolean; // When true, query MDBList/Trakt first before TMDB
  minYear?: number;
  minRating?: number;
  sourceLabel?: string;
}

/**
 * Verified live MDBList & Trakt list IDs mapped per country category & rowId.
 * Keeps titles strictly relevant, rated, and accurate per region/row.
 */
const CATEGORY_MDBLIST_MAP: Record<string, Record<string, CategoryMdbListMapping>> = {
  anime: {
    'airing-now': { listId: 88469, sort: 'rank', primary: true, sourceLabel: 'mdblist/trakt-anime' },
    'popular': { listId: 13703, sort: 'imdbvotes', primary: true, sourceLabel: 'mdblist/mal-anime' },
    'top-rated': { listId: 96826, sort: 'rank', primary: true, sourceLabel: 'mdblist/mal-anime' },
    'recent': { listId: 13540, sort: 'released', primary: true, sourceLabel: 'mdblist/mal-anime' },
    'shounen': { listId: 13703, sort: 'imdbvotes', filterGenre: 'action', primary: true, sourceLabel: 'mdblist/mal-anime' },
    'movies': { listId: 88468, sort: 'imdbvotes', primary: true, sourceLabel: 'mdblist/trakt-anime' }
  },
  'k-drama': {
    'popular': { listId: 130775, sort: 'imdbvotes', primary: true, minRating: 6.0, sourceLabel: 'mdblist/kdrama' },
    'top-rated': { listId: 130775, sort: 'imdbrating', primary: true, minRating: 7.5, sourceLabel: 'mdblist/kdrama' },
    'recent': { listId: 130777, sort: 'rank', primary: true, minRating: 5.5, sourceLabel: 'mdblist/kdrama-recent' },
    'modern-romance': { listId: 130775, sort: 'imdbvotes', filterGenre: 'romance', primary: true, minYear: 2015, minRating: 6.0, sourceLabel: 'mdblist/kdrama' },
    'thriller': { listId: 130775, sort: 'imdbvotes', filterGenre: 'thriller', primary: true, minRating: 6.0, sourceLabel: 'mdblist/kdrama' },
    'fantasy': { listId: 130775, sort: 'imdbvotes', filterGenre: 'fantasy', primary: true, minRating: 6.0, sourceLabel: 'mdblist/kdrama' },
    'historical': { listId: 130775, sort: 'imdbvotes', filterGenre: 'history', primary: true, minRating: 6.0, sourceLabel: 'mdblist/kdrama' }
  },
  'c-drama': {
    'popular': { listId: 116152, sort: 'imdbvotes', primary: true, minRating: 6.0, sourceLabel: 'mdblist/cdrama' },
    'top-rated': { listId: 116152, sort: 'imdbrating', primary: false, minRating: 7.2, sourceLabel: 'mdblist/cdrama' },
    'modern-romance': { listId: 116152, sort: 'imdbvotes', filterGenre: 'romance', primary: false, minYear: 2018, minRating: 6.0, sourceLabel: 'mdblist/cdrama' },
    'fantasy': { listId: 116152, sort: 'imdbvotes', filterGenre: 'fantasy', primary: true, minRating: 6.0, sourceLabel: 'mdblist/cdrama' }
  },
  'j-drama': {
    'popular': { listId: 131035, sort: 'imdbvotes', primary: false, minRating: 6.0, sourceLabel: 'mdblist/jdrama' },
    'top-rated': { listId: 131035, sort: 'imdbrating', primary: false, minRating: 7.2, sourceLabel: 'mdblist/jdrama' }
  },
  'asian-drama': {
    'kdrama-spotlight': { listId: 130775, sort: 'imdbvotes', primary: true, minRating: 6.0, sourceLabel: 'mdblist/kdrama' },
    'cdrama-spotlight': { listId: 116152, sort: 'imdbvotes', primary: true, minRating: 6.0, sourceLabel: 'mdblist/cdrama' },
    'top-rated': { listId: 74562, sort: 'imdbrating', primary: true, minRating: 7.5, sourceLabel: 'mdblist/asian-top' }
  },
  british: {
    'popular-series': { listId: 3087, sort: 'imdbvotes', primary: false, sourceLabel: 'mdblist/uk-tv' },
    'top-rated-series': { listId: 3087, sort: 'imdbrating', primary: false, sourceLabel: 'mdblist/uk-tv' },
    'popular-movies': { listId: 3091, sort: 'imdbvotes', primary: false, sourceLabel: 'mdblist/uk-film' }
  },
  american: {
    'popular-movies': { listId: 87667, sort: 'rank', primary: false, sourceLabel: 'mdblist/popular' },
    'popular-series': { listId: 88434, sort: 'rank', primary: false, sourceLabel: 'mdblist/popular' },
    'top-rated-series': { listId: 101882, sort: 'imdbrating', primary: false, sourceLabel: 'mdblist/top-shows' },
    'recent-movies': { listId: 86934, sort: 'released', primary: false, sourceLabel: 'mdblist/recent' }
  }
};

const NON_DRAMA_LIVE_ACTION_BLOCKLIST = /\b(?:kamen rider|amazon riders|super sentai|sentai|ultraman|precure|power rangers|garo|world wonder ring stardom|pili|kbs drama special|mbc bests? theater|filthy frank)\b/i;
const PERIOD_COSTUME_TITLE_BLOCKLIST = /\b(?:dynasty|empress|emperor|imperial|concubine|palace|prince regent|crown prince|ming|qing|tang dynasty|joseon|sageuk|kingdom|joy of life|ever night|ming lan)\b/i;

export interface CountryCategoryRowSpec {
  id: string;
  title: string;
  mediaType: 'movie' | 'tv';
  rowKind: 'airing' | 'popular' | 'top' | 'recent' | 'genre' | 'movies';
  genreName?: string;
  tmdbGenreId?: number;
  tmdbTvGenres?: string;
  tmdbKeywords?: string;
  minYear?: number;
  subOriginCountries?: string[];
  subLanguages?: string[];
}

export interface CountryCategoryConfig {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  originCountries: string[];
  languages: string[];
  networks: string[];
  accentColor: string;
  badgeColor: string;
  gradient: string;
  backdropUrl: string;
  iconName: string;
  rows: CountryCategoryRowSpec[];
}

export const COUNTRY_CATEGORIES_REGISTRY: Record<string, CountryCategoryConfig> = {
  'asian-drama': {
    id: 'asian-drama',
    name: 'Asian Drama & Cinema Hub',
    shortName: 'Asian Drama',
    tagline: 'K-Drama, J-Drama, C-Drama & Thai Lakorn — Prestige Series, Xianxia Epics, Thrillers & Rom-Coms',
    description: 'Complete pan-Asian television and cinema directory spanning Korean, Japanese live-action, Chinese Xianxia/Wuxia, and Thai productions.',
    originCountries: ['KR', 'JP', 'CN', 'TH', 'TW', 'HK'],
    languages: ['ko', 'ja', 'zh', 'th'],
    networks: ['tvN', 'JTBC', 'SBS', 'Fuji TV', 'TBS', 'NHK', 'iQIYI', 'Tencent Video', 'Youku', 'GMMTV', 'Channel 3', 'Netflix', 'Prime Video', 'Viki'],
    accentColor: '#f43f5e',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    gradient: 'from-rose-950/70 via-amber-950/50 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    iconName: 'Flame',
    rows: [
      { id: 'airing-now', title: 'Airing Now & Pan-Asian Simulcasts', mediaType: 'tv', rowKind: 'airing' },
      { id: 'kdrama-spotlight', title: 'K-Drama Spotlight (Korean Series)', mediaType: 'tv', rowKind: 'popular', subOriginCountries: ['KR'], subLanguages: ['ko'] },
      { id: 'jdrama-spotlight', title: 'J-Drama Spotlight (Japanese Live Action)', mediaType: 'tv', rowKind: 'popular', subOriginCountries: ['JP'], subLanguages: ['ja'] },
      { id: 'cdrama-spotlight', title: 'C-Drama & Xianxia Spotlight (Chinese Series)', mediaType: 'tv', rowKind: 'popular', subOriginCountries: ['CN', 'HK', 'TW'], subLanguages: ['zh'] },
      { id: 'thaidrama-spotlight', title: 'Thai Drama & Lakorn Spotlight', mediaType: 'tv', rowKind: 'popular', subOriginCountries: ['TH'], subLanguages: ['th'] },
      { id: 'top-rated', title: 'Top Rated Asian Dramas', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent', title: 'Most Recent Asian Releases', mediaType: 'tv', rowKind: 'recent' },
      { id: 'modern-romance', title: 'Modern Romance & Urban Love Stories', mediaType: 'tv', rowKind: 'genre', genreName: 'Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718', minYear: 2016 },
      { id: 'historical-romance', title: 'Historical & Costume Romance', mediaType: 'tv', rowKind: 'genre', genreName: 'Historical Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718,15060|207928|267996|192727|223438' },
      { id: 'thriller', title: 'Crime, Suspense & Thriller', mediaType: 'tv', rowKind: 'genre', genreName: 'Thriller', tmdbTvGenres: '80|9648', minYear: 2010 },
      { id: 'fantasy', title: 'Fantasy, Xianxia & Supernatural', mediaType: 'tv', rowKind: 'genre', genreName: 'Fantasy', tmdbTvGenres: '10765', minYear: 2012 },
      { id: 'movies', title: 'Acclaimed Asian Feature Films', mediaType: 'movie', rowKind: 'movies' }
    ]
  },

  'k-drama': {
    id: 'k-drama',
    name: 'Korean Drama & Cinema',
    shortName: 'K-Drama',
    tagline: 'Prestige Korean Storytelling, Rom-Coms, Historical Sageuk & Global Sensation Series',
    description: 'Home of Crash Landing on You, Queen of Tears, Vincenzo, Goblin, Sweet Home, Marry My Husband, and world-class Korean drama productions.',
    originCountries: ['KR'],
    languages: ['ko'],
    networks: ['tvN', 'JTBC', 'SBS', 'KBS2', 'MBC', 'ENA', 'OCN', 'Channel A', 'TV Chosun', 'MBN', 'Netflix', 'Disney+', 'Prime Video', 'Apple TV+', 'Viki'],
    accentColor: '#f43f5e',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    gradient: 'from-rose-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
    iconName: 'Flame',
    rows: [
      { id: 'airing-now', title: 'Airing Now & Simulcasts', mediaType: 'tv', rowKind: 'airing' },
      { id: 'popular', title: 'Popular K-Dramas', mediaType: 'tv', rowKind: 'popular' },
      { id: 'top-rated', title: 'Top Rated K-Dramas', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent', title: 'Most Recent K-Dramas', mediaType: 'tv', rowKind: 'recent' },
      { id: 'modern-romance', title: 'Modern Romance & Melodrama', mediaType: 'tv', rowKind: 'genre', genreName: 'Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718', minYear: 2015 },
      { id: 'historical-romance', title: 'Historical (Sageuk) Romance', mediaType: 'tv', rowKind: 'genre', genreName: 'Historical Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718,15060|207928|267996|192727|223438' },
      { id: 'thriller', title: 'Thriller, Crime & Revenge', mediaType: 'tv', rowKind: 'genre', genreName: 'Thriller', tmdbTvGenres: '80|9648', minYear: 2012 },
      { id: 'fantasy', title: 'Fantasy & Supernatural', mediaType: 'tv', rowKind: 'genre', genreName: 'Fantasy', tmdbTvGenres: '10765', minYear: 2012 },
      { id: 'historical', title: 'Historical (Sageuk)', mediaType: 'tv', rowKind: 'genre', genreName: 'History', tmdbTvGenres: '18', tmdbKeywords: '15060|207928|267996|192727|223438' },
      { id: 'movies', title: 'Korean Feature Films', mediaType: 'movie', rowKind: 'movies' }
    ]
  },

  'anime': {
    id: 'anime',
    name: 'Anime',
    shortName: 'Anime',
    tagline: 'Iconic Japanese Animation, Shonen Battles, Seasonal Simulcasts & Masterpiece Films',
    description: 'Home of Jujutsu Kaisen, Demon Slayer, Attack on Titan, One Piece, Studio Ghibli films, and the latest Tokyo simulcasts.',
    originCountries: ['JP'],
    languages: ['ja'],
    networks: ['Tokyo MX', 'TV Tokyo', 'Fuji TV', 'MBS', 'TBS', 'AT-X', 'Crunchyroll'],
    accentColor: '#f97316',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
    gradient: 'from-orange-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/2rmK7mnchw9Xr3XdiTFSxTTLXqv.jpg',
    iconName: 'Flame',
    rows: [
      { id: 'airing-now', title: 'Airing Now (Simulcasts)', mediaType: 'tv', rowKind: 'airing' },
      { id: 'popular', title: 'Popular Anime Series', mediaType: 'tv', rowKind: 'popular' },
      { id: 'top-rated', title: 'Top Rated Anime', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent', title: 'Most Recent Anime', mediaType: 'tv', rowKind: 'recent' },
      { id: 'shounen', title: 'Shounen & Action', mediaType: 'tv', rowKind: 'genre', genreName: 'Action', tmdbGenreId: 10759 },
      { id: 'movies', title: 'Anime Theatrical Movies', mediaType: 'movie', rowKind: 'movies' }
    ]
  },

  'c-drama': {
    id: 'c-drama',
    name: 'Chinese Drama & Xianxia',
    shortName: 'C-Drama',
    tagline: 'Epic Xianxia, Wuxia Martial Epics, Historical Dynasties & Modern Romance',
    description: 'Flagship series from iQIYI, Tencent Video, Youku, and Mango TV.',
    originCountries: ['CN', 'HK', 'TW'],
    languages: ['zh'],
    networks: ['iQIYI', 'Tencent Video', 'Youku', 'Mango TV', 'Hunan TV', 'Zhejiang TV'],
    accentColor: '#eab308',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    gradient: 'from-amber-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    iconName: 'Sparkles',
    rows: [
      { id: 'airing-now', title: 'Currently Airing C-Dramas', mediaType: 'tv', rowKind: 'airing' },
      { id: 'popular', title: 'Popular C-Dramas', mediaType: 'tv', rowKind: 'popular' },
      { id: 'top-rated', title: 'Top Rated C-Dramas', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent', title: 'Most Recent C-Dramas', mediaType: 'tv', rowKind: 'recent' },
      { id: 'modern-romance', title: 'Modern Romance & Urban Love Stories', mediaType: 'tv', rowKind: 'genre', genreName: 'Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718', minYear: 2018 },
      { id: 'historical-romance', title: 'Historical & Costume Romance', mediaType: 'tv', rowKind: 'genre', genreName: 'Historical Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718,207928|267996|15060|223438', minYear: 2018 },
      { id: 'fantasy', title: 'Xianxia, Wuxia & Fantasy Epics', mediaType: 'tv', rowKind: 'genre', genreName: 'Fantasy', tmdbTvGenres: '10765', minYear: 2015 },
      { id: 'thriller', title: 'Suspense & Thriller', mediaType: 'tv', rowKind: 'genre', genreName: 'Thriller', tmdbTvGenres: '80|9648', minYear: 2012 },
      { id: 'historical', title: 'Dynasty Historical & Costume', mediaType: 'tv', rowKind: 'genre', genreName: 'History', tmdbTvGenres: '18', tmdbKeywords: '223438|192727|15060', minYear: 2012 },
      { id: 'movies', title: 'Chinese Feature Movies', mediaType: 'movie', rowKind: 'movies' }
    ]
  },

  'thai-drama': {
    id: 'thai-drama',
    name: 'Thai Drama & Lakorn',
    shortName: 'Thai Drama',
    tagline: 'Vibrant Thai Television, Romance, Supernatural Thrillers & Modern BL',
    description: 'Leading productions from GMMTV, Channel 3, One31, and Channel 7.',
    originCountries: ['TH'],
    languages: ['th'],
    networks: ['GMM 25', 'Channel 3', 'One31', 'Channel 7', 'GMMTV'],
    accentColor: '#10b981',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    gradient: 'from-emerald-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    iconName: 'Tv',
    rows: [
      { id: 'airing-now', title: 'Currently Airing Thai Dramas', mediaType: 'tv', rowKind: 'airing' },
      { id: 'popular', title: 'Popular Thai Dramas', mediaType: 'tv', rowKind: 'popular' },
      { id: 'top-rated', title: 'Top Rated Thai Dramas', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent', title: 'Most Recent Thai Shows', mediaType: 'tv', rowKind: 'recent' },
      { id: 'romance', title: 'Romance, Youth & Modern Lakorn', mediaType: 'tv', rowKind: 'genre', genreName: 'Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718', minYear: 2015 },
      { id: 'fantasy', title: 'Fantasy & Supernatural Lakorn', mediaType: 'tv', rowKind: 'genre', genreName: 'Fantasy', tmdbTvGenres: '10765', minYear: 2015 },
      { id: 'thriller', title: 'Supernatural, Suspense & Revenge', mediaType: 'tv', rowKind: 'genre', genreName: 'Thriller', tmdbTvGenres: '80|9648', minYear: 2014 },
      { id: 'historical', title: 'Historical & Period Lakorn', mediaType: 'tv', rowKind: 'genre', genreName: 'History', tmdbTvGenres: '18', tmdbKeywords: '15060|207928|210024|192727|223438|267996' },
      { id: 'movies', title: 'Thai Cinema & Horror Hits', mediaType: 'movie', rowKind: 'movies' }
    ]
  },

  'j-drama': {
    id: 'j-drama',
    name: 'Japanese Drama (Live Action)',
    shortName: 'J-Drama',
    tagline: 'Intimate Japanese Live Action, Mystery, Asadora & Workplace Stories',
    description: 'Renowned series from Fuji TV, TBS, NTV, TV Asahi, WOWOW, Netflix Japan, and Prime Video.',
    originCountries: ['JP'],
    languages: ['ja'],
    networks: ['Fuji TV', 'TBS', 'NTV', 'TV Asahi', 'WOWOW', 'NHK'],
    accentColor: '#38bdf8',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    gradient: 'from-sky-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/gmECX1DvF9vgFM3P5Vwhq6xYlB9.jpg',
    iconName: 'Tv',
    rows: [
      { id: 'airing-now', title: 'Currently Airing J-Dramas', mediaType: 'tv', rowKind: 'airing' },
      { id: 'popular', title: 'Popular J-Dramas', mediaType: 'tv', rowKind: 'popular' },
      { id: 'top-rated', title: 'Top Rated J-Dramas', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent', title: 'Most Recent J-Dramas', mediaType: 'tv', rowKind: 'recent' },
      { id: 'romance', title: 'Japanese Romance & Slice of Life', mediaType: 'tv', rowKind: 'genre', genreName: 'Romance', tmdbTvGenres: '18', tmdbKeywords: '9840|158718', minYear: 2010 },
      { id: 'thriller', title: 'Suspense & Thriller', mediaType: 'tv', rowKind: 'genre', genreName: 'Thriller', tmdbTvGenres: '80|9648', minYear: 2010 },
      { id: 'movies', title: 'Japanese Live Action Movies', mediaType: 'movie', rowKind: 'movies' }
    ]
  },

  'indian': {
    id: 'indian',
    name: 'Indian Cinema & Regional Web Series',
    shortName: 'Indian',
    tagline: 'Bollywood, Tollywood, Kollywood, Mollywood & Premier Hindi Originals',
    description: 'Spanning blockbuster Hindi, Tamil, Telugu, Malayalam, and Marathi cinematic spectacles and series.',
    originCountries: ['IN'],
    languages: ['hi', 'ta', 'te', 'mr', 'ml', 'kn', 'bn'],
    networks: ['SonyLIV', 'ZEE5', 'JioCinema', 'Hotstar', 'Amazon Prime Video', 'Netflix'],
    accentColor: '#f59e0b',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    gradient: 'from-amber-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg',
    iconName: 'Flame',
    rows: [
      { id: 'popular-movies', title: 'Popular Indian Movies', mediaType: 'movie', rowKind: 'popular' },
      { id: 'top-rated-movies', title: 'Top Rated Indian Cinema', mediaType: 'movie', rowKind: 'top' },
      { id: 'popular-series', title: 'Popular Indian Web Series', mediaType: 'tv', rowKind: 'popular' },
      { id: 'recent-series', title: 'Recent Indian Shows', mediaType: 'tv', rowKind: 'recent' }
    ]
  },

  'british': {
    id: 'british',
    name: 'British Television & Cinema',
    shortName: 'British',
    tagline: 'Prestige UK Crime, Period Dramas, Quirky Comedies & BBC Documentaries',
    description: 'Home of Sherlock, Peaky Blinders, Doctor Who, Fleabag, The Crown, and classic British cinema.',
    originCountries: ['GB'],
    languages: ['en'],
    networks: ['BBC One', 'BBC Two', 'ITV', 'Channel 4', 'Sky Atlantic', 'Sky Max'],
    accentColor: '#0ea5e9',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    gradient: 'from-sky-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/vN0A2A1mJ7v4Q0n7v8k1m9.jpg',
    iconName: 'Globe',
    rows: [
      { id: 'popular-series', title: 'Popular British Series', mediaType: 'tv', rowKind: 'popular' },
      { id: 'top-rated-series', title: 'Top Rated British TV', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent-series', title: 'Recent UK Television', mediaType: 'tv', rowKind: 'recent' },
      { id: 'popular-movies', title: 'Acclaimed British Movies', mediaType: 'movie', rowKind: 'movies' }
    ]
  },

  'american': {
    id: 'american',
    name: 'American Television & Hollywood Cinema',
    shortName: 'American',
    tagline: 'Hollywood Blockbusters, Prestige HBO Dramas & Primetime Franchises',
    description: 'Leading television and blockbuster cinema produced in the United States.',
    originCountries: ['US'],
    languages: ['en'],
    networks: ['HBO', 'Showtime', 'FX', 'AMC', 'CBS', 'NBC', 'ABC'],
    accentColor: '#3b82f6',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    gradient: 'from-blue-950/70 via-zinc-950/60 to-black',
    backdropUrl: 'https://image.tmdb.org/t/p/original/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    iconName: 'Film',
    rows: [
      { id: 'popular-movies', title: 'Popular Hollywood Movies', mediaType: 'movie', rowKind: 'popular' },
      { id: 'popular-series', title: 'Popular American Series', mediaType: 'tv', rowKind: 'popular' },
      { id: 'top-rated-series', title: 'Top Rated US Series', mediaType: 'tv', rowKind: 'top' },
      { id: 'recent-movies', title: 'Recent US Movie Releases', mediaType: 'movie', rowKind: 'recent' }
    ]
  }
};

class CountryCategoriesService {
  getCategory(id: string): CountryCategoryConfig | undefined {
    if (!id) return undefined;
    const clean = id.trim().toLowerCase();
    return COUNTRY_CATEGORIES_REGISTRY[clean];
  }

  isCategoryAllowed(categoryId: string, allowedCountries?: string[]): boolean {
    const cat = this.getCategory(categoryId);
    if (!cat) return false;
    if (!allowedCountries || allowedCountries.length === 0) return true;
    const allowedSet = new Set(allowedCountries.map(c => c.toUpperCase()));
    return cat.originCountries.some(c => allowedSet.has(c.toUpperCase()));
  }

  private async fetchFromMdbListMapping(
    category: CountryCategoryConfig,
    spec: CountryCategoryRowSpec,
    mapping: CategoryMdbListMapping,
    page: number,
    forceRefresh: boolean
  ): Promise<{ items: NormalizedMediaStub[]; source: string; url: string }> {
    const offset = Math.max(0, (page - 1) * 20);
    const effectiveCountries = spec.subOriginCountries?.length ? spec.subOriginCountries : category.originCountries;
    const effectiveLanguages = spec.subLanguages?.length ? spec.subLanguages : category.languages;
    const strictRegional = ['anime', 'k-drama', 'j-drama', 'c-drama', 'thai-drama', 'asian-drama', 'indian'].includes(category.id);
    const allowedLangs = new Set(effectiveLanguages.map(l => l.toLowerCase()));
    const allowedCountries = new Set(effectiveCountries.map(c => c.toUpperCase()));

    const res = await mdblist.fetchFilteredListItems({
      listId: mapping.listId,
      mediaType: spec.mediaType,
      filterGenre: mapping.filterGenre,
      sort: mapping.sort,
      order: 'asc',
      limit: strictRegional ? 44 : 28,
      offset,
      minYear: mapping.minYear,
      minRating: mapping.minRating,
      excludeUnreleased: true,
      forceRefresh
    });

    const primaryCountry = effectiveCountries[0] || category.originCountries[0];
    const primaryLang = effectiveLanguages[0] || category.languages[0];
    const currentYear = new Date().getFullYear();
    const rejectAnimation = ['j-drama', 'k-drama', 'c-drama', 'thai-drama', 'asian-drama'].includes(category.id);

    const cleanItems = res.items
      .filter(item => {
        if (titleContainsSeason(item.title)) return false;
        if (item.year && item.year > currentYear) return false;
        if (spec.id === 'modern-romance' && PERIOD_COSTUME_TITLE_BLOCKLIST.test(item.title)) return false;
        if (rejectAnimation) {
          if (NON_DRAMA_LIVE_ACTION_BLOCKLIST.test(item.title)) return false;
          if (Array.isArray(item.genres)) {
            const lowerGenres = item.genres.map(g => g.toLowerCase());
            if (lowerGenres.includes('animation') || lowerGenres.includes('anime')) return false;
            if (spec.id === 'modern-romance' && (lowerGenres.includes('history') || lowerGenres.includes('action') || lowerGenres.includes('fantasy'))) return false;
          }
        }
        if (strictRegional) {
          const lang = (item.originalLanguage || '').trim().toLowerCase();
          const ctry = (item.country || '').trim().toUpperCase();
          if (lang && !allowedLangs.has(lang)) return false;
          if (ctry && !allowedCountries.has(ctry)) return false;
          if (category.id === 'anime' && !lang && !ctry) return false;
        }
        return true;
      })
      .map(item => ({
        ...item,
        airingNow: spec.rowKind === 'airing' ? true : item.airingNow,
        country: item.country || primaryCountry,
        originalLanguage: item.originalLanguage || primaryLang
      }))
      .slice(0, 20);

    return {
      items: cleanItems,
      source: mapping.sourceLabel || 'mdblist',
      url: res.sourceUrl
    };
  }

  async fetchCategoryRow(
    category: CountryCategoryConfig,
    spec: CountryCategoryRowSpec,
    forceRefresh = false,
    page = 1
  ): Promise<{ items: NormalizedMediaStub[]; source: string; url: string }> {
    const today = new Date().toISOString().split('T')[0];
    const isTv = spec.mediaType === 'tv';
    const effectiveCountries = spec.subOriginCountries?.length ? spec.subOriginCountries : category.originCountries;
    const effectiveLanguages = spec.subLanguages?.length ? spec.subLanguages : category.languages;
    const primaryCountry = effectiveCountries[0] || 'KR';
    const primaryLang = effectiveLanguages[0] || 'ko';
    const mdbMapping = CATEGORY_MDBLIST_MAP[category.id]?.[spec.id];
    const isLiveActionAsian = ['k-drama', 'j-drama', 'c-drama', 'thai-drama', 'asian-drama'].includes(category.id);

    // 0a. AniList GraphQL + Fribb + TMDB PRIMARY path for Anime (true live simulcasts, iconic popular/top/movies, zero Western cartoons)
    if (category.id === 'anime') {
      const bucketMap: Record<string, AniListAnimeBucket> = {
        'airing-now': 'airing',
        'popular': 'popular',
        'top-rated': 'top',
        'recent': 'recent',
        'shounen': 'shounen',
        'movies': 'movies'
      };
      const aniBucket = bucketMap[spec.id];
      if (aniBucket) {
        try {
          const aniRes = await anilistAnime.fetchAnimeBucket({
            bucket: aniBucket,
            mediaType: spec.mediaType,
            page,
            limit: 20,
            forceRefresh
          });
          if (aniRes.items.length >= 6) {
            return {
              items: aniRes.items.slice(0, 20),
              source: aniRes.source,
              url: aniRes.sourceUrl
            };
          }
        } catch (err) {
          console.warn(`[CountryCategories] AniList primary fetch failed for anime/${spec.id}:`, err);
        }
      }
    }

    // 0b. Verified MDBList curated lists PRIMARY path (K-Drama, C-Drama, Asian Hub spotlights, Anime fallback)
    if (mdbMapping?.primary && mdblist.isConfigured()) {
      try {
        const mdbRes = await this.fetchFromMdbListMapping(category, spec, mdbMapping, page, forceRefresh);
        if (mdbRes.items.length >= 8) {
          return mdbRes;
        }
      } catch (err) {
        console.warn(`[CountryCategories] Primary MDBList fetch failed for ${category.id}/${spec.id}:`, err);
      }
    }

    // 1. Airing Now pipeline (TVmaze schedule + TMDB discover with strict live-action drama filters)
    if (spec.rowKind === 'airing') {
      try {
        if (primaryCountry === 'KR' && page === 1) {
          try {
            const tvmazeRes = await fetch('https://api.tvmaze.com/schedule?country=KR');
            if (tvmazeRes.ok) {
              await tvmazeRes.json().catch(() => null);
            }
          } catch {}
        }

        const airingParams: Record<string, string | number> = {
          sort_by: 'popularity.desc',
          with_origin_country: effectiveCountries.join('|'),
          with_original_language: effectiveLanguages.join('|'),
          'first_air_date.lte': today,
          'air_date.gte': new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          'vote_count.gte': isLiveActionAsian ? 2 : 1,
          page
        };
        if (category.id === 'anime') {
          airingParams.with_genres = '16';
          airingParams.without_genres = '10762,10764,10767,10763';
        } else if (isLiveActionAsian) {
          airingParams.with_genres = '18';
          airingParams.without_genres = '16,10764,10767,10763,10766,10762,99';
          airingParams.without_keywords = '210024|222243';
          airingParams['first_air_date.gte'] = '2019-01-01';
        }

        const airingRes = await tmdb.discoverTv(airingParams);

        if (airingRes.length >= 4) {
          const cleanItems = airingRes
            .filter(item => {
              if (titleContainsSeason(item.title)) return false;
              if (isLiveActionAsian && NON_DRAMA_LIVE_ACTION_BLOCKLIST.test(item.title)) return false;
              if (isLiveActionAsian && Array.isArray(item.genres)) {
                const lower = item.genres.map(g => g.toLowerCase());
                if (lower.includes('animation') || lower.includes('anime')) return false;
              }
              return true;
            })
            .map(item => ({
              ...item,
              airingNow: true,
              country: item.country || primaryCountry,
              originalLanguage: item.originalLanguage || primaryLang
            }));
          if (cleanItems.length >= 4) {
            return {
              items: cleanItems.slice(0, 20),
              source: 'tmdb/airing',
              url: `https://api.themoviedb.org/3/discover/tv?with_origin_country=${effectiveCountries.join('|')}&airing`
            };
          }
        }
      } catch {}
    }

    // 2. Discover pipeline (uses effectiveCountries & effectiveLanguages so Asian Hub sub-spotlights are strictly distinct)
    let sortBy = 'popularity.desc';
    let voteCountGte = category.id === 'k-drama' || category.id === 'anime' ? 25 : 8;
    if (category.id === 'indian' && !isTv && (spec.rowKind === 'popular' || spec.rowKind === 'movies')) {
      voteCountGte = 60;
    } else if (category.id === 'indian' && isTv && spec.rowKind === 'popular') {
      voteCountGte = 15;
    } else if (!isTv && (spec.rowKind === 'popular' || spec.rowKind === 'movies')) {
      voteCountGte = isLiveActionAsian ? 100 : Math.max(voteCountGte, 25);
    } else if (isTv && isLiveActionAsian && spec.rowKind === 'popular') {
      if (effectiveCountries.includes('KR') && effectiveCountries.length === 1) voteCountGte = 30;
      else if (effectiveCountries.includes('JP') && effectiveCountries.length === 1) voteCountGte = 20;
      else if (effectiveCountries.includes('TH') && effectiveCountries.length === 1) voteCountGte = 5;
      else voteCountGte = 15;
    }

    if (spec.rowKind === 'top') {
      sortBy = 'vote_average.desc';
      voteCountGte = category.id === 'k-drama' ? 120 : category.id === 'anime' ? 120 : category.id === 'indian' ? 100 : isLiveActionAsian ? 80 : 40;
      if (category.id === 'thai-drama') voteCountGte = 40;
      else if (category.id === 'c-drama') voteCountGte = 50;
    } else if (spec.rowKind === 'recent') {
      sortBy = isTv ? 'first_air_date.desc' : 'primary_release_date.desc';
      voteCountGte = category.id === 'indian' ? 5 : isLiveActionAsian ? 8 : 2;
    }

    const discoverParams: Record<string, string | number> = {
      sort_by: sortBy,
      page,
      'vote_count.gte': voteCountGte
    };

    if (effectiveCountries.length > 0) {
      discoverParams.with_origin_country = effectiveCountries.join('|');
    }
    if (effectiveLanguages.length > 0) {
      discoverParams.with_original_language = effectiveLanguages.join('|');
    }

    if (category.id === 'anime') {
      discoverParams.with_genres = spec.tmdbGenreId ? `16,${spec.tmdbGenreId}` : '16';
      if (isTv) discoverParams.without_genres = '10762,10764,10767,10763';
    } else if (spec.tmdbTvGenres && isTv) {
      discoverParams.with_genres = spec.tmdbTvGenres;
    } else if (spec.tmdbGenreId) {
      discoverParams.with_genres = String(spec.tmdbGenreId);
    } else if (isTv && isLiveActionAsian) {
      discoverParams.with_genres = '18';
    }

    if (spec.tmdbKeywords) {
      discoverParams.with_keywords = spec.tmdbKeywords;
    }

    if (isLiveActionAsian) {
      if (spec.id === 'modern-romance') {
        discoverParams.without_genres = isTv ? '16,10759,10765,10764,10767,10763,10766,10762,99' : '16,99';
        discoverParams.without_keywords = '15060|207928|267996|192727|223438|208349|240751|210024|222243|18116';
      } else {
        discoverParams.without_genres = isTv ? '16,10764,10767,10763,10766,10762,99' : '16,99';
        discoverParams.without_keywords = '210024|222243';
      }
    } else if (isTv && category.id === 'indian') {
      discoverParams.without_genres = '16,10764,10767,10763,10766,10762,99';
    }

    // Exclude unreleased future films & shows across all regional rows
    if (!isTv) {
      discoverParams['primary_release_date.lte'] = today;
    } else {
      discoverParams['first_air_date.lte'] = today;
      if (spec.minYear) {
        discoverParams['first_air_date.gte'] = `${spec.minYear}-01-01`;
      } else if (category.id === 'indian' && spec.rowKind === 'popular') {
        discoverParams['first_air_date.gte'] = '2016-01-01';
      } else if (isLiveActionAsian && (spec.rowKind === 'popular' || spec.rowKind === 'recent')) {
        discoverParams['first_air_date.gte'] = spec.rowKind === 'recent' ? '2020-01-01' : '2010-01-01';
      }
    }

    let raw = isTv ? await tmdb.discoverTv(discoverParams) : await tmdb.discoverMovies(discoverParams);

    // If a strict keyword/genre/minYear query is sparse (< 8 items), relax vote_count first within the SAME region & keywords
    if (raw.length < 8 && isTv && isLiveActionAsian) {
      const relaxedParams: Record<string, string | number> = { ...discoverParams, 'vote_count.gte': 1 };
      const extra = await tmdb.discoverTv(relaxedParams);
      const seen = new Set(raw.map(i => i.id));
      raw = [...raw, ...extra.filter(i => !seen.has(i.id))];

      if (raw.length < 4 && relaxedParams.with_keywords) {
        delete relaxedParams.with_keywords;
        const broader = await tmdb.discoverTv(relaxedParams);
        const seenAfter = new Set(raw.map(i => i.id));
        raw = [...raw, ...broader.filter(i => !seenAfter.has(i.id))];
      }
    }

    const currentYearNow = new Date().getFullYear();
    let cleanItems: NormalizedMediaStub[] = raw
      .filter(item => {
        if (titleContainsSeason(item.title)) return false;
        if (item.year && item.year > currentYearNow) return false;
        if (spec.id === 'modern-romance' && PERIOD_COSTUME_TITLE_BLOCKLIST.test(item.title)) return false;
        if (isLiveActionAsian) {
          if (NON_DRAMA_LIVE_ACTION_BLOCKLIST.test(item.title)) return false;
          if (Array.isArray(item.genres)) {
            const lower = item.genres.map(g => g.toLowerCase());
            if (lower.includes('animation') || lower.includes('anime')) return false;
          }
        }
        return true;
      })
      .map(item => {
        const lang = (item.originalLanguage || primaryLang || '').toLowerCase();
        const langToCountry: Record<string, string> = { ko: 'KR', ja: 'JP', zh: 'CN', th: 'TH', hi: 'IN', en: 'US' };
        return {
          ...item,
          country: item.country || langToCountry[lang] || primaryCountry,
          originalLanguage: item.originalLanguage || primaryLang
        };
      })
      .slice(0, 20);

    const qs = new URLSearchParams(Object.entries(discoverParams).map(([k, v]) => [k, String(v)])).toString();
    const endpoint = isTv ? '/discover/tv' : '/discover/movie';
    let sourceLabel = 'tmdb/discover';
    let sourceUrl = `https://api.themoviedb.org/3${endpoint}?${qs}`;

    // 3. Top-up sparse rows (< 12 items) with verified MDBList list if available
    if (cleanItems.length < 12 && mdbMapping && mdblist.isConfigured()) {
      try {
        const mdbRes = await this.fetchFromMdbListMapping(category, spec, mdbMapping, page, forceRefresh);
        if (mdbRes.items.length > 0) {
          const seen = new Set(cleanItems.map(i => i.id));
          cleanItems = [...cleanItems, ...mdbRes.items.filter(i => !seen.has(i.id))].slice(0, 20);
          sourceLabel = cleanItems.length === mdbRes.items.length ? mdbRes.source : `${sourceLabel}+${mdbRes.source}`;
          sourceUrl = mdbRes.url;
        }
      } catch {}
    }

    // 4. Last-resort MDBList fallback ONLY for Western English categories
    const isWesternEnglishCategory = category.id === 'american' || category.id === 'british';
    if (cleanItems.length === 0 && isWesternEnglishCategory && mdblist.isConfigured()) {
      try {
        const fallbackListId = isTv ? 88434 : 87667;
        const mdbFallbackRes = await mdblist.fetchFilteredListItems({
          listId: fallbackListId,
          mediaType: spec.mediaType,
          filterGenre: spec.genreName ? spec.genreName.toLowerCase() : undefined,
          sort: spec.rowKind === 'top' ? 'imdbrating' : spec.rowKind === 'recent' ? 'released' : 'rank',
          order: 'asc',
          limit: 20,
          offset: Math.max(0, (page - 1) * 20),
          excludeUnreleased: true,
          forceRefresh
        });
        if (mdbFallbackRes.items.length > 0) {
          cleanItems = mdbFallbackRes.items.filter(item => !titleContainsSeason(item.title)).slice(0, 20);
          sourceLabel = 'mdblist/fallback';
          sourceUrl = mdbFallbackRes.sourceUrl;
        }
      } catch {}
    }

    if (cleanItems.length === 0 && category.id === 'k-drama') {
      const fallbackStubs = typeof (tmdb as any).getFallbackKDrama === 'function' ? (tmdb as any).getFallbackKDrama() : [];
      if (fallbackStubs.length > 0) {
        cleanItems = fallbackStubs.slice(0, 20);
        sourceLabel = 'curated-fallback';
        sourceUrl = 'local-curated-catalog';
      }
    }

    return {
      items: cleanItems,
      source: sourceLabel,
      url: sourceUrl
    };
  }

  async getCategoryData(
    categoryId: string,
    forceRefresh = false
  ): Promise<{
    category: CountryCategoryConfig;
    rows: Array<{
      id: string;
      title: string;
      mediaType: 'movie' | 'tv';
      rowKind: string;
      items: NormalizedMediaStub[];
      source: string;
      sourceUrl: string;
    }>;
  } | null> {
    const category = this.getCategory(categoryId);
    if (!category) return null;

    if (category.id === 'anime') {
      await anilistAnime.prefetchCoreBundle(forceRefresh);
    }

    const rowResults = await Promise.all(
      category.rows.map(async spec => {
        const rowKey = `cat:${category.id}:${spec.id}`;
        const fetched = await this.fetchCategoryRow(category, spec, forceRefresh, 1);
        const filtered = await contentRegionFilter.applyFilterWithTopUp(
          rowKey,
          fetched.items,
          async p => {
            const next = await this.fetchCategoryRow(category, { ...spec }, forceRefresh, p);
            return next.items;
          },
          10,
          3,
          false
        );

        return {
          id: spec.id,
          title: spec.title,
          mediaType: spec.mediaType,
          rowKind: spec.rowKind,
          items: filtered.items.slice(0, 20),
          source: fetched.source,
          sourceUrl: fetched.url
        };
      })
    );

    return {
      category,
      rows: rowResults
    };
  }
}

export const countryCategories = new CountryCategoriesService();
