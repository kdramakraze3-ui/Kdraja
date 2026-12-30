import React, { useState, useEffect, useMemo } from 'react';
import { ArrowRight, Search, Film, X } from 'lucide-react';
import { useRouter } from '../router/index.js';
import { api } from '../services/api.js';

export interface GenreTile {
  slug: string;
  name: string;
  accentHex: string;
  description: string;
  category?: 'mainstream' | 'theme' | 'anime';
  badge?: string;
  heroBackdropUrl?: string;
  coverImageUrl?: string;
}

const GENRE_ACCENT_MAP: Record<string, string> = {
  action: '#e11d48',
  adventure: '#f59e0b',
  animation: '#38bdf8',
  anime: '#f43f5e',
  comedy: '#eab308',
  crime: '#f97316',
  documentary: '#0d9488',
  drama: '#ec4899',
  family: '#fbbf24',
  fantasy: '#a855f7',
  history: '#d97706',
  horror: '#b91c1c',
  'k-drama': '#ec4899',
  'martial-arts': '#f43f5e',
  'music': '#a855f7',
  'music-musical': '#a855f7',
  mystery: '#8b5cf6',
  romance: '#f43f5e',
  'romantic-comedy': '#fb7185',
  'sci-fi': '#06b6d4',
  sports: '#10b981',
  'stand-up-comedy': '#facc15',
  superhero: '#ef4444',
  thriller: '#dc2626',
  war: '#64748b',
  western: '#b45309',
  shounen: '#f97316',
  seinen: '#e11d48',
  shoujo: '#ec4899',
  josei: '#db2777',
  isekai: '#8b5cf6',
  mecha: '#0ea5e9',
  'slice-of-life': '#22c55e',
  school: '#3b82f6',
  psychological: '#7c3aed',
  'psychological-thriller': '#9333ea',
  cyberpunk: '#06b6d4',
  'dark-fantasy': '#9f1239',
  supernatural: '#14b8a6',
  'post-apocalyptic': '#78716c',
  'time-travel': '#6366f1'
};

const FALLBACK_DESCRIPTIONS: Record<string, string> = {
  action: 'High-velocity set pieces, martial choreography, tactical showdowns, and relentless stakes.',
  adventure: 'Expeditions into uncharted territory, mythic quests, treasure hunts, and grand odysseys.',
  animation: 'Hand-drawn wonders, boundary-pushing CG worlds, and celebrated animated features.',
  anime: 'Iconic Japanese animation, battle shonen, seasonal simulcasts, and anime cinema.',
  comedy: 'Razor-sharp satire, ensemble brilliance, deadpan wit, and laugh-out-loud humor.',
  crime: 'Underworld syndicates, intricate heists, forensic investigations, and moral noir.',
  documentary: 'Real-world investigations, nature cinematography, and extraordinary human stories.',
  drama: 'Profound character journeys, intense emotional arcs, and timeless human conflict.',
  family: 'All-ages adventures, heartwarming tales, and enchanting wonders for the whole household.',
  fantasy: 'Arcane magic, mythic beasts, fantastical realms, and otherworldly lore.',
  history: 'Authentic period dramas, dynastic wars, and meticulously realized historical sagas.',
  horror: 'Psychological terror, supernatural hauntings, visceral dread, and dark visions.',
  'k-drama': 'Korean series and cinema renowned for gripping twists, heartfelt romance, and prestige craft.',
  'martial-arts': 'Mastery of fist, blade, and discipline — from classic kung fu cinema and samurai duels to tournaments.',
  'music': 'Electric concert energy, stage-to-screen musicals, jazz virtuosos, and iconic scores.',
  'music-musical': 'Electric concert energy, stage-to-screen musicals, jazz virtuosos, and iconic scores.',
  mystery: 'Perplexing puzzles, brilliant detectives, sudden twists, and buried secrets.',
  romance: 'Irresistible chemistry, slow-burn passion, bittersweet love, and modern courtship.',
  'romantic-comedy': 'Sparkling banter, awkward meet-cutes, heartfelt warmth, and feel-good romantic escapes.',
  'sci-fi': 'Space exploration, speculative technologies, cybernetics, and mind-bending futures.',
  'science-fiction': 'Space exploration, speculative technologies, cybernetics, and mind-bending futures.',
  sports: 'Underdog comebacks, championship rivalries, athletic obsession, and high-stakes competitive drama.',
  'stand-up-comedy': 'Live comedy specials, razor-sharp observational sets, arena tours, and iconic solo performances.',
  superhero: 'Comic-book blockbusters, masked vigilantes, multiverse crossovers, and serialized hero sagas.',
  thriller: 'Edge-of-your-seat tension, cat-and-mouse suspense, and ticking-clock stakes.',
  war: 'Frontline courage, tactical warfare, brotherhood under fire, and historical conflicts.',
  western: 'Wild frontier justice, legendary gunslingers, outlaws, and revisionist epics.',
  shounen: 'Iconic rivalries, escalating power arcs, tournament battles, and unforgettable camaraderie.',
  seinen: 'Adult-oriented manga & anime demographic known for moral complexity, psychological nuance, and mature themes.',
  shoujo: 'Emotional resonance, interpersonal growth, lyrical romance, and expressive visual artistry.',
  josei: 'Grounded, candid storytelling about careers, identity, art, and realistic adult relationships.',
  isekai: 'Portal-world and reincarnation anime where protagonists navigate parallel realms and arcane RPG systems.',
  mecha: 'Piloted mobile suits, towering biomechanical war machines, and geopolitical space conflicts.',
  'slice-of-life': 'Restorative iyashikei rhythms, quiet everyday beauty, and intimate observations of ordinary moments.',
  school: 'Academy rivalries, after-school clubs, magical institutions, and youth dramas set within campus walls.'
};

