import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Compass,
  Film,
  Tv,
  Radio,
  Layers
} from 'lucide-react';
import { NormalizedMediaStub, NuvioAccountStatus, TrackingRecord } from '../types/index.js';
import { useRouter } from '../router/index.js';
import { api } from '../services/api.js';
import { MediaRow } from '../components/media/MediaRow.js';

interface HubViewProps {
  hubId: 'anime' | 'kdrama' | 'movie' | 'tv' | 'ott';
  nuvioStatus?: NuvioAccountStatus | null;
  isSyncingNuvio?: boolean;
  onSyncNuvio?: () => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  trackingMap?: Record<string, TrackingRecord>;
  initialOttPlatform?: string;
}

interface HubConfig {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  badge: string;
  rows: Array<{
    key: string;
    title: string;
    subtitle: string;
    type: 'movie' | 'series';
    catalogId: string;
  }>;
}

const HUBS_CONFIG: Record<string, HubConfig> = {
  anime: {
    id: 'anime',
    title: 'Anime Hub',
    subtitle: 'MAL Rankings, Trending Series & Movies',
    description: 'Consolidated anime destination featuring currently airing hits, MAL top-rated series, movies, and genre spotlights.',
    badge: 'ANIME & MAL',
    rows: [
      { key: 'trending-anime', title: 'Trending Anime', subtitle: 'Airing Today', type: 'series', catalogId: 'mal_top_airing_series' },
      { key: 'top-series-anime', title: 'Top Anime Series', subtitle: 'MAL All-Time', type: 'series', catalogId: 'mal_top_anime_series' },
      { key: 'top-movies-anime', title: 'Top Anime Movies', subtitle: 'Feature Films', type: 'movie', catalogId: 'mal_top_anime_movies' },
      { key: 'popular-anime', title: 'Most Popular Anime', subtitle: 'Fan Favorites', type: 'series', catalogId: 'mal_most_popular_series' }
    ]
  },
  kdrama: {
    id: 'kdrama',
    title: 'K-Drama Hub',
    subtitle: 'Korean Dramas, Thrillers & Romance',
    description: 'Curated Korean entertainment destination featuring trending K-dramas, romantic series, gripping thrillers, and historical epics.',
    badge: 'K-DRAMA & ASIAN',
    rows: [
      { key: 'kdrama-trending', title: 'Trending K-Dramas', subtitle: 'Popular Right Now', type: 'series', catalogId: 'genre_drama_series' },
      { key: 'kdrama-romance', title: 'Romance & Melodrama', subtitle: 'Korean Series', type: 'series', catalogId: 'genre_romance_series' },
      { key: 'kdrama-thriller', title: 'Thrillers & Mystery', subtitle: 'Edge of Your Seat', type: 'series', catalogId: 'genre_thriller_series' },
      { key: 'korean-movies', title: 'Korean Cinema', subtitle: 'Feature Films', type: 'movie', catalogId: 'streaming_apple_movies' }
    ]
  },
  movie: {
    id: 'movie',
    title: 'Movie Hub',
    subtitle: 'Blockbusters, New Releases & Top Cinema',
    description: 'Cinematic destination featuring trending theatrical releases, top-rated all-time classics, and genre-based movie catalogs.',
    badge: 'MOVIES',
    rows: [
      { key: 'trending-movies', title: 'Trending Movies Today', subtitle: 'Box Office & Streaming', type: 'movie', catalogId: 'trending_today_movies' },
      { key: 'top-movies', title: 'Top Rated Movies', subtitle: 'Critically Acclaimed', type: 'movie', catalogId: 'snoak_top100_movies' },
      { key: 'action-movies', title: 'Action Blockbusters', subtitle: 'High Adrenaline', type: 'movie', catalogId: 'genre_action_movies' },
      { key: 'sci-fi-movies', title: 'Sci-Fi & Fantasy', subtitle: 'Imaginative Worlds', type: 'movie', catalogId: 'genre_science_fiction_movies' }
    ]
  },
  tv: {
    id: 'tv',
    title: 'TV Series Hub',
    subtitle: 'Binge-Worthy Dramas, Comedies & Sci-Fi',
    description: 'Comprehensive television showcase featuring trending episodic series, returning hits, and top-rated television.',
    badge: 'TV SERIES',
    rows: [
      { key: 'trending-tv', title: 'Trending TV Shows', subtitle: 'Most Watched', type: 'series', catalogId: 'trending_today_series' },
      { key: 'top-tv', title: 'Top Rated Series', subtitle: 'All-Time Greats', type: 'series', catalogId: 'snoak_top100_series' },
      { key: 'airing-tv', title: 'Airing Today', subtitle: 'Live Broadcasts', type: 'series', catalogId: 'airing_today_series' },
      { key: 'comedy-tv', title: 'Comedy Series', subtitle: 'Laugh Out Loud', type: 'series', catalogId: 'genre_comedy_series' }
    ]
  },
  ott: {
    id: 'ott',
    title: 'OTT Hub',
    subtitle: 'Netflix, Prime Video, Disney+, Apple TV+ & More',
    description: 'Dedicated streaming platform destination with verified provider catalogs and curated platform collections.',
    badge: 'OTT PLATFORMS',
    rows: [
      { key: 'netflix-trending', title: 'Netflix Top 10', subtitle: 'Official Catalog', type: 'series', catalogId: 'fp_netflix_kids_top10_series' },
      { key: 'prime-movies', title: 'Prime Video Popular', subtitle: 'Amazon Catalog', type: 'movie', catalogId: 'fp_hulu_top10_movies' },
      { key: 'apple-originals', title: 'Apple TV+ Originals', subtitle: 'Apple Catalog', type: 'series', catalogId: 'streaming_apple_originals_series' },
      { key: 'crunchyroll-top', title: 'Crunchyroll Top 50', subtitle: 'Anime Platform', type: 'series', catalogId: 'kb_crunchyroll_top50_series' }
    ]
  },
  indian: {
    id: 'indian',
    title: 'Indian Cinema',
    subtitle: 'Bollywood, Tollywood & Regional Epics',
    description: 'Premier Indian entertainment destination featuring blockbuster hits, acclaimed dramas, and pan-Indian releases.',
    badge: 'INDIAN CINEMA',
    rows: [
      { key: 'indian-trending', title: 'Trending Indian Movies', subtitle: 'Box Office Hits', type: 'movie', catalogId: 'trending_today_movies' },
      { key: 'indian-drama', title: 'Critical Dramas & Thrillers', subtitle: 'Regional Cinema', type: 'movie', catalogId: 'genre_drama_movies' },
      { key: 'indian-series', title: 'Top Indian Series', subtitle: 'Binge-Worthy Shows', type: 'series', catalogId: 'trending_today_series' }
    ]
  },
  international: {
    id: 'international',
    title: 'International Cinema',
    subtitle: 'Global Masterpieces & European Cinema',
    description: 'Curated international cinema featuring acclaimed foreign films, festival winners, and global storytelling.',
    badge: 'INTERNATIONAL',
    rows: [
      { key: 'intl-acclaimed', title: 'Critically Acclaimed Global Films', subtitle: 'Award Winners', type: 'movie', catalogId: 'snoak_top100_movies' },
      { key: 'intl-drama', title: 'International Dramas', subtitle: 'Foreign Language', type: 'movie', catalogId: 'genre_drama_movies' },
      { key: 'intl-series', title: 'Global Series & Thrillers', subtitle: 'Worldwide Hits', type: 'series', catalogId: 'trending_today_series' }
    ]
  }
};

