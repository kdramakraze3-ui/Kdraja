export interface HubDirectoryDefinition {
  id: string;
  collectionId: string;
  name: string;
  badge: string;
  subtitle: string;
  description: string;
  route: string;
  gradient: string;
  aliases: string[];
  section: 'thematic' | 'directories' | 'creators';
}

export const CURATED_HUB_DEFINITIONS: HubDirectoryDefinition[] = [
  {
    id: 'anime',
    collectionId: 'collection-b530d60c',
    name: 'Anime Hub',
    badge: 'Curated Anime',
    subtitle: 'Shonen Battles, Studio Spotlights, Isekai, Slice of Life & Sports Anime',
    description: 'Curated anime shelves across discovery highlights, animation studios, and iconic genres.',
    route: '/anime',
    gradient: 'from-orange-600/75 via-amber-900/60 to-black',
    aliases: ['anime', 'anime-hub'],
    section: 'thematic'
  },
  {
    id: 'genres',
    collectionId: 'collection-HFTCV0TA',
    name: 'Genres Hub',
    badge: 'Genres Directory',
    subtitle: 'Action, Sci-Fi, Horror, Romance, Thriller, K-Drama, Anime & Iconic Categories',
    description: 'Explore genres curated with new releases, popular titles, and top all-time favorites.',
    route: '/genres',
    gradient: 'from-purple-600/75 via-indigo-950/60 to-black',
    aliases: ['genres', 'genre', 'genre-hub'],
    section: 'thematic'
  },
  {
    id: 'moods',
    collectionId: 'collection-3UOL2OFV',
    name: 'Moods & Vibes',
    badge: 'Mood Discovery',
    subtitle: 'Cozy & Comforting, Mind-Bending, Adrenaline Rush, Slow Burn, Tearjerkers & Vibes',
    description: 'Mood-driven shelves designed around pacing, atmosphere, and emotional tone.',
    route: '/moods',
    gradient: 'from-violet-600/75 via-indigo-950/60 to-black',
    aliases: ['moods', 'moods-vibes', 'moods-and-vibes'],
    section: 'thematic'
  },
  {
    id: 'themes',
    collectionId: 'collection-BASEDON1',
    name: 'Themes & Adaptations',
    badge: 'Based On & Themes',
    subtitle: 'True Stories, Video Games, Books, Comics, Mythology & Anime Adaptations',
    description: 'Browse curated stories adapted from books, video games, comics, mythology, and true events.',
    route: '/themes',
    gradient: 'from-emerald-600/75 via-teal-950/60 to-black',
    aliases: ['themes', 'themes-seasonal', 'based-on'],
    section: 'thematic'
  },
  {
    id: 'horror-vault',
    collectionId: 'collection-HORROR01',
    name: 'Horror Vault',
    badge: 'Horror Subgenres',
    subtitle: 'Cosmic Dread, Found Footage, Slashers, Folk Horror, Psychological & Cult Classics',
    description: 'Twenty specialized horror vaults spanning atmospheric slow burns to relentless terror.',
    route: '/hub/horror-vault',
    gradient: 'from-red-700/80 via-zinc-950/75 to-black',
    aliases: ['horror-vault', 'horror'],
    section: 'thematic'
  },
  {
    id: 'themes-and-subgenres',
    collectionId: 'collection-THEMES01',
    name: 'Themes & Subgenres',
    badge: 'Micro-Genres',
    subtitle: 'Cyberpunk, Time Travel, Heists, Neon Noir, Whodunits & Survival Thrillers',
    description: 'Specialized micro-genres and storytelling tropes across movies and television.',
    route: '/hub/themes-and-subgenres',
    gradient: 'from-cyan-600/75 via-slate-900/70 to-black',
    aliases: ['themes-and-subgenres', 'subgenres'],
    section: 'thematic'
  },
  {
    id: 'settings-and-worlds',
    collectionId: 'collection-WORLDS01',
    name: 'Settings & Worlds',
    badge: 'Atmospheric Settings',
    subtitle: 'Outer Space, Dystopia, Haunted Estates, High Seas, Neo-Tokyo & Arctic Wastes',
    description: 'Immersive story worlds defined by iconic locations and production design.',
    route: '/hub/settings-and-worlds',
    gradient: 'from-teal-600/75 via-slate-900/70 to-black',
    aliases: ['settings-and-worlds', 'worlds', 'settings'],
    section: 'thematic'
  },
  {
    id: 'spotlight',
    collectionId: 'collection-SPOTLIGHTS',
    name: 'Spotlight',
    badge: 'Editorial Spotlights',
    subtitle: 'The Headliner, The Visionary, The Powerhouse, The Saga & Retro Rewind',
    description: 'Rotating editorial spotlights curated around standout talent, sagas, and rewinds.',
    route: '/hub/spotlight',
    gradient: 'from-amber-600/75 via-stone-900/70 to-black',
    aliases: ['spotlight', 'spotlights'],
    section: 'thematic'
  },
  {
    id: 'streaming-services',
    collectionId: 'collection-ERFS5GWK',
    name: 'Streaming Services',
    badge: 'Platform Hubs',
    subtitle: 'Netflix, Apple TV+, Max, Disney+, Prime Video, Hulu, Paramount+ & Crunchyroll',
    description: 'Platform-specific originals, trending catalogs, and top-rated shelves.',
    route: '/hub/streaming-services',
    gradient: 'from-sky-600/75 via-slate-900/70 to-black',
    aliases: ['streaming-services', 'streaming', 'ott'],
    section: 'thematic'
  },
  {
    id: 'international',
    collectionId: 'collection-R69FJM5K',
    name: 'International Cinema',
    badge: 'World Cinema',
    subtitle: 'Regional movements and national cinemas spanning Asia, Europe, and the Americas',
    description: 'Explore global movements and country spotlights with curated films and series.',
    route: '/hub/international',
    gradient: 'from-sky-600/75 via-slate-900/70 to-black',
    aliases: ['international', 'world-cinema', 'international-cinema'],
    section: 'thematic'
  },
  {
    id: 'awards',
    collectionId: 'collection-56d0517f',
    name: 'Awards & Festivals',
    badge: 'Prestige Cinema',
    subtitle: 'Academy Awards, Festival de Cannes & Golden Globes winners and nominees',
    description: 'Best Picture winners, Palme d’Or icons, acting triumphs, and festival darlings.',
    route: '/hub/awards',
    gradient: 'from-amber-500/75 via-yellow-950/60 to-black',
    aliases: ['awards', 'festivals'],
    section: 'thematic'
  },
  {
    id: 'decades',
    collectionId: 'collection-Y2HQBZ5I',
    name: 'By Decade',
    badge: 'Cinema Eras',
    subtitle: 'Iconic feature films curated decade by decade from the 1950s to the 2020s',
    description: 'Genre-by-genre showcases across eight eras of film history.',
    route: '/hub/decades',
    gradient: 'from-stone-500/75 via-zinc-900/70 to-black',
    aliases: ['decades', 'by-decade'],
    section: 'thematic'
  },
  {
    id: 'documentaries',
    collectionId: 'collection-4XMJ04BX',
    name: 'Documentaries',
    badge: 'Non-Fiction',
    subtitle: 'True Crime, Nature & Earth, Sports, Music Docs, History, Science & Investigations',
    description: 'Deep factual storytelling, investigative journalism, nature spectacles, and docuseries.',
    route: '/hub/documentaries',
    gradient: 'from-cyan-600/75 via-slate-900/70 to-black',
    aliases: ['documentaries', 'docs'],
    section: 'thematic'
  },
  {
    id: 'holiday',
    collectionId: 'collection-HOLIDAY1',
    name: 'Holiday & Seasonal',
    badge: 'Seasonal Favorites',
    subtitle: 'Festive holiday classics, cozy winter marathons, and Halloween horror',
    description: 'Curated seasonal favorites for festive nights and October marathons.',
    route: '/hub/holiday',
    gradient: 'from-red-600/75 via-emerald-950/60 to-black',
    aliases: ['holiday', 'holiday-seasonal', 'seasonal'],
    section: 'thematic'
  },
  {
    id: 'discover',
    collectionId: 'collection-UGED6TEZ',
    name: 'Live Discovery',
    badge: 'Fresh & Trending',
    subtitle: 'Trending action hits, new crime dramas, airing series & personalized picks',
    description: 'Up-to-the-minute trending rows and fresh global releases.',
    route: '/hub/discover',
    gradient: 'from-emerald-600/75 via-zinc-900/70 to-black',
    aliases: ['discover', 'live-discovery'],
    section: 'thematic'
  },
  {
    id: 'film-collections',
    collectionId: 'collection-8EYK6R4X',
    name: 'Film Collections',
    badge: 'Sagas & Franchises',
    subtitle: 'Multi-part film sagas, cinematic universes, and genre collections',
    description: 'Hundreds of connected movie franchises and genre anthologies.',
    route: '/hub/film-collections',
    gradient: 'from-amber-600/70 via-zinc-900/70 to-black',
    aliases: ['film-collections', 'collections'],
    section: 'directories'
  },
  {
    id: 'studios',
    collectionId: 'collection-XB14SDA2',
    name: 'Studios',
    badge: 'Production Houses',
    subtitle: 'A24, Pixar, Studio Ghibli, Blumhouse, Warner Bros., Sony & Universal',
    description: 'Feature catalogs organized by iconic motion picture and animation studios.',
    route: '/hub/studios',
    gradient: 'from-sky-600/70 via-slate-900/70 to-black',
    aliases: ['studios'],
    section: 'directories'
  },
  {
    id: 'networks',
    collectionId: '27bda92a-f626-4093-a2ba-0a32dc09437a',
    name: 'Networks',
    badge: 'Broadcast & Cable',
    subtitle: 'HBO, Adult Swim, FX, AMC, Showtime, JTBC, tvN & broadcast leaders',
    description: 'Television catalogs across cable, broadcast, anime, and prestige networks.',
    route: '/hub/networks',
    gradient: 'from-indigo-600/70 via-slate-900/70 to-black',
    aliases: ['networks'],
    section: 'directories'
  },
  {
    id: 'actors',
    collectionId: 'collection-1IPJJWUO',
    name: 'Actors',
    badge: 'Star Filmographies',
    subtitle: 'Curated filmographies spanning contemporary leads and screen legends',
    description: 'Browse dedicated actor hubs organized around signature performances.',
    route: '/hub/actors',
    gradient: 'from-rose-600/70 via-stone-900/70 to-black',
    aliases: ['actors'],
    section: 'creators'
  },
  {
    id: 'directors',
    collectionId: 'collection-13LJW3A6',
    name: 'Legendary Directors',
    badge: 'Auteur Cinema',
    subtitle: 'Complete directorial visions from Nolan, Scorsese, Miyazaki, Villeneuve & peers',
    description: 'Authorial cinema collections ordered by each director’s key works.',
    route: '/hub/directors',
    gradient: 'from-orange-600/70 via-stone-900/70 to-black',
    aliases: ['directors', 'legendary-directors'],
    section: 'creators'
  },
  {
    id: 'cinematographers',
    collectionId: 'collection-CINEMA01',
    name: 'Cinematographers',
    badge: 'Directors of Photography',
    subtitle: 'Visually defining films shot by Roger Deakins, Christopher Doyle, Hoyte van Hoytema & more',
    description: 'Visual craftsmanship showcased through legendary directors of photography.',
    route: '/hub/cinematographers',
    gradient: 'from-teal-600/70 via-slate-900/70 to-black',
    aliases: ['cinematographers'],
    section: 'creators'
  },
  {
    id: 'composers',
    collectionId: 'collection-COMPOS01',
    name: 'Film Composers',
    badge: 'Iconic Film Scores',
    subtitle: 'Cinema scored by John Williams, Hans Zimmer, Joe Hisaishi, Ennio Morricone & peers',
    description: 'Musical storytelling hubs celebrating iconic soundtrack composers.',
    route: '/hub/composers',
    gradient: 'from-violet-600/70 via-zinc-900/70 to-black',
    aliases: ['composers', 'film-composers'],
    section: 'creators'
  },
  {
    id: 'screenwriters',
    collectionId: 'collection-WRITER01',
    name: 'Screenwriters',
    badge: 'Master Storytellers',
    subtitle: 'Essential scripts and television series penned by Aaron Sorkin, Charlie Kaufman & more',
    description: 'Character-driven cinema and television defined by acclaimed screenwriters.',
    route: '/hub/screenwriters',
    gradient: 'from-cyan-600/70 via-slate-900/70 to-black',
    aliases: ['screenwriters', 'writers'],
    section: 'creators'
  }
];

