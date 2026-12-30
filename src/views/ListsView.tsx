import React, { useState, useEffect, useMemo } from 'react';
import {
  FolderHeart,
  Plus,
  Play,
  Star,
  Tv,
  RotateCcw,
  Sparkles,
  Layers,
  Compass,
  Clock,
  Film,
  X,
  ArrowRight,
  Search,
  Globe,
  Flame,
  Award,
  BookOpen,
  Users,
  Radio,
  Clapperboard,
  Camera,
  Music,
  PenTool,
  Building2,
  Tv2,
  AlertCircle
} from 'lucide-react';
import { CustomList, NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { api } from '../services/api.js';
import { useRouter } from '../router/index.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../utils/posterPattern.js';

interface ListsViewProps {
  lists: CustomList[];
  allMediaMap: Record<string, NormalizedMediaStub>;
  trackingMap: Record<string, TrackingRecord>;
  onCreateList: (name: string, description: string) => void;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

interface FolderTilePreview {
  id: string;
  title: string;
  sourceCount: number;
  tileShape?: 'LANDSCAPE' | 'POSTER' | string;
  hideTitle?: boolean;
  coverImageUrl?: string;
  titleLogoUrl?: string;
  heroBackdropUrl?: string;
  route: string;
}

interface PromotedHubSummary {
  id: string;
  name: string;
  badge: string;
  subtitle: string;
  route: string;
  folderCount: number;
  sourceCount?: number;
  tileShape?: 'LANDSCAPE' | 'POSTER' | string;
  coverImageUrl?: string;
  titleLogoUrl?: string;
  heroBackdropUrl?: string;
  previewFolders?: FolderTilePreview[];
}

interface CuratedCollectionSummary {
  id: string;
  slug: string;
  route: string;
  section: 'spotlights' | 'directories' | 'creators';
  badge: string;
  gradient?: string;
  name: string;
  description: string;
  folderCount: number;
  sourceCount: number;
  tmdbCount: number;
  mdblistCount: number;
  tileShape?: 'LANDSCAPE' | 'POSTER' | string;
  coverImageUrl?: string;
  titleLogoUrl?: string;
  heroBackdropUrl?: string;
  folders: FolderTilePreview[];
}

interface FranchiseSummary {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  scope: 'movie' | 'tv' | 'both';
  backdropUrl: string;
  posterUrl: string;
  description: string;
  parts: Array<{
    id: string;
    tmdbId: number;
    title: string;
    mediaType: 'movie' | 'tv';
    year: number;
    posterUrl: string;
    voteAverage: number;
  }>;
}

function getHubTileIcon(idOrSlug: string) {
  switch (idOrSlug) {
    case 'anime':
      return <Flame className="w-4 h-4 text-orange-400" />;
    case 'asian':
    case 'international':
      return <Globe className="w-4 h-4 text-rose-400" />;
    case 'moods':
      return <Sparkles className="w-4 h-4 text-violet-400" />;
    case 'themes':
      return <Layers className="w-4 h-4 text-emerald-400" />;
    case 'awards':
      return <Award className="w-4 h-4 text-amber-400" />;
    case 'decades':
      return <Clock className="w-4 h-4 text-stone-300" />;
    case 'documentaries':
      return <BookOpen className="w-4 h-4 text-cyan-400" />;
    case 'spotlight':
      return <Sparkles className="w-4 h-4 text-amber-400" />;
    case 'discover':
      return <Compass className="w-4 h-4 text-emerald-400" />;
    case 'film-collections':
      return <Film className="w-4 h-4 text-amber-400" />;
    case 'studios':
      return <Building2 className="w-4 h-4 text-sky-400" />;
    case 'networks':
      return <Tv2 className="w-4 h-4 text-indigo-400" />;
    case 'ott':
      return <Tv className="w-4 h-4 text-amber-300" />;
    case 'genres':
      return <Layers className="w-4 h-4 text-emerald-300" />;
    case 'actors':
      return <Users className="w-4 h-4 text-rose-400" />;
    case 'directors':
      return <Clapperboard className="w-4 h-4 text-orange-400" />;
    case 'cinematographers':
      return <Camera className="w-4 h-4 text-teal-400" />;
    case 'composers':
      return <Music className="w-4 h-4 text-violet-400" />;
    case 'screenwriters':
      return <PenTool className="w-4 h-4 text-cyan-400" />;
    default:
      return <Compass className="w-4 h-4 text-amber-400" />;
  }
}

const CREATOR_GRADIENTS: Record<string, string> = {
  actors: 'from-rose-600/45 via-stone-900/80 to-zinc-950',
  directors: 'from-orange-600/45 via-stone-900/80 to-zinc-950',
  cinematographers: 'from-teal-600/45 via-slate-900/80 to-zinc-950',
  composers: 'from-violet-600/45 via-zinc-900/80 to-zinc-950',
  screenwriters: 'from-cyan-600/45 via-slate-900/80 to-zinc-950'
};

interface HubArtCardProps {
  iconKey: string;
  title: string;
  subtitle: string;
  metaText: string;
  route: string;
  bannerUrl?: string;
  fallbackBannerUrl?: string;
  gradientClass?: string;
  onNavigate: (to: string) => void;
}

const HubArtCard: React.FC<HubArtCardProps> = ({
  iconKey,
  title,
  subtitle,
  metaText,
  route,
  bannerUrl,
  fallbackBannerUrl,
  gradientClass,
  onNavigate
}) => {
  const [bannerFailed, setBannerFailed] = useState(false);
  const [useFallbackBanner, setUseFallbackBanner] = useState(false);

  const activeBanner = !bannerFailed
    ? useFallbackBanner
      ? fallbackBannerUrl
      : bannerUrl || fallbackBannerUrl
    : undefined;

  return (
    <article className="group rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-[var(--accent-pineapple)]/50 overflow-hidden transition-all duration-300 hover:-translate-y-0.5 flex flex-col justify-between">
      {/* Main Clickable Hub Banner & Editorial Summary */}
      <button
        type="button"
        onClick={() => onNavigate(route)}
        className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-pineapple)] flex-1 flex flex-col"
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--bg-surface)] flex-1">
          {activeBanner ? (
            <img
              src={activeBanner}
              alt={title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => {
                if (!useFallbackBanner && fallbackBannerUrl && fallbackBannerUrl !== bannerUrl) {
                  setUseFallbackBanner(true);
                } else {
                  setBannerFailed(true);
                }
              }}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-75 group-hover:opacity-90 group-hover:scale-[1.04] transition-all duration-500"
            />
          ) : (
            <div
              className={`absolute inset-0 bg-gradient-to-br ${
                CREATOR_GRADIENTS[iconKey] || gradientClass || 'from-amber-500/20 via-zinc-900 to-zinc-950'
              }`}
            />
          )}
          <div className="absolute inset-0 hero-vignette-bottom" />

          <div className="relative h-full p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="flex items-center justify-between gap-3">
              <div className="w-10 h-10 rounded-xl bg-black/55 border border-white/15 backdrop-blur-md flex items-center justify-center shrink-0">
                {getHubTileIcon(iconKey)}
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-pineapple)] opacity-85 group-hover:opacity-100 transition-opacity">
                <span>Explore</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-bold font-display text-white group-hover:text-[var(--accent-pineapple-bright)] transition-colors line-clamp-1 tracking-tight">
                {title}
              </h3>
              <p className="text-xs sm:text-sm text-zinc-300/90 line-clamp-2 leading-relaxed max-w-md">
                {subtitle}
              </p>
            </div>
          </div>
        </div>
      </button>

      {/* Quiet Editorial Footer */}
      <div className="px-6 sm:px-7 py-3.5 bg-black/25 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs text-zinc-400 tabular-nums">
        <span className="truncate">{metaText}</span>
        <button
          type="button"
          onClick={() => onNavigate(route)}
          className="font-semibold text-zinc-300 group-hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          Open Hub
        </button>
      </div>
    </article>
  );
};