const OTT_PLATFORMS_LIST = [
  { id: 'netflix', name: 'Netflix', badge: 'NFX', color: 'from-red-600/20 to-black', border: 'hover:border-red-500/40' },
  { id: 'prime', name: 'Prime Video', badge: 'PRV', color: 'from-sky-600/20 to-black', border: 'hover:border-sky-500/40' },
  { id: 'disney', name: 'Disney+', badge: 'DSN', color: 'from-blue-600/20 to-black', border: 'hover:border-blue-500/40' },
  { id: 'apple', name: 'Apple TV+', badge: 'ATV', color: 'from-zinc-600/20 to-black', border: 'hover:border-white/40' },
  { id: 'crunchyroll', name: 'Crunchyroll', badge: 'CR', color: 'from-amber-600/20 to-black', border: 'hover:border-amber-500/40' },
  { id: 'peacock', name: 'Peacock', badge: 'PCK', color: 'from-emerald-600/20 to-black', border: 'hover:border-emerald-500/40' }
];

export const HubView: React.FC<HubViewProps> = ({
  hubId,
  nuvioStatus,
  isSyncingNuvio = false,
  onSyncNuvio,
  onOpenNuvio,
  onSelectMedia,
  onQuickAction,
  trackingMap = {},
  initialOttPlatform = 'netflix'
}) => {
  const { navigate } = useRouter();
  const config = HUBS_CONFIG[hubId] || HUBS_CONFIG.movie;

  const [rowsData, setRowsData] = useState<Record<string, NormalizedMediaStub[]>>({});
  const [rowsLoading, setRowsLoading] = useState(true);
  const [selectedOtt, setSelectedOtt] = useState(initialOttPlatform);

  const loadHubRows = useCallback(async (currentHubId: string, ottPlatform?: string, forceRefresh = false) => {
    setRowsLoading(true);
    const activeConfig = HUBS_CONFIG[currentHubId] || HUBS_CONFIG.movie;
    try {
      let targetRows = activeConfig.rows;
      if (currentHubId === 'ott' && ottPlatform) {
        if (ottPlatform === 'netflix') {
          targetRows = [
            { key: 'nfx-series', title: 'Netflix Top 10 Series', subtitle: 'Netflix', type: 'series', catalogId: 'fp_netflix_kids_top10_series' },
            { key: 'nfx-movies', title: 'Netflix Movies', subtitle: 'Netflix', type: 'movie', catalogId: 'fp_hulu_top10_movies' }
          ];
        } else if (ottPlatform === 'apple') {
          targetRows = [
            { key: 'apple-originals', title: 'Apple TV+ Originals', subtitle: 'Apple TV+', type: 'series', catalogId: 'streaming_apple_originals_series' },
            { key: 'apple-movies', title: 'Apple Movies', subtitle: 'Apple TV+', type: 'movie', catalogId: 'streaming_apple_movies' }
          ];
        } else if (ottPlatform === 'crunchyroll') {
          targetRows = [
            { key: 'cr-series', title: 'Crunchyroll Top Anime', subtitle: 'Crunchyroll', type: 'series', catalogId: 'kb_crunchyroll_top50_series' }
          ];
        }
      }

      const results = await Promise.allSettled(
        targetRows.map(cfg =>
          api.getXperienceCatalogItems(cfg.type, cfg.catalogId, { forceRefresh })
        )
      );

      const next: Record<string, NormalizedMediaStub[]> = {};
      targetRows.forEach((cfg, idx) => {
        const res = results[idx];
        if (res.status === 'fulfilled' && Array.isArray(res.value?.items)) {
          next[cfg.key] = res.value.items;
        } else {
          next[cfg.key] = [];
        }
      });
      setRowsData(next);
    } finally {
      setRowsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHubRows(hubId, selectedOtt, false);
  }, [hubId, selectedOtt, loadHubRows]);

  const heroItem =
    Object.values(rowsData)[0]?.find(m => m.backdropUrl || m.posterUrl) ||
    Object.values(rowsData)[0]?.[0] || {
      id: `hub-${hubId}`,
      title: config.title,
      mediaType: 'movie' as const,
      backdropUrl: '',
      posterUrl: '',
      overview: config.description,
      voteAverage: 8.5
    };

  const heroImage = heroItem.backdropUrl || heroItem.posterUrl || '';

  return (
    <div className="min-h-screen w-full max-w-[1600px] mx-auto px-3 sm:px-6 pt-3 pb-16 space-y-6 animate-smooth-in">
      {/* Cinematic Hero Banner */}
      <section className="relative rounded-3xl overflow-hidden border border-white/10 bg-[#0d0e14] shadow-2xl">
        <div className="relative min-h-[300px] sm:min-h-[360px] lg:min-h-[400px] flex flex-col justify-end p-6 sm:p-10 lg:p-12">
          {heroImage && (
            <img
              src={heroImage}
              alt={config.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-50"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#07070b] via-[#07070b]/85 to-black/20"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#07070b] via-transparent to-black/30"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 text-xs font-bold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{config.badge}</span>
              </span>

              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black font-display text-white tracking-tight leading-tight">
                {config.title}
              </h1>

              <p className="text-xs sm:text-sm text-stone-300 max-w-xl leading-relaxed">
                {config.description}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/catalogs')}
                  className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs flex items-center gap-1.5 shadow-lg transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Browse All Catalogs</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/collections')}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/15 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-3.5 h-3.5 text-sky-400" />
                  <span>Xperience Collection</span>
                </button>
              </div>
            </div>

            {/* Hub Switcher Pill Bar */}
            <div className="flex flex-wrap items-center gap-2 bg-black/60 backdrop-blur-md p-2 rounded-2xl border border-white/10 shrink-0">
              {[
                { id: 'movie', label: 'Movie Hub', icon: Film, route: '/movie' },
                { id: 'tv', label: 'TV Hub', icon: Tv, route: '/tv' },
                { id: 'anime', label: 'Anime Hub', icon: Sparkles, route: '/anime' },
                { id: 'kdrama', label: 'K-Drama', icon: Radio, route: '/kdrama' },
                { id: 'indian', label: 'Indian Cinema', icon: Sparkles, route: '/indian' },
                { id: 'international', label: 'International', icon: Compass, route: '/international' },
                { id: 'ott', label: 'OTT Hub', icon: Tv, route: '/ott' }
              ].map(tab => {
                const Icon = tab.icon;
                const active = hubId === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => navigate(tab.route)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-amber-400 text-zinc-950 shadow-md'
                        : 'text-stone-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* OTT Platform Sub-bar (if hubId === 'ott') */}
        {hubId === 'ott' && (
          <div className="relative z-10 px-6 py-3 border-t border-white/10 bg-black/50 backdrop-blur-md flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-xs font-semibold text-stone-400 pr-2">Platforms:</span>
            {OTT_PLATFORMS_LIST.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedOtt(p.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                  selectedOtt === p.id
                    ? 'bg-amber-400 text-zinc-950 border-amber-400 shadow-md'
                    : 'bg-white/5 text-stone-300 border-white/10 hover:bg-white/10 hover:text-white'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Curated Horizontal Content Rows */}
      <div className="space-y-1">
        {(hubId === 'ott'
          ? (selectedOtt === 'netflix'
              ? [{ key: 'nfx-series', title: 'Netflix Top 10 Series', subtitle: 'Netflix', type: 'series' as const, catalogId: 'fp_netflix_kids_top10_series' },
                 { key: 'nfx-movies', title: 'Netflix Movies', subtitle: 'Netflix', type: 'movie' as const, catalogId: 'fp_hulu_top10_movies' }]
              : selectedOtt === 'apple'
              ? [{ key: 'apple-originals', title: 'Apple TV+ Originals', subtitle: 'Apple TV+', type: 'series' as const, catalogId: 'streaming_apple_originals_series' },
                 { key: 'apple-movies', title: 'Apple Movies', subtitle: 'Apple TV+', type: 'movie' as const, catalogId: 'streaming_apple_movies' }]
              : [{ key: 'cr-series', title: 'Crunchyroll Top Anime', subtitle: 'Crunchyroll', type: 'series' as const, catalogId: 'kb_crunchyroll_top50_series' }])
          : config.rows
        ).map(cfg => (
          <MediaRow
            key={cfg.key}
            title={cfg.title}
            subtitle={cfg.subtitle}
            items={rowsData[cfg.key] || []}
            trackingMap={trackingMap}
            aspectRatio="backdrop"
            isLoading={rowsLoading && !(rowsData[cfg.key]?.length)}
            onSelect={onSelectMedia}
            onQuickAction={onQuickAction}
            onOpenNuvio={onOpenNuvio}
            onSeeMore={() =>
              navigate(`/see-all/xperience/${cfg.type}/${encodeURIComponent(cfg.catalogId)}`, {
                state: {
                  title: cfg.title,
                  subtitle: cfg.subtitle,
                  items: rowsData[cfg.key] || [],
                  backTo: window.location.pathname
                }
              })
            }
          />
        ))}
      </div>
    </div>
  );
};