export const DIRECT_HUB_SLUGS = new Set([
  'anime',
  'genres',
  'genre',
  'moods',
  'themes',
  'horror-vault',
  'themes-and-subgenres',
  'settings-and-worlds',
  'spotlight',
  'streaming-services',
  'international',
  'awards',
  'decades',
  'documentaries',
  'holiday',
  'discover',
  'film-collections',
  'studios',
  'networks',
  'actors',
  'directors',
  'cinematographers',
  'composers',
  'screenwriters',
  'ott',
  'ott-hub',
  'platforms',
  'streaming'
]);

export function slugifyHubName(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function resolveDirectHubId(firstSegment: string): string {
  const clean = String(firstSegment || '').trim().toLowerCase();
  if (clean === 'genre') return 'genres';
  if (clean === 'ott' || clean === 'ott-hub' || clean === 'platforms' || clean === 'streaming') {
    return 'streaming-services';
  }
  return clean;
}

export function findHubDefinition(rawHubId: string): HubDirectoryDefinition | undefined {
  const clean = String(rawHubId || '').trim().toLowerCase();
  if (!clean) return undefined;
  return CURATED_HUB_DEFINITIONS.find(
    def =>
      def.id === clean ||
      def.collectionId.toLowerCase() === clean ||
      def.aliases.includes(clean)
  );
}