export const CANONICAL_CINEMETA_GENRES: GenreTile[] = [
  { slug: 'action', name: 'Action', accentHex: '#e11d48', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['action'], heroBackdropUrl: 'https://art.kaptain.stream/genres/action/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/action/kaptain/cover.png' },
  { slug: 'adventure', name: 'Adventure', accentHex: '#f59e0b', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['adventure'], heroBackdropUrl: 'https://art.kaptain.stream/genres/adventure/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/adventure/kaptain/cover.png' },
  { slug: 'animation', name: 'Animation', accentHex: '#38bdf8', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['animation'], heroBackdropUrl: 'https://art.kaptain.stream/genres/animation/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/animation/kaptain/cover.png' },
  { slug: 'anime', name: 'Anime', accentHex: '#f43f5e', category: 'mainstream', badge: 'TMDB · AniList', description: FALLBACK_DESCRIPTIONS['anime'], heroBackdropUrl: 'https://art.kaptain.stream/genres/anime/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/anime/kaptain/cover.png' },
  { slug: 'comedy', name: 'Comedy', accentHex: '#eab308', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['comedy'], heroBackdropUrl: 'https://art.kaptain.stream/genres/comedy/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/comedy/kaptain/cover.png' },
  { slug: 'crime', name: 'Crime', accentHex: '#f97316', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['crime'], heroBackdropUrl: 'https://art.kaptain.stream/genres/crime/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/crime/kaptain/cover.png' },
  { slug: 'documentary', name: 'Documentary', accentHex: '#0d9488', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['documentary'], heroBackdropUrl: 'https://art.kaptain.stream/genres/documentary/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/documentary/kaptain/cover.png' },
  { slug: 'drama', name: 'Drama', accentHex: '#ec4899', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['drama'], heroBackdropUrl: 'https://art.kaptain.stream/genres/drama/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/drama/kaptain/cover.png' },
  { slug: 'family', name: 'Family', accentHex: '#fbbf24', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['family'], heroBackdropUrl: 'https://art.kaptain.stream/genres/family/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/family/kaptain/cover.png' },
  { slug: 'fantasy', name: 'Fantasy', accentHex: '#a855f7', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['fantasy'], heroBackdropUrl: 'https://art.kaptain.stream/genres/fantasy/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/fantasy/kaptain/cover.png' },
  { slug: 'history', name: 'History', accentHex: '#d97706', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['history'], heroBackdropUrl: 'https://art.kaptain.stream/genres/history/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/history/kaptain/cover.png' },
  { slug: 'horror', name: 'Horror', accentHex: '#b91c1c', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['horror'], heroBackdropUrl: 'https://art.kaptain.stream/genres/horror/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/horror/kaptain/cover.png' },
  { slug: 'k-drama', name: 'K-Drama', accentHex: '#ec4899', category: 'mainstream', badge: 'TMDB · Korean', description: FALLBACK_DESCRIPTIONS['k-drama'], heroBackdropUrl: 'https://art.kaptain.stream/genres/k-drama/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/k-drama/kaptain/cover.png' },
  { slug: 'martial-arts', name: 'Martial Arts', accentHex: '#f43f5e', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['martial-arts'], heroBackdropUrl: 'https://art.kaptain.stream/genres/martial-arts/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/martial-arts/kaptain/cover.png' },
  { slug: 'music', name: 'Music & Musical', accentHex: '#a855f7', category: 'mainstream', badge: 'TMDB · Musicals', description: FALLBACK_DESCRIPTIONS['music'], heroBackdropUrl: 'https://art.kaptain.stream/genres/music-musical/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/music-musical/kaptain/cover.png' },
  { slug: 'mystery', name: 'Mystery', accentHex: '#8b5cf6', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['mystery'], heroBackdropUrl: 'https://art.kaptain.stream/genres/mystery/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/mystery/kaptain/cover.png' },
  { slug: 'romance', name: 'Romance', accentHex: '#f43f5e', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['romance'], heroBackdropUrl: 'https://art.kaptain.stream/genres/romance/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/romance/kaptain/cover.png' },
  { slug: 'romantic-comedy', name: 'Romantic Comedy', accentHex: '#fb7185', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['romantic-comedy'], heroBackdropUrl: 'https://art.kaptain.stream/genres/romantic-comedy/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/romantic-comedy/kaptain/cover.png' },
  { slug: 'sci-fi', name: 'Science Fiction', accentHex: '#06b6d4', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['sci-fi'], heroBackdropUrl: 'https://art.kaptain.stream/genres/science-fiction/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/science-fiction/kaptain/cover.png' },
  { slug: 'sports', name: 'Sports', accentHex: '#10b981', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['sports'], heroBackdropUrl: 'https://art.kaptain.stream/genres/sports/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/sports/kaptain/cover.png' },
  { slug: 'stand-up-comedy', name: 'Stand-Up Comedy', accentHex: '#facc15', category: 'mainstream', badge: 'TMDB · Specials', description: FALLBACK_DESCRIPTIONS['stand-up-comedy'], heroBackdropUrl: 'https://art.kaptain.stream/genres/stand-up-comedy/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/stand-up-comedy/kaptain/cover.png' },
  { slug: 'superhero', name: 'Superhero', accentHex: '#ef4444', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['superhero'], heroBackdropUrl: 'https://art.kaptain.stream/genres/superhero/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/superhero/kaptain/cover.png' },
  { slug: 'thriller', name: 'Thriller', accentHex: '#dc2626', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['thriller'], heroBackdropUrl: 'https://art.kaptain.stream/genres/thriller/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/thriller/kaptain/cover.png' },
  { slug: 'war', name: 'War', accentHex: '#64748b', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['war'], heroBackdropUrl: 'https://art.kaptain.stream/genres/war/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/war/kaptain/cover.png' },
  { slug: 'western', name: 'Western', accentHex: '#b45309', category: 'mainstream', badge: 'TMDB · MDBList', description: FALLBACK_DESCRIPTIONS['western'], heroBackdropUrl: 'https://art.kaptain.stream/genres/western/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/genres/western/kaptain/cover.png' }
];

