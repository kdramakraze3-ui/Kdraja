import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Film,
  Flame,
  MessageSquare,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
  Volume2,
  X,
  Eye,
  ThumbsUp,
  AlertCircle
} from 'lucide-react';
import { useRouter } from '../router/index.js';
import { api } from '../services/api.js';
import {
  BuzzCategoryFilter,
  BuzzContentType,
  NewsHubEventContext,
  NewsHubItem,
  NewsHubResponse
} from '../types/index.js';
import { recordRecentDestination } from '../utils/recentDestinations.js';
import { NewsArticleReaderModal } from '../components/buzz/NewsArticleReaderModal.js';

const STORAGE_KEY_BUZZ_CACHE = 'pineapple_buzz_feed_cache_v4';
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

function formatRelativeTime(isoString?: string): string {
  if (!isoString) return 'recently';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return 'recently';
  const diffMs = Date.now() - ts;
  if (diffMs < 60 * 1000) return 'just now';
  const mins = Math.floor(diffMs / (60 * 1000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function formatNextSyncWindow(nextIso?: string): string {
  if (!nextIso) return 'in 6h';
  const ts = Date.parse(nextIso);
  if (!Number.isFinite(ts)) return 'in 6h';
  const diffMs = Math.max(0, ts - Date.now());
  const mins = Math.ceil(diffMs / (60 * 1000));
  if (mins <= 1) return 'due now';
  if (mins < 60) return `in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `in ${hrs}h ${remMins}m` : `in ${hrs}h`;
}

interface BuzzMediaArtworkProps {
  src?: string;
  alt: string;
  publisher: string;
  accentColor: string;
  category: string;
  contentType?: BuzzContentType;
  hasVideo?: boolean;
  tall?: boolean;
  onPlayClick?: () => void;
}

const BuzzMediaArtwork: React.FC<BuzzMediaArtworkProps> = ({
  src,
  alt,
  publisher,
  accentColor,
  category,
  contentType,
  hasVideo = false,
  tall = false,
  onPlayClick
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const fallbackBackground = (
    <div
      className={`relative w-full overflow-hidden flex flex-col justify-between p-6 select-none bg-[#090b10] ${
        tall ? 'h-64 sm:h-80 lg:h-full min-h-[280px]' : 'aspect-[16/9]'
      }`}
      style={{
        backgroundImage: `radial-gradient(ellipse 90% 80% at 80% 20%, ${accentColor}25 0%, transparent 70%), linear-gradient(135deg, #10131d 0%, #050609 100%)`
      }}
    >
      <div className="flex items-center justify-between text-xs text-stone-400">
        <span className="font-semibold tracking-wider uppercase text-stone-300">{category}</span>
        {contentType === 'trailer' ? (
          <Film className="w-4 h-4 text-[#f5b800]" />
        ) : contentType === 'interview' || contentType === 'podcast' ? (
          <Volume2 className="w-4 h-4 text-sky-400" />
        ) : contentType === 'theory' ? (
          <MessageSquare className="w-4 h-4 text-purple-400" />
        ) : (
          <Flame className="w-4 h-4 text-amber-400" />
        )}
      </div>
      <div className="space-y-1">
        <div
          className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight"
          style={{ color: accentColor }}
        >
          {publisher}
        </div>
        <p className="text-xs text-stone-400 line-clamp-1">{alt}</p>
      </div>
    </div>
  );

  if (!src || failed) {
    return (
      <div className="relative group">
        {fallbackBackground}
        {hasVideo && onPlayClick && (
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onPlayClick();
            }}
            aria-label="Play video preview"
            className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-black/75 hover:bg-[#f5b800] text-white hover:text-black flex items-center justify-center transition-transform hover:scale-110 cursor-pointer shadow-lg"
          >
            <Play className="w-5 h-5 fill-current ml-0.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#090b10] ${
        tall ? 'h-64 sm:h-80 lg:h-full min-h-[280px]' : 'aspect-[16/9]'
      }`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-500 ease-out"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#090b10] via-[#090b10]/30 to-transparent pointer-events-none"
      />
      {hasVideo && onPlayClick && (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            onPlayClick();
          }}
          aria-label="Play video preview"
          className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-black/70 hover:bg-[#f5b800] text-white hover:text-zinc-950 flex items-center justify-center transition-all hover:scale-110 cursor-pointer shadow-xl backdrop-blur-sm border border-white/20 hover:border-transparent z-10"
        >
          <Play className="w-5 h-5 fill-current ml-0.5" />
        </button>
      )}
    </div>
  );
};

export const BuzzView: React.FC = () => {
  const { navigate, query } = useRouter();

  const [feed, setFeed] = useState<NewsHubResponse | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_BUZZ_CACHE);
      if (raw) {
        const parsed = JSON.parse(raw) as NewsHubResponse;
        if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState<boolean>(() => !feed);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters
  const validCategories: BuzzCategoryFilter[] = [
    'All',
    'Movies',
    'TV',
    'Anime',
    'Celebrities',
    'Interviews',
    'Podcasts',
    'Reddit',
    'Trailers'
  ];
  const initialCat = validCategories.includes(query.category as BuzzCategoryFilter)
    ? (query.category as BuzzCategoryFilter)
    : 'All';
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<BuzzCategoryFilter>(initialCat);
  const [selectedSource, setSelectedSource] = useState<string>('All');
  const [selectedEventId, setSelectedEventId] = useState<string>(() => query.eventId || 'all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlySpeculation, setOnlySpeculation] = useState<boolean>(false);
  const [, setClockTick] = useState(0);

  // Unified In-App Reader / Video Modal
  const [activeReaderItem, setActiveReaderItem] = useState<NewsHubItem | null>(null);

  const loadBuzzFeed = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(prev => prev && !feed);
    }
    setErrorMessage(null);

    try {
      const data = await api.getNewsHub({ refresh: forceRefresh });
      setFeed(data);
      try {
        localStorage.setItem(STORAGE_KEY_BUZZ_CACHE, JSON.stringify(data));
      } catch {
        // ignore
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to sync entertainment culture feed right now.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [feed]);

  useEffect(() => {
    recordRecentDestination({
      id: 'buzz',
      type: 'buzz',
      title: 'BUZZ',
      subtitle: "What's happening in entertainment",
      path: '/buzz'
    });

    const lastSyncMs = feed?.lastSyncedAt ? Date.parse(feed.lastSyncedAt) : 0;
    const isStale = !lastSyncMs || Date.now() - lastSyncMs >= SIX_HOURS_MS;
    loadBuzzFeed(isStale && Boolean(feed));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setClockTick(t => t + 1);
      if (feed?.nextRefreshAt) {
        const nextMs = Date.parse(feed.nextRefreshAt);
        if (Number.isFinite(nextMs) && Date.now() >= nextMs && !isRefreshing) {
          loadBuzzFeed(true);
        }
      }
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, [feed?.nextRefreshAt, isRefreshing, loadBuzzFeed]);

  useEffect(() => {
    if (query.eventId) {
      setSelectedEventId(query.eventId);
    }
    if (query.category && validCategories.includes(query.category as BuzzCategoryFilter)) {
      setActiveCategoryFilter(query.category as BuzzCategoryFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.eventId, query.category]);

  const items: NewsHubItem[] = feed?.items || [];
  const activeEvents: NewsHubEventContext[] = feed?.activeEvents || [];

  useEffect(() => {
    if (query.articleId && items.length > 0) {
      const matched = items.find(i => i.id === query.articleId);
      if (matched) setActiveReaderItem(matched);
    }
  }, [query.articleId, items]);

  const relatedStoriesForReader = useMemo(() => {
    if (!activeReaderItem) return [];
    const sameCategoryOrEvent = items.filter(
      i =>
        i.id !== activeReaderItem.id &&
        ((activeReaderItem.eventId && i.eventId === activeReaderItem.eventId) ||
          i.category === activeReaderItem.category ||
          i.publisher === activeReaderItem.publisher)
    );
    const fallback = items.filter(i => i.id !== activeReaderItem.id);
    const merged = [...sameCategoryOrEvent, ...fallback];
    const deduped: NewsHubItem[] = [];
    const seen = new Set<string>();
    for (const candidate of merged) {
      if (!seen.has(candidate.id)) {
        seen.add(candidate.id);
        deduped.push(candidate);
      }
      if (deduped.length >= 3) break;
    }
    return deduped;
  }, [activeReaderItem, items]);

  // Publisher source filters
  const sourceOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.publisher, (counts.get(item.publisher) || 0) + 1);
    }
    const sorted = Array.from(counts.entries())
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
    return ['All', ...sorted];
  }, [items]);

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<BuzzCategoryFilter, number> = {
      All: items.length,
      Movies: 0,
      TV: 0,
      Anime: 0,
      Celebrities: 0,
      Interviews: 0,
      Podcasts: 0,
      Reddit: 0,
      Trailers: 0
    };

    for (const item of items) {
      const cat = (item.category || '').toLowerCase();
      const title = (item.title || '').toLowerCase();
      const pub = (item.publisher || '').toLowerCase();
      const type = item.contentType;

      if (type === 'trailer' || cat.includes('trailer') || title.includes('trailer')) {
        counts.Trailers++;
      }
      if (type === 'interview' || cat.includes('interview') || title.includes('interview') || title.includes('actors on actors')) {
        counts.Interviews++;
      }
      if (type === 'podcast' || cat.includes('podcast') || title.includes('podcast')) {
        counts.Podcasts++;
      }
      if (type === 'theory' || item.isSpeculation || pub.includes('reddit') || title.includes('theory')) {
        counts.Reddit++;
      }
      if (
        pub.includes('anime') ||
        cat.includes('anime') ||
        title.includes('anime') ||
        title.includes('manga') ||
        title.includes('ghibli') ||
        title.includes('demon slayer') ||
        title.includes('solo leveling') ||
        title.includes('one piece')
      ) {
        counts.Anime++;
      }
      if (
        type === 'celebrity' ||
        cat.includes('celebrity') ||
        cat.includes('casting') ||
        title.includes('cast') ||
        title.includes('joins') ||
        title.includes('director') ||
        title.includes('awards')
      ) {
        counts.Celebrities++;
      }
      if (
        item.mediaType === 'movie' ||
        cat.includes('cinema') ||
        cat.includes('box office') ||
        cat.includes('movie') ||
        title.includes('movie') ||
        title.includes('film')
      ) {
        counts.Movies++;
      }
      if (
        item.mediaType === 'tv' ||
        cat.includes('series') ||
        cat.includes('tv') ||
        cat.includes('streaming') ||
        title.includes('season') ||
        title.includes('series') ||
        title.includes('episode')
      ) {
        counts.TV++;
      }
    }

    return counts;
  }, [items]);

  // Main filter calculation
  const filteredStories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return items.filter(item => {
      // Category tab filter
      if (activeCategoryFilter !== 'All') {
        const cat = (item.category || '').toLowerCase();
        const title = (item.title || '').toLowerCase();
        const pub = (item.publisher || '').toLowerCase();
        const type = item.contentType;

        if (activeCategoryFilter === 'Trailers') {
          if (type !== 'trailer' && !cat.includes('trailer') && !title.includes('trailer')) return false;
        } else if (activeCategoryFilter === 'Interviews') {
          if (type !== 'interview' && !cat.includes('interview') && !title.includes('interview')) return false;
        } else if (activeCategoryFilter === 'Podcasts') {
          if (type !== 'podcast' && !cat.includes('podcast') && !title.includes('podcast')) return false;
        } else if (activeCategoryFilter === 'Reddit') {
          if (type !== 'theory' && !item.isSpeculation && !pub.includes('reddit') && !title.includes('theory')) return false;
        } else if (activeCategoryFilter === 'Anime') {
          if (
            !pub.includes('anime') &&
            !cat.includes('anime') &&
            !title.includes('anime') &&
            !title.includes('manga') &&
            !title.includes('demon slayer') &&
            !title.includes('solo leveling') &&
            !title.includes('one piece')
          ) {
            return false;
          }
        } else if (activeCategoryFilter === 'Celebrities') {
          if (
            type !== 'celebrity' &&
            !cat.includes('celebrity') &&
            !cat.includes('casting') &&
            !title.includes('cast') &&
            !title.includes('joins') &&
            !title.includes('director')
          ) {
            return false;
          }
        } else if (activeCategoryFilter === 'Movies') {
          if (item.mediaType !== 'movie' && !cat.includes('movie') && !title.includes('movie') && !title.includes('film')) {
            return false;
          }
        } else if (activeCategoryFilter === 'TV') {
          if (item.mediaType !== 'tv' && !cat.includes('tv') && !cat.includes('series') && !title.includes('season')) {
            return false;
          }
        }
      }

      // Publisher filter
      if (selectedSource !== 'All' && item.publisher !== selectedSource) {
        return false;
      }

      // Event filter
      if (selectedEventId !== 'all' && item.eventId !== selectedEventId) {
        return false;
      }

      // Speculation filter
      if (onlySpeculation && !item.isSpeculation && item.contentType !== 'theory') {
        return false;
      }

      // Free text search
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.publisher} ${item.category} ${item.eventTitle || ''} ${item.titleMatch?.title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [items, activeCategoryFilter, selectedSource, selectedEventId, onlySpeculation, searchQuery]);

  // Categorized slices for editorial layout
  const isDefaultView =
    activeCategoryFilter === 'All' &&
    selectedSource === 'All' &&
    selectedEventId === 'all' &&
    !onlySpeculation &&
    !searchQuery.trim();

  const featuredStory = isDefaultView && filteredStories.length > 0 ? filteredStories[0] : null;

  const trendingNow = useMemo(() => {
    if (!isDefaultView) return [];
    return filteredStories
      .filter(i => i.id !== featuredStory?.id)
      .slice(0, 4);
  }, [filteredStories, featuredStory, isDefaultView]);

  const trailersSection = useMemo(() => {
    if (!isDefaultView) return [];
    return items
      .filter(i => i.contentType === 'trailer' || i.videoEmbedUrl)
      .slice(0, 4);
  }, [items, isDefaultView]);

  const interviewsSection = useMemo(() => {
    if (!isDefaultView) return [];
    return items
      .filter(i => (i.contentType === 'interview' || i.contentType === 'podcast') && i.id !== featuredStory?.id)
      .slice(0, 4);
  }, [items, featuredStory, isDefaultView]);

  const theoriesSection = useMemo(() => {
    if (!isDefaultView && selectedEventId === 'all') return [];
    return items
      .filter(
        i =>
          (i.contentType === 'theory' || i.isSpeculation) &&
          i.id !== featuredStory?.id &&
          (selectedEventId === 'all' || i.eventId === selectedEventId)
      )
      .slice(0, 8);
  }, [items, featuredStory, isDefaultView, selectedEventId]);

  const gridArticles = useMemo(() => {
    if (!isDefaultView) return filteredStories;
    const seenIds = new Set([
      featuredStory?.id,
      ...trendingNow.map(i => i.id),
      ...trailersSection.map(i => i.id),
      ...interviewsSection.map(i => i.id),
      ...theoriesSection.map(i => i.id)
    ]);
    return filteredStories.filter(i => !seenIds.has(i.id));
  }, [filteredStories, isDefaultView, featuredStory, trendingNow, trailersSection, interviewsSection, theoriesSection]);

  const openTitleDetails = (item: NewsHubItem) => {
    const tmdbId = item.titleMatch?.tmdbId || item.tmdbId;
    const mediaType = item.titleMatch?.mediaType || item.mediaType || 'movie';
    if (tmdbId) {
      navigate(`/details/${mediaType}/tmdb-${mediaType}-${tmdbId}`);
    } else if (item.eventId) {
      navigate(`/?eventId=${encodeURIComponent(item.eventId)}&focusEventHub=1#home-event-hub`);
    }
  };

  const categoryFilterList: BuzzCategoryFilter[] = [
    'All',
    'Movies',
    'TV',
    'Anime',
    'Celebrities',
    'Interviews',
    'Podcasts',
    'Reddit',
    'Trailers'
  ];

  return (
    <div className="min-h-screen bg-[#050507] text-zinc-100 pb-32 px-4 sm:px-8 pt-6 max-w-7xl mx-auto space-y-8 animate-fade-in">
      {/* 1. EDITORIAL MASTHEAD */}
      <header className="rounded-2xl bg-[#090b10] border border-white/10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6 shadow-2xl relative overflow-hidden">
        {/* Subtle background glow */}
        <div
          aria-hidden="true"
          className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#f5b800]/10 blur-3xl pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-purple-600/10 blur-3xl pointer-events-none"
        />

        <div className="space-y-3 max-w-3xl relative z-10">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-400 tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#f5b800]">
              <Flame className="w-3.5 h-3.5 fill-current" />
              <span>NEWS HUB · BUZZ</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-stone-300 font-medium">In-App Entertainment Reader &amp; Fandom Hub</span>
            {feed?.lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Updated {formatRelativeTime(feed.lastSyncedAt)}</span>
                <span aria-hidden="true">·</span>
                <span>Next sync {formatNextSyncWindow(feed.nextRefreshAt)}</span>
              </>
            )}
          </div>

          <div className="space-y-1">
            <h1 className="text-4xl sm:text-6xl font-black font-display tracking-tight text-white uppercase text-balance">
              BUZZ
            </h1>
            <p className="text-base sm:text-xl font-semibold text-[#f5b800] tracking-tight">
              What&apos;s happening in entertainment.
            </p>
          </div>

          <p className="text-xs sm:text-sm text-stone-300 leading-relaxed max-w-2xl text-balance">
            Trailers, actor interviews, podcasts, Reddit fan theories, breaking castings, and fandom conversations across cinema, television, and anime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0 relative z-10">
          <button
            type="button"
            onClick={() => navigate('/?focusEventHub=1#home-event-hub')}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-stone-100 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Home Event Planner</span>
          </button>

          <button
            type="button"
            onClick={() => loadBuzzFeed(true)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-[#f5b800] hover:bg-amber-300 disabled:opacity-60 text-zinc-950 text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-md active:scale-95"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Syncing BUZZ Feeds...' : 'Sync BUZZ Now'}</span>
          </button>
        </div>
      </header>

      {/* 2. CATEGORY CHIP FILTERS */}
      <nav aria-label="BUZZ Categories" className="space-y-4">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 p-1 bg-[#090b10] border border-white/10 rounded-2xl">
          {categoryFilterList.map(cat => {
            const isActive = activeCategoryFilter === cat;
            const count = categoryCounts[cat] || 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategoryFilter(cat)}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
                  isActive
                    ? 'bg-[#f5b800] text-zinc-950 shadow-md scale-[1.02]'
                    : 'bg-transparent text-stone-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                    isActive ? 'bg-zinc-950/20 text-zinc-950 font-extrabold' : 'bg-white/[0.08] text-stone-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Event Planner Sync Strip: filter theories, podcasts & cast news per Event Hub event */}
        {activeEvents.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <span className="text-[11px] font-mono uppercase tracking-wider text-stone-400 shrink-0 pr-1">
              Event Filter:
            </span>
            <button
              type="button"
              onClick={() => setSelectedEventId('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedEventId === 'all'
                  ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                  : 'bg-[#090b10] border-white/10 text-stone-400 hover:text-white'
              }`}
            >
              All Events
            </button>
            {activeEvents.map(ev => {
              const isSelected = selectedEventId === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEventId(isSelected ? 'all' : ev.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-bold'
                      : 'bg-[#090b10] border-white/10 text-stone-300 hover:text-white hover:border-white/25'
                  }`}
                >
                  <span className="truncate max-w-[180px]">{ev.title}</span>
                  {ev.articleCount > 0 && (
                    <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                      {ev.articleCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Search, Source Filter & Speculation Toggle */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by Source"
              value={selectedSource}
              onChange={e => setSelectedSource(e.target.value)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#090b10] border border-white/10 text-xs sm:text-sm text-stone-200 focus:border-[#f5b800] focus:outline-none cursor-pointer"
            >
              {sourceOptions.map(src => (
                <option key={src} value={src} className="bg-[#090b10] text-white">
                  {src === 'All' ? 'All Sources & Feeds' : src}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnlySpeculation(prev => !prev)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                onlySpeculation
                  ? 'bg-purple-900/30 border-purple-500/70 text-purple-200'
                  : 'bg-[#090b10] border-white/10 text-stone-400 hover:text-stone-200 hover:border-white/20'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 text-purple-400" />
              <span>Fan Theories Only</span>
            </button>

            {selectedEventId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedEventId('all')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#f5b800]/15 text-[#f5b800] border border-[#f5b800]/40 text-xs font-semibold cursor-pointer flex items-center gap-1"
              >
                <span>Clear Event Filter</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <label className="relative flex-1 max-w-md">
            <span className="sr-only">Search BUZZ</span>
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search stories, interviews, actors, theories..."
              className="w-full min-h-[38px] pl-10 pr-4 py-2 rounded-xl bg-[#090b10] border border-white/10 focus:border-[#f5b800] focus:outline-none text-xs sm:text-sm text-white placeholder:text-stone-500"
            />
          </label>
        </div>
      </nav>

      {/* ERROR NOTICE */}
      {errorMessage && (
        <div className="rounded-xl bg-rose-950/40 border border-rose-500/40 p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => loadBuzzFeed(true)}
            className="min-h-[36px] px-4 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* SKELETON LOADING STATE */}
      {isLoading && items.length === 0 ? (
        <div className="space-y-6 animate-pulse">
          <div className="rounded-2xl bg-[#090b10] border border-white/10 h-80 w-full" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map(n => (
              <div key={n} className="rounded-2xl bg-[#090b10] border border-white/10 h-64" />
            ))}
          </div>
        </div>
      ) : filteredStories.length === 0 ? (
        /* EMPTY STATE */
        <div className="rounded-2xl bg-[#090b10] border border-white/10 p-12 text-center space-y-4">
          <Flame className="w-10 h-10 text-stone-600 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-xl font-bold font-display text-white">No BUZZ stories matched your filters</h2>
            <p className="text-sm text-stone-400 max-w-md mx-auto">
              Try adjusting your category selection, clearing search keywords, or synchronizing live feeds.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setActiveCategoryFilter('All');
                setSelectedSource('All');
                setSelectedEventId('all');
                setOnlySpeculation(false);
                setSearchQuery('');
              }}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={() => loadBuzzFeed(true)}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              Sync BUZZ Now
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-12">
          {/* 3. FEATURED STORY (CINEMATIC LEAD CARD) */}
          {featuredStory && (
            <section aria-label="Featured BUZZ Story">
              <article className="group rounded-2xl bg-[#090b10] border border-white/10 hover:border-white/25 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch transition-colors shadow-2xl">
                <div className="lg:col-span-7 overflow-hidden relative">
                  <BuzzMediaArtwork
                    src={featuredStory.imageUrl}
                    alt={featuredStory.title}
                    publisher={featuredStory.publisher}
                    accentColor={featuredStory.accentColor}
                    category={featuredStory.category}
                    contentType={featuredStory.contentType}
                    hasVideo={Boolean(featuredStory.videoEmbedUrl)}
                    tall
                    onPlayClick={() => setActiveReaderItem(featuredStory)}
                  />
                </div>

                <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
                  <div className="space-y-3.5">
                    {/* Unboxed Metadata Header (Anti-Slop Zero-Pill) */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-400 tabular-nums">
                      <span className="font-bold text-zinc-200 tracking-wider uppercase">
                        Featured Story
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-stone-300" style={{ color: featuredStory.accentColor }}>
                        {featuredStory.publisher}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{featuredStory.dateLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{featuredStory.readTime}</span>
                    </div>

                    {/* Headline */}
                    <h2 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-white leading-snug text-balance">
                      <button
                        type="button"
                        onClick={() => setActiveReaderItem(featuredStory)}
                        className="text-left group-hover:text-zinc-200 transition-colors cursor-pointer"
                      >
                        {featuredStory.title}
                      </button>
                    </h2>

                    {/* Summary */}
                    <p className="text-sm text-stone-300 leading-relaxed line-clamp-4">
                      {featuredStory.summary}
                    </p>

                    {/* Smart Title Connection */}
                    {featuredStory.titleMatch && (
                      <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          {featuredStory.titleMatch.mediaType === 'tv' ? (
                            <Tv className="w-4 h-4 text-sky-400 shrink-0" />
                          ) : (
                            <Film className="w-4 h-4 text-[#f5b800] shrink-0" />
                          )}
                          <div className="text-xs">
                            <span className="text-stone-400">Connected in Pineapple+: </span>
                            <span className="font-bold text-white">{featuredStory.titleMatch.title}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openTitleDetails(featuredStory)}
                          className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-[#f5b800] hover:text-black text-xs font-semibold text-stone-200 transition-colors shrink-0 cursor-pointer"
                        >
                          View Title
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Actions (100% In-App) */}
                  <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/10">
                    {featuredStory.videoEmbedUrl ? (
                      <button
                        type="button"
                        onClick={() => setActiveReaderItem(featuredStory)}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-[#f5b800] hover:bg-amber-300 text-zinc-950 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current shrink-0" />
                        <span>Watch In App</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveReaderItem(featuredStory)}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-[#f5b800] hover:bg-amber-300 text-zinc-950 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4 shrink-0" />
                        <span>Read Full Story</span>
                      </button>
                    )}

                    {featuredStory.eventId && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/?eventId=${encodeURIComponent(featuredStory.eventId!)}&focusEventHub=1#home-event-hub`
                          )
                        }
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <span>View in Event Hub</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            </section>
          )}

          {/* 4. TRENDING NOW SECTION */}
          {trendingNow.length > 0 && (
            <section aria-label="Trending in Entertainment" className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-[#f5b800]" />
                  <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight text-white uppercase">
                    Trending Now
                  </h2>
                  <span className="text-xs text-stone-400 hidden sm:inline">
                    · What&apos;s gaining attention right now
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {trendingNow.map(item => (
                  <article
                    key={item.id}
                    onClick={() => setActiveReaderItem(item)}
                    className="group rounded-2xl bg-[#090b10] border border-white/10 hover:border-white/25 overflow-hidden flex flex-col justify-between transition-colors cursor-pointer"
                  >
                    <div>
                      <BuzzMediaArtwork
                        src={item.imageUrl}
                        alt={item.title}
                        publisher={item.publisher}
                        accentColor={item.accentColor}
                        category={item.category}
                        contentType={item.contentType}
                        hasVideo={Boolean(item.videoEmbedUrl)}
                        onPlayClick={() => setActiveReaderItem(item)}
                      />
                      <div className="p-4 space-y-2">
                        {/* Unboxed kicker */}
                        <div className="flex items-center justify-between text-[11px] text-stone-400 tabular-nums">
                          <span className="font-semibold" style={{ color: item.accentColor }}>
                            {item.publisher}
                          </span>
                          <span>{formatRelativeTime(item.publishedAt)}</span>
                        </div>

                        <h3 className="text-sm font-bold font-display text-white line-clamp-2 leading-snug group-hover:text-amber-300 transition-colors">
                          {item.title}
                        </h3>

                        {item.engagement?.views && (
                          <div className="flex items-center gap-1.5 text-[11px] text-stone-400 pt-0.5">
                            <Eye className="w-3.5 h-3.5 text-stone-500" />
                            <span>{item.engagement.views}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {item.titleMatch && (
                      <div className="px-4 pb-3 pt-1 border-t border-white/5 flex items-center justify-between text-[11px]">
                        <span className="text-stone-400 truncate max-w-[140px]">
                          {item.titleMatch.title}
                        </span>
                        <span className="text-[#f5b800] font-semibold">Pineapple+</span>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 5. TRAILERS & FIRST LOOKS SECTION */}
          {trailersSection.length > 0 && (
            <section aria-label="Trailers & First Looks" className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Film className="w-4 h-4 text-[#f5b800]" />
                  <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight text-white uppercase">
                    Trailers &amp; First Looks
                  </h2>
                  <span className="text-xs text-stone-400 hidden sm:inline">
                    · New sneak peeks, teasers &amp; clips
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCategoryFilter('Trailers')}
                  className="text-xs font-bold text-[#f5b800] hover:text-amber-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <span>See all trailers</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {trailersSection.map(item => (
                  <article
                    key={item.id}
                    className="group rounded-2xl bg-[#090b10] border border-white/10 hover:border-amber-400/40 overflow-hidden flex flex-col justify-between transition-all"
                  >
                    <div>
                      <BuzzMediaArtwork
                        src={item.imageUrl}
                        alt={item.title}
                        publisher={item.publisher}
                        accentColor={item.accentColor}
                        category={item.category}
                        contentType="trailer"
                        hasVideo
                        onPlayClick={() => setActiveReaderItem(item)}
                      />
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-stone-400 tabular-nums">
                          <span className="font-bold text-[#f5b800]">TRAILER</span>
                          {item.engagement?.views ? (
                            <span className="flex items-center gap-1 text-stone-300">
                              <Eye className="w-3 h-3 text-stone-400" />
                              <span>{item.engagement.views}</span>
                            </span>
                          ) : (
                            <span>{formatRelativeTime(item.publishedAt)}</span>
                          )}
                        </div>

                        <h3
                          onClick={() => setActiveReaderItem(item)}
                          className="text-sm font-bold font-display text-white line-clamp-2 leading-snug group-hover:text-amber-300 transition-colors cursor-pointer"
                        >
                          {item.title}
                        </h3>
                      </div>
                    </div>

                    <div className="p-4 pt-1 flex items-center justify-between gap-2 border-t border-white/5">
                      <button
                        type="button"
                        onClick={() => setActiveReaderItem(item)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-white hover:text-[#f5b800] transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play In App</span>
                      </button>

                      {item.titleMatch && (
                        <button
                          type="button"
                          onClick={() => openTitleDetails(item)}
                          className="text-[11px] text-stone-400 hover:text-white transition-colors cursor-pointer underline-offset-2 hover:underline"
                        >
                          View Title
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 6. REDDIT & FAN THEORIES (DISTINCTLY STYLED SPECULATION AREA) */}
          {theoriesSection.length > 0 && (
            <section aria-label="Reddit & Fan Theories" className="space-y-4 p-6 rounded-2xl bg-gradient-to-br from-purple-950/20 via-[#090b10] to-[#090b10] border border-purple-500/20 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-purple-500/15 pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-purple-400" />
                    <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight text-white uppercase">
                      Reddit Discussions &amp; Fan Theories
                    </h2>
                  </div>
                  <p className="text-xs text-purple-200/70">
                    Community speculation, Easter eggs, predictions, and hidden details. Identified as community discussion, not confirmed official canon.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCategoryFilter('Reddit')}
                  className="text-xs font-bold text-purple-300 hover:text-purple-100 transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  <span>All Theories</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {theoriesSection.map(item => (
                  <article
                    key={item.id}
                    onClick={() => setActiveReaderItem(item)}
                    className="group rounded-xl bg-black/40 border border-purple-500/20 hover:border-purple-400/50 p-4 flex flex-col justify-between gap-4 transition-all cursor-pointer"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-purple-300/80 font-mono">
                        <span className="font-bold text-purple-400">
                          {item.communitySource || 'r/FanTheories'}
                        </span>
                        <span>{formatRelativeTime(item.publishedAt)}</span>
                      </div>

                      <h3 className="text-sm font-bold font-display text-white line-clamp-3 leading-snug group-hover:text-purple-200 transition-colors">
                        {item.title}
                      </h3>

                      <p className="text-xs text-stone-400 line-clamp-3 leading-relaxed">
                        {item.summary}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-purple-500/15 flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-2 text-stone-400">
                        {item.engagement?.upvotes && (
                          <span className="flex items-center gap-1 text-purple-300">
                            <ThumbsUp className="w-3 h-3" />
                            <span>{item.engagement.upvotes}</span>
                          </span>
                        )}
                        <span className="text-purple-400/80 font-mono text-[10px] uppercase">
                          Speculation
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          setActiveReaderItem(item);
                        }}
                        className="text-purple-200 hover:text-white flex items-center gap-1 text-xs font-semibold cursor-pointer"
                      >
                        <span>Read Thread</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 7. INTERVIEWS & PODCASTS SECTION */}
          {interviewsSection.length > 0 && (
            <section aria-label="Interviews & Podcasts" className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-sky-400" />
                  <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight text-white uppercase">
                    Interviews &amp; Podcasts
                  </h2>
                  <span className="text-xs text-stone-400 hidden sm:inline">
                    · Actor roundtables, director breakdowns &amp; audio deep dives
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCategoryFilter('Interviews')}
                  className="text-xs font-bold text-sky-400 hover:text-sky-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <span>See all interviews</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {interviewsSection.map(item => (
                  <article
                    key={item.id}
                    onClick={() => setActiveReaderItem(item)}
                    className="group rounded-2xl bg-[#090b10] border border-white/10 hover:border-sky-400/40 overflow-hidden flex flex-col justify-between transition-all cursor-pointer"
                  >
                    <div>
                      <BuzzMediaArtwork
                        src={item.imageUrl}
                        alt={item.title}
                        publisher={item.publisher}
                        accentColor={item.accentColor}
                        category={item.category}
                        contentType="interview"
                        hasVideo={Boolean(item.videoEmbedUrl)}
                        onPlayClick={() => setActiveReaderItem(item)}
                      />
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-stone-400 tabular-nums">
                          <span className="font-bold text-sky-400 uppercase tracking-wider">
                            {item.contentType === 'podcast' ? 'Podcast' : 'Interview'}
                          </span>
                          <span>{item.readTime}</span>
                        </div>

                        <h3 className="text-sm font-bold font-display text-white line-clamp-2 leading-snug group-hover:text-sky-200 transition-colors">
                          {item.title}
                        </h3>
                      </div>
                    </div>

                    <div className="p-4 pt-1 flex items-center justify-between gap-2 border-t border-white/5 text-xs">
                      <span className="text-stone-400 truncate">{item.publisher}</span>
                      <span className="text-sky-400 font-semibold flex items-center gap-1 shrink-0">
                        {item.audioUrl ? 'Listen' : item.videoEmbedUrl ? 'Watch' : 'Read'} <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 8. MAIN BUZZ STORY GRID (EXPLORE MORE & ALL CATEGORIES) */}
          <section aria-label="More Entertainment Stories" className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#f5b800]" />
                <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight text-white uppercase">
                  {activeCategoryFilter === 'All' ? 'More Entertainment Stories' : `${activeCategoryFilter} Stories`}
                </h2>
                <span className="text-xs text-stone-400 tabular-nums">
                  · {gridArticles.length} stories
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {gridArticles.map(item => (
                <article
                  key={item.id}
                  className="group rounded-2xl bg-[#090b10] border border-white/10 hover:border-white/25 overflow-hidden flex flex-col justify-between transition-colors shadow-lg"
                >
                  <div>
                    <div
                      className="cursor-pointer"
                      onClick={() => setActiveReaderItem(item)}
                    >
                      <BuzzMediaArtwork
                        src={item.imageUrl}
                        alt={item.title}
                        publisher={item.publisher}
                        accentColor={item.accentColor}
                        category={item.category}
                        contentType={item.contentType}
                        hasVideo={Boolean(item.videoEmbedUrl)}
                        onPlayClick={() => setActiveReaderItem(item)}
                      />
                    </div>

                    <div className="p-5 space-y-2.5">
                      {/* Unboxed Metadata (Zero-Pill Discipline) */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-400 tabular-nums">
                        <span className="font-semibold" style={{ color: item.accentColor }}>
                          {item.publisher}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-stone-300">{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(item.publishedAt)}</span>
                        {item.engagement?.views && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.engagement.views}</span>
                          </>
                        )}
                      </div>

                      {/* Headline */}
                      <h3
                        onClick={() => setActiveReaderItem(item)}
                        className="text-base sm:text-lg font-bold font-display tracking-tight text-white leading-snug group-hover:text-amber-300 transition-colors cursor-pointer text-balance"
                      >
                        {item.title}
                      </h3>

                      {/* Summary */}
                      <p className="text-xs sm:text-sm text-stone-300 leading-relaxed line-clamp-3">
                        {item.summary}
                      </p>

                      {/* Speculation Banner if fan theory */}
                      {item.isSpeculation && (
                        <div className="text-[11px] font-mono text-purple-300 bg-purple-950/30 border border-purple-500/20 px-2 py-1 rounded-lg">
                          Community Speculation · {item.communitySource || 'r/FanTheories'}
                        </div>
                      )}

                      {/* Title Match Connection */}
                      {item.titleMatch && (
                        <div className="pt-1 flex items-center justify-between text-xs text-stone-400">
                          <span>
                            Connected: <strong className="text-white">{item.titleMatch.title}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => openTitleDetails(item)}
                            className="text-[#f5b800] hover:underline font-semibold cursor-pointer"
                          >
                            Details
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions Footer (100% In-App) */}
                  <div className="p-5 pt-3 border-t border-white/10 mt-3 flex items-center justify-between gap-3">
                    {item.videoEmbedUrl ? (
                      <button
                        type="button"
                        onClick={() => setActiveReaderItem(item)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#f5b800] hover:bg-amber-300 text-zinc-950 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Watch In App</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveReaderItem(item)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-[#f5b800] hover:text-zinc-950 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Read Story</span>
                      </button>
                    )}

                    <span className="text-[11px] font-mono text-stone-400 tabular-nums">
                      {item.readTime}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 9. UNIFIED IN-APP STORY & VIDEO READER MODAL (ZERO EXTERNAL REROUTING) */}
      {activeReaderItem && (
        <NewsArticleReaderModal
          item={activeReaderItem}
          relatedItems={relatedStoriesForReader}
          onClose={() => setActiveReaderItem(null)}
          onSelectRelated={nextItem => setActiveReaderItem(nextItem)}
          onOpenTitleDetails={openTitleDetails}
          onOpenEventHub={eventId =>
            navigate(`/?eventId=${encodeURIComponent(eventId)}&focusEventHub=1#home-event-hub`)
          }
        />
      )}
    </div>
  );
};