export const ListsView: React.FC<ListsViewProps> = ({
  lists,
  allMediaMap,
  trackingMap,
  onCreateList,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const orientation = usePosterOrientation();

  // Directory & Franchise state
  const [promotedHubs, setPromotedHubs] = useState<PromotedHubSummary[]>([]);
  const [curatedDirectories, setCuratedDirectories] = useState<CuratedCollectionSummary[]>([]);
  const [franchises, setFranchises] = useState<FranchiseSummary[]>([]);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(true);
  const [isLoadingFranchises, setIsLoadingFranchises] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  // Filters & Category Tab
  const [activeTab, setActiveTab] = useState<'all' | 'thematic' | 'directories' | 'creators' | 'universes' | 'lists'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [franchiseFilter, setFranchiseFilter] = useState<'all' | 'movie' | 'tv'>('all');

  // Personal Custom Lists state
  const [selectedListId, setSelectedListId] = useState<string>(lists[0]?.id || '');
  const [isCreatingList, setIsCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListDesc, setNewListDesc] = useState('');

  useEffect(() => {
    if (!selectedListId && lists[0]?.id) {
      setSelectedListId(lists[0].id);
    }
  }, [lists, selectedListId]);

  const loadCollectionsData = () => {
    setIsLoadingDirectory(true);
    setDirectoryError(null);
    Promise.all([
      api.getCuratedHubsDirectory(),
      api.getCustomCollections()
    ])
      .then(([hubsRes, colsRes]) => {
        setPromotedHubs(hubsRes.hubs || []);
        setCuratedDirectories(colsRes.collections || []);
      })
      .catch(err => {
        console.error('[ListsView] Failed loading collections directory:', err);
        setDirectoryError('Unable to load curated hubs and collections.');
      })
      .finally(() => setIsLoadingDirectory(false));

    setIsLoadingFranchises(true);
    api
      .getFranchises()
      .then(res => setFranchises(res.franchises || []))
      .catch(err => console.error('[ListsView] Failed loading franchises:', err))
      .finally(() => setIsLoadingFranchises(false));
  };

  useEffect(() => {
    loadCollectionsData();
  }, []);

  const query = searchQuery.trim().toLowerCase();

  // Keep thematic hubs clean & editorial (deduplicate hubs already transferred into Movies / Series catalogs)
  const filteredThematicHubs = useMemo(() => {
    if (!query) return promotedHubs;
    return promotedHubs.filter(
      h =>
        h.name.toLowerCase().includes(query) ||
        h.subtitle.toLowerCase().includes(query) ||
        h.badge.toLowerCase().includes(query) ||
        (h.previewFolders || []).some(f => f.title.toLowerCase().includes(query))
    );
  }, [promotedHubs, query]);

  // Keep only studios, networks, and spotlights (exclude Discover / OTT / Genres / Film Collections that live in dedicated sections)
  const directoryCatalogues = useMemo(() => {
    const EXCLUDED_SLUGS = new Set(['discover', 'ott', 'genres', 'film-collections']);
    const cleaned = curatedDirectories.filter(
      c => c.section !== 'creators' && !EXCLUDED_SLUGS.has(c.slug)
    );
    if (!query) return cleaned;
    return cleaned.filter(
      c =>
        c.name.toLowerCase().includes(query) ||
        c.description.toLowerCase().includes(query) ||
        c.folders.some(f => f.title.toLowerCase().includes(query))
    );
  }, [curatedDirectories, query]);

  const creatorHubs = useMemo(() => {
    const creators = curatedDirectories.filter(c => c.section === 'creators');
    if (!query) return creators;
    return creators.filter(
      c =>
        c.name.toLowerCase().includes(query) ||
        c.description.toLowerCase().includes(query) ||
        c.folders.some(f => f.title.toLowerCase().includes(query))
    );
  }, [curatedDirectories, query]);

  const filteredFranchises = useMemo(() => {
    return franchises.filter(f => {
      if (franchiseFilter === 'movie' && f.scope !== 'movie' && f.scope !== 'both') return false;
      if (franchiseFilter === 'tv' && f.scope !== 'tv' && f.scope !== 'both') return false;
      if (!query) return true;
      return (
        f.name.toLowerCase().includes(query) ||
        f.subtitle.toLowerCase().includes(query) ||
        f.category.toLowerCase().includes(query)
      );
    });
  }, [franchises, franchiseFilter, query]);

  const currentList = lists.find(l => l.id === selectedListId) || lists[0];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    onCreateList(newListName.trim(), newListDesc.trim());
    setNewListName('');
    setNewListDesc('');
    setIsCreatingList(false);
  };

  const getListIcon = (iconName?: string) => {
    switch (iconName) {
      case 'play': return <Play className="w-4 h-4 text-emerald-400" />;
      case 'star': return <Star className="w-4 h-4 text-amber-400" />;
      case 'tv': return <Tv className="w-4 h-4 text-amber-400" />;
      case 'rotate-ccw': return <RotateCcw className="w-4 h-4 text-teal-400" />;
      case 'sparkles': return <Sparkles className="w-4 h-4 text-indigo-400" />;
      default: return <FolderHeart className="w-4 h-4 text-amber-400" />;
    }
  };

  const listItems: NormalizedMediaStub[] = (currentList?.itemIds || [])
    .map(id => allMediaMap[id])
    .filter(Boolean);

  const totalHubCount = promotedHubs.length + directoryCatalogues.length + creatorHubs.length;
  const showSection = (section: 'thematic' | 'directories' | 'creators' | 'universes' | 'lists') =>
    activeTab === 'all' || activeTab === section;

  return (
    <div className="flex flex-col pt-10 sm:pt-14 px-6 sm:px-10 lg:px-14 max-w-[1440px] mx-auto w-full pb-28 space-y-14 sm:space-y-18">
      {/* Editorial Hub Header & Clean Tab Bar */}
      <header className="flex flex-col gap-8 border-b border-[var(--border-subtle)] pb-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-pineapple)]">
              Curated Hubs &amp; Collections
            </p>
            <h1 className="text-3xl sm:text-5xl font-extrabold font-display text-white tracking-tight leading-[1.08] text-balance">
              Explore Hubs &amp; Universes
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
              Editorial hubs, studio directories, creator filmographies, and connected saga watch orders.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsCreatingList(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent-pineapple)] hover:bg-[var(--accent-pineapple-bright)] text-black text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New List</span>
            </button>
          </div>
        </div>

        {/* Clean Underline Category Tabs + Inline Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <nav aria-label="Hub categories" className="flex items-center gap-2 sm:gap-5 overflow-x-auto no-scrollbar border-b border-[var(--border-subtle)] lg:border-b-0">
            {[
              { id: 'all' as const, label: 'All Hubs' },
              { id: 'thematic' as const, label: `Thematic (${filteredThematicHubs.length})` },
              { id: 'directories' as const, label: `Studios & Networks (${directoryCatalogues.length})` },
              { id: 'creators' as const, label: `Creators (${creatorHubs.length})` },
              { id: 'universes' as const, label: `Universes (${filteredFranchises.length})` },
              { id: 'lists' as const, label: `My Lists (${lists.length})` }
            ].map(tab => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative pb-3 pt-1 px-1 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--accent-pineapple)]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={`Search ${totalHubCount} hubs & universes...`}
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-white placeholder-zinc-500 focus:border-[var(--accent-pineapple)]/70 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {directoryError && (
        <div className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between gap-4 text-xs text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{directoryError}</span>
          </div>
          <button
            type="button"
            onClick={loadCollectionsData}
            className="px-4 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white font-semibold cursor-pointer whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* SECTION 1: THEMATIC CURATED HUBS */}
      {showSection('thematic') && (
        <section id="section-thematic" className="scroll-mt-24 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
                Thematic Hubs
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Dedicated editorial worlds across anime, Asian cinema, awards, moods, decades, and themes.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-500 whitespace-nowrap">
              {filteredThematicHubs.length} hubs
            </span>
          </div>

          {isLoadingDirectory ? (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-[16/10] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
              ))}
            </div>
          ) : filteredThematicHubs.length === 0 ? (
            <div className="py-14 px-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-zinc-400">
              No thematic hubs match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {filteredThematicHubs.map(hub => (
                <HubArtCard
                  key={hub.id}
                  iconKey={hub.id}
                  title={hub.name}
                  subtitle={hub.subtitle}
                  metaText={`${hub.badge} · ${hub.folderCount} collections`}
                  route={hub.route}
                  bannerUrl={hub.heroBackdropUrl}
                  fallbackBannerUrl={hub.coverImageUrl}
                  onNavigate={to => navigate(to)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: STUDIOS, NETWORKS & SPOTLIGHTS */}
      {showSection('directories') && (
        <section id="section-directories" className="scroll-mt-24 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
                Studios, Networks &amp; Spotlights
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Production houses, television networks, and curated editorial spotlights.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-500 whitespace-nowrap">
              {directoryCatalogues.length} directories
            </span>
          </div>

          {isLoadingDirectory ? (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="aspect-[16/10] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
              ))}
            </div>
          ) : directoryCatalogues.length === 0 ? (
            <div className="py-14 px-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-zinc-400">
              No directories match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {directoryCatalogues.map(col => (
                <HubArtCard
                  key={col.id}
                  iconKey={col.slug}
                  title={col.name}
                  subtitle={col.description}
                  metaText={`${col.folderCount} collections · ${col.sourceCount} shelves`}
                  route={col.route}
                  bannerUrl={col.heroBackdropUrl}
                  fallbackBannerUrl={col.coverImageUrl}
                  onNavigate={to => navigate(to)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: CREATORS & CRAFT */}
      {showSection('creators') && (
        <section id="section-creators" className="scroll-mt-24 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
                Creators &amp; Film Craft
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Filmographies curated by actors, directors, cinematographers, composers, and writers.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-500 whitespace-nowrap">
              {creatorHubs.length} hubs
            </span>
          </div>

          {isLoadingDirectory ? (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="aspect-[16/10] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
              ))}
            </div>
          ) : creatorHubs.length === 0 ? (
            <div className="py-14 px-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-zinc-400">
              No creator hubs match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {creatorHubs.map(col => (
                <HubArtCard
                  key={col.id}
                  iconKey={col.slug}
                  title={col.name}
                  subtitle={col.description}
                  metaText={`${col.folderCount} profiles · ${col.sourceCount} shelves`}
                  route={col.route}
                  bannerUrl={col.heroBackdropUrl}
                  fallbackBannerUrl={col.coverImageUrl}
                  gradientClass={col.gradient}
                  onNavigate={to => navigate(to)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 4: FRANCHISE UNIVERSES & WATCH ORDERS */}
      {showSection('universes') && (
        <section id="section-franchises" className="scroll-mt-24 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
                Franchise Universes &amp; Watch Orders
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Chronological and release watch orders across connected movie and television sagas.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start sm:self-auto">
              {[
                { id: 'all' as const, label: 'All' },
                { id: 'movie' as const, label: 'Movie Sagas' },
                { id: 'tv' as const, label: 'TV Universes' }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFranchiseFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    franchiseFilter === tab.id
                      ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {isLoadingFranchises ? (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-64 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
              ))}
            </div>
          ) : filteredFranchises.length === 0 ? (
            <div className="py-14 px-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-zinc-400">
              No franchise universes match your current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 lg:gap-8">
              {filteredFranchises.map(franchise => {
                const totalCount = franchise.parts.length;
                const watchedCount = franchise.parts.filter(part => {
                  const tr = trackingMap[part.id] || trackingMap[`tmdb-${part.mediaType}-${part.tmdbId}`];
                  return tr?.status === 'watched';
                }).length;
                const percent = totalCount > 0 ? Math.round((watchedCount / totalCount) * 100) : 0;

                return (
                  <button
                    key={franchise.id}
                    type="button"
                    onClick={() => navigate(`/collection/${encodeURIComponent(franchise.id)}`)}
                    className="group text-left rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-[var(--accent-pineapple)]/50 overflow-hidden transition-all duration-300 hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
                  >
                    <div className="relative p-6 sm:p-7 min-h-[220px] flex flex-col justify-end overflow-hidden bg-[var(--bg-surface)]">
                      {franchise.backdropUrl && (
                        <img
                          src={franchise.backdropUrl}
                          alt={franchise.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-center opacity-50 group-hover:scale-105 transition-transform duration-500"
                        />
                      )}
                      <div className="absolute inset-0 hero-vignette-bottom" />

                      <div className="relative z-10 space-y-2">
                        <div className="flex items-center gap-2 text-xs text-zinc-300 tabular-nums">
                          <span className="text-[var(--accent-pineapple)] font-semibold">{franchise.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{totalCount} titles</span>
                        </div>
                        <h3 className="text-xl font-extrabold font-display text-white tracking-tight group-hover:text-[var(--accent-pineapple-bright)] transition-colors line-clamp-1">
                          {franchise.name}
                        </h3>
                        <p className="text-xs sm:text-sm text-zinc-300/90 line-clamp-2 leading-relaxed">
                          {franchise.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="px-6 sm:px-7 py-3.5 bg-black/25 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                      <span className="text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                        {watchedCount}/{totalCount} watched · {percent}%
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-pineapple)] group-hover:text-[var(--accent-pineapple-bright)] whitespace-nowrap">
                        <span>Watch Order</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 5: MY PERSONAL CUSTOM LISTS */}
      {showSection('lists') && (
        <section id="section-lists" className="scroll-mt-24 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
                My Personal Lists
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Organize saved movies and series into custom personal watch lists.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCreatingList(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent-pineapple)] text-black hover:bg-[var(--accent-pineapple-bright)] transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New List</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {lists.map(list => {
              const isSelected = list.id === currentList?.id;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setSelectedListId(list.id)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                      : 'bg-[var(--bg-card)] text-zinc-300 hover:text-white border border-[var(--border-card)]'
                  }`}
                >
                  {getListIcon(list.icon)}
                  <span>{list.name}</span>
                  <span className={`font-mono tabular-nums text-[11px] ${isSelected ? 'text-black/75' : 'text-zinc-500'}`}>
                    {list.itemIds.length}
                  </span>
                </button>
              );
            })}
          </div>

          {currentList && (
            <div className="space-y-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-8">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <h3 className="text-xl font-bold font-display text-white">
                    {currentList.name}
                  </h3>
                  {currentList.description && (
                    <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                      {currentList.description}
                    </p>
                  )}
                </div>
                <span className="text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                  {listItems.length} titles
                </span>
              </div>

              {listItems.length === 0 ? (
                <div className="text-center py-14 bg-black/30 rounded-2xl border border-[var(--border-subtle)] flex flex-col items-center justify-center gap-3">
                  <FolderHeart className="w-10 h-10 text-zinc-600" />
                  <p className="text-xs sm:text-sm text-zinc-400 max-w-md">
                    This list is empty. Add titles from any movie or series detail page using the quick list menu.
                  </p>
                </div>
              ) : (
                <div className={getMediaGridClassName(orientation)}>
                  {listItems.map(media => (
                    <MediaCard
                      key={media.id}
                      media={media}
                      tracking={trackingMap[media.id]}
                      aspectRatio={orientation === 'landscape' ? 'backdrop' : 'poster'}
                      layout="grid"
                      onSelect={onSelectMedia}
                      onQuickAction={onQuickAction}
                      onOpenNuvio={onOpenNuvio}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* New List Modal */}
      {isCreatingList && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--accent-pineapple)]/30 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-display text-white">Create Custom List</h3>
              <button
                type="button"
                onClick={() => setIsCreatingList(false)}
                aria-label="Close modal"
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">List Name</label>
                <input
                  type="text"
                  value={newListName}
                  onChange={e => setNewListName(e.target.value)}
                  placeholder="e.g. Masterpieces to Revisit"
                  className="w-full px-4 py-2.5 rounded-xl bg-black/50 border border-[var(--border-card)] text-white text-sm focus:border-[var(--accent-pineapple)] focus:outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Description (Optional)</label>
                <textarea
                  value={newListDesc}
                  onChange={e => setNewListDesc(e.target.value)}
                  placeholder="What is this collection about?"
                  rows={3}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/50 border border-[var(--border-card)] text-white text-sm focus:border-[var(--accent-pineapple)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsCreatingList(false)}
                className="px-4 py-2 rounded-xl bg-white/[0.05] text-zinc-300 text-xs font-semibold hover:bg-white/[0.1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[var(--accent-pineapple)] text-black text-xs font-bold hover:bg-[var(--accent-pineapple-bright)] cursor-pointer"
              >
                Create List
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