export const SPECIALTY_AND_ANIME_GENRES: GenreTile[] = [
  { slug: 'psychological', name: 'Psychological', accentHex: '#7c3aed', category: 'theme', badge: 'Subgenre · MDBList', description: 'Fractured perception, battles of intellect, obsessive mind games, and deep explorations of the psyche.' },
  { slug: 'psychological-thriller', name: 'Psychological Thriller', accentHex: '#9333ea', category: 'theme', badge: 'Subgenre · MDBList', description: 'High-wire suspense driven by manipulation, fractured trust, cat-and-mouse mind games, and escalating dread.' },
  { slug: 'cyberpunk', name: 'Cyberpunk', accentHex: '#06b6d4', category: 'theme', badge: 'Theme · MDBList', description: 'High-tech, low-life neon megacities, neural implants, rogue AI, and corporate dystopias.' },
  { slug: 'dark-fantasy', name: 'Dark Fantasy', accentHex: '#9f1239', category: 'theme', badge: 'Subgenre · MDBList', description: 'Shadowed empires, cursed bloodlines, brutal survival, and gothic worlds where magic extracts a heavy price.' },
  { slug: 'supernatural', name: 'Supernatural', accentHex: '#14b8a6', category: 'theme', badge: 'Theme · MDBList', description: 'Cursed spirits, occult exorcisms, yokai folklore, and hidden metaphysical realms bleeding into reality.' },
  { slug: 'post-apocalyptic', name: 'Post-Apocalyptic', accentHex: '#78716c', category: 'theme', badge: 'Theme · MDBList', description: 'Ruined civilizations, scavenged frontiers, and resilient survivors rebuilding after collapse.' },
  { slug: 'time-travel', name: 'Time Travel', accentHex: '#6366f1', category: 'theme', badge: 'Theme · MDBList', description: 'Temporal loops, butterfly effects, fractured timelines, and desperate races against history.' },

  { slug: 'shounen', name: 'Shounen', accentHex: '#f97316', category: 'anime', badge: 'Anime Demographic', description: FALLBACK_DESCRIPTIONS['shounen'], heroBackdropUrl: 'https://art.kaptain.stream/anime/shonen-and-action-anime/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/anime/shonen-and-action-anime/classic/cover.png' },
  { slug: 'seinen', name: 'Seinen', accentHex: '#e11d48', category: 'anime', badge: 'Anime Demographic', description: FALLBACK_DESCRIPTIONS['seinen'] },
  { slug: 'shoujo', name: 'Shoujo', accentHex: '#ec4899', category: 'anime', badge: 'Anime Demographic', description: FALLBACK_DESCRIPTIONS['shoujo'] },
  { slug: 'josei', name: 'Josei', accentHex: '#db2777', category: 'anime', badge: 'Anime Demographic', description: FALLBACK_DESCRIPTIONS['josei'] },
  { slug: 'isekai', name: 'Isekai', accentHex: '#8b5cf6', category: 'anime', badge: 'Anime Category', description: FALLBACK_DESCRIPTIONS['isekai'], heroBackdropUrl: 'https://art.kaptain.stream/anime/isekai-and-fantasy-sagas/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/anime/isekai-and-fantasy-sagas/classic/cover.png' },
  { slug: 'mecha', name: 'Mecha', accentHex: '#0ea5e9', category: 'anime', badge: 'Anime Category', description: FALLBACK_DESCRIPTIONS['mecha'] },
  { slug: 'slice-of-life', name: 'Slice of Life', accentHex: '#22c55e', category: 'anime', badge: 'Anime Category', description: FALLBACK_DESCRIPTIONS['slice-of-life'], heroBackdropUrl: 'https://art.kaptain.stream/anime/slice-of-life-and-romance/live/backdrop.jpg', coverImageUrl: 'https://art.kaptain.stream/anime/slice-of-life-and-romance/classic/cover.png' },
  { slug: 'school', name: 'School', accentHex: '#3b82f6', category: 'anime', badge: 'Anime Category', description: FALLBACK_DESCRIPTIONS['school'] }
];

export const ALL_GENRE_TILES: GenreTile[] = [
  ...CANONICAL_CINEMETA_GENRES,
  ...SPECIALTY_AND_ANIME_GENRES
];

interface GenreHubCardProps {
  genre: GenreTile;
  onSelect: (slug: string) => void;
}

const GenreHubCard: React.FC<GenreHubCardProps> = ({ genre, onSelect }) => {
  const [imgStage, setImgStage] = useState<'backdrop' | 'cover' | 'fallback'>(
    genre.heroBackdropUrl ? 'backdrop' : genre.coverImageUrl ? 'cover' : 'fallback'
  );

  useEffect(() => {
    setImgStage(genre.heroBackdropUrl ? 'backdrop' : genre.coverImageUrl ? 'cover' : 'fallback');
  }, [genre.heroBackdropUrl, genre.coverImageUrl]);

  const activeImgSrc =
    imgStage === 'backdrop'
      ? genre.heroBackdropUrl
      : imgStage === 'cover'
      ? genre.coverImageUrl
      : undefined;

  const handleImageError = () => {
    if (imgStage === 'backdrop' && genre.coverImageUrl && genre.coverImageUrl !== genre.heroBackdropUrl) {
      setImgStage('cover');
    } else {
      setImgStage('fallback');
    }
  };

  return (
    <button
      type="button"
      onClick={() => onSelect(genre.slug)}
      className="group relative text-left rounded-2xl overflow-hidden bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-[var(--accent-pineapple)]/50 transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-pineapple)] min-h-[210px] sm:min-h-[230px] flex flex-col justify-between shadow-sm hover:shadow-xl hover:shadow-black/40"
    >
      {/* Background Artwork (JSON Source of Truth) or Clean Fallback */}
      {activeImgSrc ? (
        <>
          <img
            src={activeImgSrc}
            alt={`${genre.name} artwork`}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={handleImageError}
            className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
          {/* Cinematic Scrim for High-Contrast Editorial Legibility */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/80 to-[var(--bg-canvas)]/35 transition-opacity duration-300 group-hover:opacity-95"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[var(--bg-canvas)]/80 via-transparent to-transparent"
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[var(--bg-card)] via-[var(--bg-surface)] to-[var(--bg-canvas)]"
        />
      )}

      {/* Top Row: Accent Indicator & Existing Data Source */}
      <div className="relative z-10 px-5 pt-5 flex items-center justify-between gap-3">
        <span
          className="h-1 w-8 rounded-full transition-all duration-300 group-hover:w-12 shrink-0"
          style={{ backgroundColor: genre.accentHex }}
        />
        <span className="text-[11px] font-mono tracking-wide text-zinc-300/85 bg-black/45 px-2 py-0.5 rounded-md border border-white/[0.08] shrink-0">
          {genre.badge || 'MDBList'}
        </span>
      </div>

      {/* Bottom Content: Title, Description & Subtle Explore Action */}
      <div className="relative z-10 px-5 pb-5 pt-10 flex flex-col gap-2">
        <div>
          <h2 className="text-xl sm:text-[22px] font-extrabold font-display text-white tracking-tight group-hover:text-[var(--accent-pineapple-bright)] transition-colors leading-snug">
            {genre.name}
          </h2>
          {genre.description && (
            <p className="text-xs text-zinc-300/90 leading-relaxed line-clamp-2 mt-1">
              {genre.description}
            </p>
          )}
        </div>

        <div className="pt-2.5 mt-0.5 border-t border-white/[0.08] flex items-center justify-between text-xs font-semibold text-zinc-300 group-hover:text-white transition-colors">
          <span>Explore {genre.name}</span>
          <ArrowRight className="w-4 h-4 text-[var(--accent-pineapple)] transition-transform duration-200 group-hover:translate-x-1 shrink-0" />
        </div>
      </div>
    </button>
  );
};

export const GenresDirectoryView: React.FC = () => {
  const { navigate } = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'mainstream' | 'theme' | 'anime' | 'all'>('mainstream');
  const [dynamicGenres, setDynamicGenres] = useState<GenreTile[]>([]);

  // Load genres dynamically from JSON collection on mount
  useEffect(() => {
    let mounted = true;
    api.getCustomCollection('collection-HFTCV0TA')
      .then(col => {
        if (!mounted || !col || !Array.isArray(col.folders)) return;
        const mapped: GenreTile[] = col.folders.map(f => {
          const rawName = f.title.trim();
          const slug = rawName
            .toLowerCase()
            .replace(/&/g, 'and')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          const badge = 'TMDB · MDBList';
          const accentHex = GENRE_ACCENT_MAP[slug] || '#f5b800';
          const description = FALLBACK_DESCRIPTIONS[slug] || `Curated collection of top ${rawName} movies, series, and specials.`;
          return {
            slug,
            name: rawName,
            accentHex,
            description,
            category: 'mainstream' as const,
            badge,
            heroBackdropUrl: f.heroBackdropUrl,
            coverImageUrl: f.coverImageUrl
          };
        });
        if (mapped.length > 0) {
          setDynamicGenres(mapped);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Scroll restoration: restore scroll position when returning from /genre/:name
  useEffect(() => {
    const saved = sessionStorage.getItem('genres_directory_scroll');
    if (saved) {
      const top = parseInt(saved, 10);
      if (!isNaN(top)) {
        setTimeout(() => {
          window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
        }, 20);
      }
    }
  }, []);

  const handleSelectGenre = (slug: string) => {
    sessionStorage.setItem('genres_directory_scroll', String(window.scrollY));
    navigate(`/genre/${slug}`);
  };

  const activeMainstream = dynamicGenres.length > 0 ? dynamicGenres : CANONICAL_CINEMETA_GENRES;
  const combinedAll = useMemo(() => [...activeMainstream, ...SPECIALTY_AND_ANIME_GENRES], [activeMainstream]);

  const themeCount = useMemo(() => combinedAll.filter(g => g.category === 'theme').length, []);
  const animeCount = useMemo(() => combinedAll.filter(g => g.category === 'anime').length, []);

  const filteredGenres = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedAll.filter(g => {
      if (activeTab !== 'all' && g.category !== activeTab) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        (g.badge && g.badge.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, activeTab, combinedAll]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-10 w-full overflow-x-clip">
      {/* Page Header & Search */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[var(--border-subtle)]">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 mb-2.5">
            <span>Discovery Catalog</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span>TMDB Curated Genre Collections</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span className="font-mono tabular-nums text-[var(--accent-pineapple)] font-semibold">
              {activeTab === 'mainstream'
                ? `${activeMainstream.length} Curated Genres`
                : `${combinedAll.length} Genres & Subgenres`}
            </span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold font-display text-white tracking-tight [text-wrap:balance]">
            Genres &amp; Curated Hubs
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2.5 leading-relaxed">
            Browse the {activeMainstream.length} curated genre hubs — New, Popular, Top of the Year, and Top All Time across Movies, Series, and Anime.
          </p>
        </div>

        {/* Search Filter */}
        <div className="w-full sm:w-80 relative shrink-0">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={`Search ${activeTab === 'mainstream' ? activeMainstream.length : combinedAll.length} genres...`}
            aria-label="Search genres"
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-card)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]/65 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear genre search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Category Filter Tabs — Apple TV / Netflix Underline Navigation */}
      <nav
        aria-label="Genre categories"
        className="flex items-center gap-6 sm:gap-8 overflow-x-auto border-b border-[var(--border-subtle)] no-scrollbar"
      >
        {(
          [
            { id: 'mainstream', label: `Curated Genres (${activeMainstream.length})` },
            { id: 'theme', label: `Subgenres & Themes (${themeCount})` },
            { id: 'anime', label: `Anime Categories (${animeCount})` },
            { id: 'all', label: `All Genres & Lists (${combinedAll.length})` }
          ] as const
        ).map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={isActive}
              className={`relative py-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>{tab.label}</span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--accent-pineapple)] transition-all duration-200"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Genre Tiles Grid */}
      <section className="pt-6 sm:pt-7">
        {filteredGenres.length === 0 ? (
          <div className="py-16 px-4 text-center rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <Film className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-white font-display">No matching genres found</h3>
            <p className="text-sm text-zinc-400 mt-1">Try a different search query or switch category tabs.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveTab('mainstream');
              }}
              className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div
            key={activeTab}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 animate-fade-in"
          >
            {filteredGenres.map(genre => (
              <GenreHubCard key={genre.slug} genre={genre} onSelect={handleSelectGenre} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
