import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Film,
  Search,
  Sparkles,
  RefreshCw,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Compass,
  Globe,
  Flame,
  Layers,
  Award,
  Clock,
  BookOpen,
  Users,
  X,
  Clapperboard,
  Music,
  PenTool,
  Camera,
  Building2,
  Tv2,
  SlidersHorizontal,
  ArrowRight,
  LayoutGrid
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import {
  UnifiedHeroShowcase,
  UnifiedHeroSlide
} from '../components/media/UnifiedHeroShowcase.js';
import {
  HeroRowPickerModal,
  HeroRowSourceOption,
  HeroViewConfig,
  loadHeroViewConfig,
  resolveHeroViewSlides,
  saveHeroViewConfig
} from '../components/media/HeroRowPickerModal.js';
import { useRouter } from '../router/index.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';

interface CuratedHubSource {
  id: string;
  title: string;
  name: string;
  provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
  mediaType: 'MOVIE' | 'TV' | 'ALL';
  tmdbSourceType?: string;
  tmdbId?: number | string | null;
  mdblistId?: number;
  sortBy?: string;
}

interface CuratedHubFolder {
  id: string;
  title: string;
  subtitle?: string;
  collectionId: string;
  group?: string;
  tileShape?: 'LANDSCAPE' | 'POSTER' | string;
  hideTitle?: boolean;
  coverImageUrl?: string;
  titleLogoUrl?: string;
  heroBackdropUrl?: string;
  coverEmoji?: string;
  sources: CuratedHubSource[];
}

interface CuratedHubManifest {
  id: string;
  name: string;
  badge: string;
  subtitle: string;
  description: string;
  gradient: string;
  groups: string[];
  folders: CuratedHubFolder[];
}

interface HubRowRuntimeState {
  items: NormalizedMediaStub[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
}

type MediaFilter = 'all' | 'MOVIE' | 'TV';

const SKELETON_SLOTS = ['s1', 's2', 's3', 's4', 's5', 's6'] as const;
const EAGER_ROW_COUNT = 4;

interface CuratedHubViewProps {
  hubId: string;
  subHubId?: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onOpenBrowseModal?: (opts: {
    title: string;
    subtitle?: string;
    items: NormalizedMediaStub[];
    scope?: string;
    rowId?: string;
    collectionId?: string;
    backTo?: string;
  }) => void;
}

function getHubBasePath(hubId: string): string {
  const id = String(hubId || '').trim().toLowerCase();
  if (id === 'anime') return '/anime';
  if (id === 'moods') return '/moods';
  if (id === 'themes') return '/themes';
  if (id === 'asian') return '/asian-hub';
  return `/hub/${encodeURIComponent(id)}`;
}

function getHubParentPath(hubId: string): string {
  const id = String(hubId || '').trim().toLowerCase();
  if (id === 'genres') return '/genres';
  return getHubBasePath(id);
}

function toGenreRouteSlug(title: string, id: string): string {
  const clean = title.trim().toLowerCase();
  if (clean.includes('science fiction') || clean === 'sci-fi') return 'science-fiction';
  if (clean.includes('music')) return 'music';
  if (clean.includes('k-drama')) return 'k-drama';
  return (
    clean
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || id.toLowerCase()
  );
}

function getSubHubScenePath(hubId: string, folderId: string): string {
  return `${getHubBasePath(hubId)}/${encodeURIComponent(folderId)}`;
}

function matchFolderByIdOrTitle(
  folders: CuratedHubFolder[],
  target?: string
): CuratedHubFolder | null {
  if (!target) return null;
  const normalized = target.trim().toLowerCase();
  return (
    folders.find(
      f =>
        f.id === target ||
        f.id.toLowerCase() === normalized ||
        f.title.toLowerCase() === normalized
    ) || null
  );
}

function getHubIcon(hubId: string) {
  switch (hubId) {
    case 'anime':
      return <Flame className="w-7 h-7 text-orange-400" />;
    case 'asian':
    case 'international':
    case 'settings-and-worlds':
      return <Globe className="w-7 h-7 text-rose-400" />;
    case 'moods':
    case 'holiday':
    case 'spotlight':
      return <Sparkles className="w-7 h-7 text-amber-400" />;
    case 'themes':
    case 'themes-and-subgenres':
    case 'film-collections':
      return <Layers className="w-7 h-7 text-emerald-400" />;
    case 'horror-vault':
      return <Flame className="w-7 h-7 text-red-400" />;
    case 'genres':
      return <Layers className="w-7 h-7 text-purple-400" />;
    case 'awards':
      return <Award className="w-7 h-7 text-amber-400" />;
    case 'decades':
      return <Clock className="w-7 h-7 text-stone-300" />;
    case 'documentaries':
      return <BookOpen className="w-7 h-7 text-cyan-400" />;
    case 'discover':
      return <Compass className="w-7 h-7 text-emerald-400" />;
    case 'studios':
      return <Building2 className="w-7 h-7 text-sky-400" />;
    case 'networks':
    case 'streaming-services':
      return <Tv2 className="w-7 h-7 text-indigo-400" />;
    case 'actors':
      return <Users className="w-7 h-7 text-rose-400" />;
    case 'directors':
      return <Clapperboard className="w-7 h-7 text-orange-400" />;
    case 'cinematographers':
      return <Camera className="w-7 h-7 text-teal-400" />;
    case 'composers':
      return <Music className="w-7 h-7 text-violet-400" />;
    case 'screenwriters':
      return <PenTool className="w-7 h-7 text-cyan-400" />;
    default:
      return <Compass className="w-7 h-7 text-amber-400" />;
  }
}

function getHubTitleBarLabel(hubId: string): string {
  switch (hubId) {
    case 'anime':
      return 'Anime Hub';
    case 'asian':
      return 'Asian Cinema & Drama';
    case 'moods':
      return 'Moods';
    case 'themes':
      return 'Themes';
    case 'horror-vault':
      return 'Horror Vault';
    case 'genres':
      return 'Genres';
    default:
      return 'Curated Hub';
  }
}

interface SubHubSceneCardProps {
  folder: CuratedHubFolder;
  index: number;
  onOpen: () => void;
}

const SubHubSceneCard: React.FC<SubHubSceneCardProps> = ({ folder, index, onOpen }) => {
  const [imgStage, setImgStage] = useState<'backdrop' | 'cover' | 'fallback'>(
    folder.heroBackdropUrl ? 'backdrop' : folder.coverImageUrl ? 'cover' : 'fallback'
  );
  const [logoFailed, setLogoFailed] = useState(false);

  const bgSrc =
    imgStage === 'backdrop'
      ? folder.heroBackdropUrl
      : imgStage === 'cover'
      ? folder.coverImageUrl
      : undefined;

  const handleImgError = () => {
    if (imgStage === 'backdrop' && folder.coverImageUrl && folder.coverImageUrl !== folder.heroBackdropUrl) {
      setImgStage('cover');
    } else {
      setImgStage('fallback');
    }
  };

  const previewRowNames = folder.sources
    .slice(0, 3)
    .map(s => s.title)
    .join(' · ');

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative flex flex-col overflow-hidden rounded-[24px] bg-[var(--bg-card)] border border-white/[0.12] hover:border-amber-400/60 text-left transition-all duration-400 hover:-translate-y-1 shadow-[0_12px_40px_rgba(0,0,0,0.6)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
    >
      <div className="relative aspect-[16/10] sm:aspect-[16/9] w-full overflow-hidden bg-zinc-950">
        {bgSrc ? (
          <img
            src={bgSrc}
            alt={folder.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={handleImgError}
            className="absolute inset-0 w-full h-full object-cover object-center brightness-[0.92] group-hover:brightness-[1.04] group-hover:scale-[1.05] transition-all duration-700 ease-out"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-amber-500/20 via-zinc-900 to-black" />
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#060609] via-[#060609]/45 to-transparent pointer-events-none"
        />

        <div className="relative h-full p-6 sm:p-7 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold tracking-widest text-amber-300">
            <span>SCENE {String(index + 1).padStart(2, '0')}</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-white text-[11px] font-semibold opacity-0 group-hover:opacity-100 transition-opacity">
              <span>Explore Scene</span>
              <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
            </span>
          </div>

          <div className="space-y-2 min-w-0">
            {folder.titleLogoUrl && !logoFailed ? (
              <img
                src={folder.titleLogoUrl}
                alt={folder.title}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="max-h-12 w-auto max-w-[240px] object-contain object-left drop-shadow-[0_6px_20px_rgba(0,0,0,0.95)]"
              />
            ) : (
              <h3 className="text-xl sm:text-2xl font-black font-display text-white group-hover:text-amber-300 transition-colors line-clamp-1 tracking-tight drop-shadow-md">
                {folder.title}
              </h3>
            )}
            <p className="text-xs sm:text-sm text-stone-200/90 line-clamp-2 max-w-lg font-medium drop-shadow">
              {folder.subtitle || previewRowNames || `${folder.sources.length} curated movie & series collections`}
            </p>
          </div>
        </div>
      </div>

      <div className="px-6 py-3 bg-[#060609] border-t border-white/[0.08] flex items-center justify-between gap-3 text-xs text-stone-400 tabular-nums">
        <span className="truncate font-semibold text-stone-300">
          {folder.group ? `${folder.group} · ` : ''}
          {folder.sources.length} {folder.sources.length === 1 ? 'collection' : 'collections'}
        </span>
        <span className="text-amber-400 font-bold group-hover:translate-x-0.5 transition-transform">
          Enter Scene ›
        </span>
      </div>
    </button>
  );
};

interface HubRowSectionProps {
  folder: CuratedHubFolder;
  source: CuratedHubSource;
  state: HubRowRuntimeState;
  filteredItems: NormalizedMediaStub[];
  searchQuery: string;
  trackingMap: Record<string, TrackingRecord>;
  sceneLabel?: string;
  onOpenScene?: () => void;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onRetry: (folder: CuratedHubFolder, source: CuratedHubSource) => void;
  onSeeAll: (folder: CuratedHubFolder, source: CuratedHubSource, items: NormalizedMediaStub[]) => void;
  onVisible: (folder: CuratedHubFolder, source: CuratedHubSource) => void;
}

const HubRowSection: React.FC<HubRowSectionProps> = ({
  folder,
  source,
  state,
  filteredItems,
  searchQuery,
  trackingMap,
  sceneLabel,
  onOpenScene,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onRetry,
  onSeeAll,
  onVisible
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const orientation = usePosterOrientation();
  const isLandscape = orientation === 'landscape';

  useEffect(() => {
    if (!sectionRef.current) return;
    if (!state.isLoading || state.items.length > 0 || state.error) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) {
          onVisible(folder, source);
          observer.disconnect();
        }
      },
      { rootMargin: '500px' }
    );
    observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, [onVisible, folder, source, state.isLoading, state.items.length, state.error]);

  const scrollTrack = (dir: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.78;
    el.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  return (
    <section
      ref={sectionRef}
      id={`hub-row-${folder.id}-${source.id}`}
      className="relative py-4 sm:py-5 group/row scroll-mt-24"
    >
      {/* Row Header */}
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          {sceneLabel && onOpenScene ? (
            <button
              type="button"
              onClick={onOpenScene}
              className="text-lg sm:text-xl font-bold font-display text-white hover:text-[var(--accent-pineapple)] transition-colors tracking-tight whitespace-nowrap cursor-pointer text-left"
            >
              {sceneLabel} · {source.title}
            </button>
          ) : (
            <h3 className="text-lg sm:text-xl font-bold font-display text-white tracking-tight whitespace-nowrap">
              {source.title}
            </h3>
          )}
          <span className="text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap">
            {source.mediaType === 'TV' ? 'Series' : source.mediaType === 'ALL' ? 'Mixed' : 'Movie'}
            {state.items.length > 0 ? ` · ${filteredItems.length}` : ''}
          </span>
          {state.isRefreshing && !state.isLoading && (
            <span className="text-xs text-[var(--accent-pineapple)] font-medium whitespace-nowrap">
              Refreshing…
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {onOpenScene && (
            <button
              type="button"
              onClick={onOpenScene}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap min-h-[32px] px-1"
            >
              <span>Open Scene</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
          {state.items.length > 0 && (
            <button
              type="button"
              onClick={() => onSeeAll(folder, source, state.items)}
              className="flex items-center gap-1 text-xs font-semibold text-[var(--accent-pineapple)] hover:text-[var(--accent-pineapple-bright)] transition-colors cursor-pointer whitespace-nowrap min-h-[32px] px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-pineapple)] rounded"
            >
              <span>See all</span>
              <span aria-hidden="true">›</span>
            </button>
          )}
        </div>
      </div>

      {/* Row Content */}
      {state.isLoading && state.items.length === 0 ? (
        <div className="flex items-stretch gap-4 overflow-hidden py-1">
          {SKELETON_SLOTS.map(slot => (
            <div
              key={`${folder.id}:${source.id}:${slot}`}
              className={`flex-none ${
                isLandscape
                  ? 'w-[228px] sm:w-[264px] md:w-[300px] aspect-video'
                  : 'w-[176px] sm:w-[202px] md:w-[224px] aspect-[2/3]'
              } rounded-2xl bg-[var(--bg-card)] border border-white/[0.08] animate-pulse`}
            />
          ))}
        </div>
      ) : state.error && state.items.length === 0 ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-5 px-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          <p className="text-xs sm:text-sm text-zinc-400">{state.error}</p>
          <button
            type="button"
            onClick={() => onRetry(folder, source)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-card)] text-[var(--accent-pineapple)] text-xs font-semibold transition-colors cursor-pointer shrink-0 min-h-[36px] self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        searchQuery ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-5 px-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <p className="text-xs text-zinc-400">
              No titles in &ldquo;{source.title}&rdquo; match &ldquo;{searchQuery}&rdquo;.
            </p>
          </div>
        ) : null
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={() => scrollTrack('left')}
            aria-label={`Scroll ${source.title} left`}
            className="hidden sm:flex absolute left-0 top-0 bottom-0 z-20 w-12 row-fade-left items-center justify-center text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 hover:text-[var(--accent-pineapple)] cursor-pointer"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>

          <div
            ref={trackRef}
            className="flex items-stretch gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth py-3 px-1.5"
          >
            {filteredItems.slice(0, 20).map(item => (
              <MediaCard
                key={`${folder.id}:${source.id}:${item.id}`}
                media={item}
                tracking={trackingMap[item.id]}
                layout="row"
                aspectRatio={isLandscape ? 'backdrop' : 'poster'}
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}

            {filteredItems.length >= 12 && (
              <button
                type="button"
                onClick={() => onSeeAll(folder, source, state.items)}
                className={`flex-none ${
                  isLandscape
                    ? 'w-[220px] sm:w-[260px] aspect-video'
                    : 'w-[160px] sm:w-[190px] aspect-[2/3]'
                } rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-white/30 hover:bg-[var(--bg-card-hover)] flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer transition-colors select-none`}
              >
                <div className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-card)] flex items-center justify-center text-[var(--accent-pineapple)]">
                  <ChevronRight className="w-5 h-5 ml-0.5" />
                </div>
                <span className="text-xs font-semibold text-white whitespace-nowrap">See All</span>
                <span className="text-[10px] text-zinc-400 font-mono">Browse unlimited</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => scrollTrack('right')}
            aria-label={`Scroll ${source.title} right`}
            className="hidden sm:flex absolute right-0 top-0 bottom-0 z-20 w-12 row-fade-right items-center justify-center text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 hover:text-[var(--accent-pineapple)] cursor-pointer"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        </div>
      )}
    </section>
  );
};

export const CuratedHubView: React.FC<CuratedHubViewProps> = ({
  hubId,
  subHubId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onOpenBrowseModal
}) => {
  const { navigate, route } = useRouter();
  const [manifest, setManifest] = useState<CuratedHubManifest | null>(null);
  const [isLoadingHub, setIsLoadingHub] = useState<boolean>(true);
  const [hubError, setHubError] = useState<string | null>(null);

  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [folderQuery, setFolderQuery] = useState<string>('');

  // Per-sub-hub scene controls
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterSort, setFilterSort] = useState<string>('');
  const [selectedRowId, setSelectedRowId] = useState<string>('all');
  const [rowStates, setRowStates] = useState<Record<string, HubRowRuntimeState>>({});
  const [isRefreshingFolder, setIsRefreshingFolder] = useState<boolean>(false);
  const [isHeroPickerOpen, setIsHeroPickerOpen] = useState<boolean>(false);
  const requestedKeysRef = useRef<Set<string>>(new Set());

  const activeSubHubParam = subHubId || route.params?.subHubId || route.query?.folder;
  const heroScopeKey = `curated:${hubId}:${activeSubHubParam || 'default'}`;
  const [heroViewConfig, setHeroViewConfig] = useState<HeroViewConfig>(() =>
    loadHeroViewConfig(heroScopeKey, 10)
  );

  useEffect(() => {
    setHeroViewConfig(loadHeroViewConfig(heroScopeKey, 10));
    setIsHeroPickerOpen(false);
  }, [heroScopeKey]);

  const handleHeroViewConfigChange = useCallback(
    (next: HeroViewConfig) => {
      setHeroViewConfig(next);
      saveHeroViewConfig(heroScopeKey, next);
    },
    [heroScopeKey]
  );

  useEffect(() => {
    let active = true;
    setIsLoadingHub(true);
    setHubError(null);
    setSelectedGroup('all');
    setFolderQuery('');
    setMediaFilter('all');
    setSearchQuery('');
    setFilterSort('');
    setSelectedRowId('all');

    api
      .getCuratedHub(hubId)
      .then(res => {
        if (!active) return;
        setManifest(res);
      })
      .catch(err => {
        if (!active) return;
        setHubError(err?.message || `Failed to load "${hubId}" hub`);
      })
      .finally(() => {
        if (active) setIsLoadingHub(false);
      });

    return () => {
      active = false;
    };
  }, [hubId]);

  // Reset row-level filters cleanly whenever entering a different sub-hub scene
  useEffect(() => {
    setMediaFilter('all');
    setSearchQuery('');
    setFilterSort('');
    setSelectedRowId('all');
  }, [activeSubHubParam]);

  const visibleFolders = useMemo(() => {
    if (!manifest) return [];
    const q = folderQuery.trim().toLowerCase();
    return manifest.folders.filter(f => {
      if (selectedGroup !== 'all' && f.group !== selectedGroup) return false;
      if (q && !f.title.toLowerCase().includes(q) && !(f.subtitle || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [manifest, selectedGroup, folderQuery]);

  // Determine whether we are in a Dedicated Sub-Hub Scene OR the Parent Sub-Hub Directory Scene
  const matchedSubHub = useMemo(() => {
    if (!manifest) return null;
    if (activeSubHubParam) {
      return matchFolderByIdOrTitle(manifest.folders, activeSubHubParam);
    }
    if (manifest.folders.length === 1) {
      return manifest.folders[0];
    }
    return null;
  }, [manifest, activeSubHubParam]);

  const isSubHubScene = Boolean(matchedSubHub);
  const isMissingSubHub = Boolean(manifest && activeSubHubParam && !matchedSubHub);

  const subHubIndex = useMemo(() => {
    if (!manifest || !matchedSubHub) return -1;
    return manifest.folders.findIndex(f => f.id === matchedSubHub.id);
  }, [manifest, matchedSubHub]);

  const openSubHubScene = useCallback(
    (folder: CuratedHubFolder) => {
      navigate(getSubHubScenePath(manifest?.id || hubId, folder.id));
    },
    [navigate, manifest?.id, hubId]
  );

  const stepSubHubScene = useCallback(
    (dir: -1 | 1) => {
      if (!manifest || manifest.folders.length <= 1 || subHubIndex < 0) return;
      const nextIdx = (subHubIndex + dir + manifest.folders.length) % manifest.folders.length;
      const target = manifest.folders[nextIdx];
      if (target) openSubHubScene(target);
    },
    [manifest, subHubIndex, openSubHubScene]
  );

  const spotlightFolder = useMemo(() => {
    if (visibleFolders.length === 0) return manifest?.folders[0] || null;
    return visibleFolders[0] || null;
  }, [visibleFolders, manifest?.folders]);

  // Featured rows shown on the Parent Hub Directory Scene so parent hubs also have Hero + Rows
  const parentFeaturedRowPairs = useMemo(() => {
    const foldersPool = visibleFolders.length > 0 ? visibleFolders : manifest?.folders || [];
    const out: Array<{ folder: CuratedHubFolder; source: CuratedHubSource }> = [];
    for (const folder of foldersPool) {
      if (folder.sources && folder.sources.length > 0) {
        out.push({ folder, source: folder.sources[0] });
      }
      if (out.length >= 6) break;
    }
    return out;
  }, [visibleFolders, manifest?.folders]);

  const filterAndSortItems = useCallback(
    (folder: CuratedHubFolder, src: CuratedHubSource): NormalizedMediaStub[] => {
      const key = `${folder.collectionId}:${folder.id}:${src.id}`;
      const st = rowStates[key];
      let items = [...(st?.items || [])];
      const q = searchQuery.trim().toLowerCase();

      if (q) {
        items = items.filter(
          m =>
            m.title.toLowerCase().includes(q) ||
            (m.genres || []).some(g => g.toLowerCase().includes(q))
        );
      }

      if (filterSort === 'vote_average.desc' || filterSort === 'popularity.desc') {
        items.sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
      } else if (filterSort === 'release_date.desc') {
        items.sort((a, b) => String(b.year || '').localeCompare(String(a.year || '')));
      } else if (filterSort === 'mdblist_rank') {
        items.sort((a, b) => (a.rank || 0) - (b.rank || 0));
      }

      return items;
    },
    [rowStates, searchQuery, filterSort]
  );

  const folderRows = useMemo(() => {
    if (!matchedSubHub) return [];
    return matchedSubHub.sources.filter(src => {
      if (mediaFilter !== 'all' && src.mediaType !== mediaFilter) return false;
      return true;
    });
  }, [matchedSubHub, mediaFilter]);

  const fetchRow = useCallback(
    async (folder: CuratedHubFolder, source: CuratedHubSource, force: boolean = false) => {
      const key = `${folder.collectionId}:${folder.id}:${source.id}`;
      if (!force && requestedKeysRef.current.has(key)) return;
      requestedKeysRef.current.add(key);

      setRowStates(prev => {
        const cur = prev[key];
        return {
          ...prev,
          [key]: {
            items: cur?.items || [],
            isLoading: (cur?.items?.length || 0) === 0,
            isRefreshing: true,
            error: null
          }
        };
      });

      try {
        const res = await api.getCustomCollectionSourceItems(
          folder.collectionId,
          folder.id,
          source.id,
          1
        );
        const mapped = res?.items || [];
        setRowStates(prev => ({
          ...prev,
          [key]: {
            items: mapped,
            isLoading: false,
            isRefreshing: false,
            error: null
          }
        }));
      } catch (err: any) {
        setRowStates(prev => ({
          ...prev,
          [key]: {
            items: prev[key]?.items || [],
            isLoading: false,
            isRefreshing: false,
            error: err?.message || `Unable to load ${source.title}`
          }
        }));
      }
    },
    []
  );

  // Eagerly load first EAGER_ROW_COUNT rows for active Sub-Hub Scene OR Parent Hub Directory Scene
  useEffect(() => {
    if (matchedSubHub && matchedSubHub.sources.length > 0) {
      const rowsToPrime = matchedSubHub.sources
        .filter(src => mediaFilter === 'all' || src.mediaType === mediaFilter)
        .slice(0, EAGER_ROW_COUNT);
      for (const src of rowsToPrime) {
        void fetchRow(matchedSubHub, src, false);
      }
      return;
    }

    if (!matchedSubHub && parentFeaturedRowPairs.length > 0) {
      for (const pair of parentFeaturedRowPairs.slice(0, EAGER_ROW_COUNT)) {
        void fetchRow(pair.folder, pair.source, false);
      }
    }
  }, [matchedSubHub, mediaFilter, parentFeaturedRowPairs, fetchRow]);

  const handleHeroPlay = useCallback(
    (media: NormalizedMediaStub) => {
      navigate(
        media.mediaType === 'tv'
          ? `/sources/tv/${encodeURIComponent(media.id)}/1/1`
          : `/sources/movie/${encodeURIComponent(media.id)}`
      );
    },
    [navigate]
  );

  const subHubHeroSourceRows = useMemo<HeroRowSourceOption[]>(() => {
    if (!matchedSubHub) return [];
    return matchedSubHub.sources
      .filter(src => mediaFilter === 'all' || src.mediaType === mediaFilter)
      .map(src => ({
        id: src.id,
        label: src.title,
        items: rowStates[`${matchedSubHub.collectionId}:${matchedSubHub.id}:${src.id}`]?.items || []
      }));
  }, [matchedSubHub, mediaFilter, rowStates]);

  // Build interactive Hero Showcase slides from loaded rows & user's Hero Catalog selection
  const subHubHeroSlides = useMemo<UnifiedHeroSlide[]>(() => {
    if (!matchedSubHub) return [];
    const fallbackItems: NormalizedMediaStub[] = [];
    const labelById = new Map<string, string>();
    const matchingSources = matchedSubHub.sources.filter(
      src => mediaFilter === 'all' || src.mediaType === mediaFilter
    );

    for (const src of matchingSources) {
      const key = `${matchedSubHub.collectionId}:${matchedSubHub.id}:${src.id}`;
      const items = rowStates[key]?.items || [];
      for (const item of items) {
        if (!labelById.has(item.id)) {
          labelById.set(item.id, src.title);
          fallbackItems.push(item);
        }
      }
    }

    const picked = resolveHeroViewSlides(heroViewConfig, subHubHeroSourceRows, fallbackItems);
    return picked.map(item => ({
      media: item,
      listLabel: labelById.get(item.id) || matchedSubHub.title
    }));
  }, [matchedSubHub, mediaFilter, rowStates, heroViewConfig, subHubHeroSourceRows]);

  const parentHeroSlides = useMemo<UnifiedHeroSlide[]>(() => {
    if (matchedSubHub) return [];
    const seen = new Set<string>();
    const slides: UnifiedHeroSlide[] = [];

    for (const pair of parentFeaturedRowPairs) {
      const key = `${pair.folder.collectionId}:${pair.folder.id}:${pair.source.id}`;
      const items = rowStates[key]?.items || [];
      for (const item of items.slice(0, 4)) {
        if (seen.has(item.id)) continue;
        if (!item.backdropUrl && !item.nativeBackdropUrl && !item.posterUrl) continue;
        seen.add(item.id);
        slides.push({
          media: item,
          listLabel: pair.folder.title
        });
        if (slides.length >= 12) return slides;
      }
    }
    return slides;
  }, [matchedSubHub, parentFeaturedRowPairs, rowStates]);

  const handleRefreshVisibleRows = async () => {
    if (isRefreshingFolder) return;
    setIsRefreshingFolder(true);
    try {
      if (matchedSubHub) {
        const loadedRows = folderRows.filter(src =>
          requestedKeysRef.current.has(`${matchedSubHub.collectionId}:${matchedSubHub.id}:${src.id}`)
        );
        const targets = loadedRows.length > 0 ? loadedRows : folderRows.slice(0, EAGER_ROW_COUNT);
        await Promise.allSettled(targets.map(src => fetchRow(matchedSubHub, src, true)));
      } else if (parentFeaturedRowPairs.length > 0) {
        await Promise.allSettled(
          parentFeaturedRowPairs.map(pair => fetchRow(pair.folder, pair.source, true))
        );
      }
    } finally {
      setIsRefreshingFolder(false);
    }
  };

  if (isLoadingHub) {
    return (
      <div className="max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 py-10 sm:py-14 w-full flex flex-col gap-10">
        <div className="h-[280px] sm:h-[360px] rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 pt-2">
          {SKELETON_SLOTS.map(slot => (
            <div
              key={slot}
              className="aspect-[16/9] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (hubError || !manifest) {
    return (
      <div className="max-w-3xl mx-auto px-6 sm:px-10 py-24 text-center">
        <h1 className="text-3xl font-bold font-display text-white">Hub Unavailable</h1>
        <p className="text-sm text-zinc-400 mt-3">{hubError || `Could not find hub "${hubId}".`}</p>
        <button
          type="button"
          onClick={() => navigate('/hubs')}
          className="mt-8 px-6 py-3 rounded-xl bg-[var(--accent-pineapple)] hover:bg-[var(--accent-pineapple-bright)] text-black text-sm font-semibold transition-colors cursor-pointer"
        >
          Browse All Hubs
        </button>
      </div>
    );
  }

  if (isMissingSubHub) {
    return (
      <div className="max-w-3xl mx-auto px-6 sm:px-10 py-24 text-center">
        <h1 className="text-3xl font-bold font-display text-white">Sub-Hub Scene Not Found</h1>
        <p className="text-sm text-zinc-400 mt-3">
          Could not find scene &ldquo;{activeSubHubParam}&rdquo; in {manifest.name}.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate(getHubParentPath(manifest.id))}
            className="px-6 py-3 rounded-xl bg-[var(--accent-pineapple)] hover:bg-[var(--accent-pineapple-bright)] text-black text-sm font-semibold transition-colors cursor-pointer"
          >
            Open {manifest.name} Scenes
          </button>
          <button
            type="button"
            onClick={() => navigate('/hubs')}
            className="px-6 py-3 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-zinc-200 text-sm font-semibold transition-colors cursor-pointer"
          >
            All Curated Hubs
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // SCENE 1: DEDICATED STANDALONE SUB-HUB SCENE
  // ============================================================================
  if (isSubHubScene && matchedSubHub) {
    const visibleSources = matchedSubHub.sources.filter(src => {
      if (mediaFilter !== 'all' && src.mediaType !== mediaFilter && src.mediaType !== 'ALL') return false;
      if (selectedRowId !== 'all' && src.id !== selectedRowId) return false;
      return true;
    });

    const hasSiblings = manifest.folders.length > 1;
    const prevFolder =
      hasSiblings && subHubIndex >= 0
        ? manifest.folders[(subHubIndex - 1 + manifest.folders.length) % manifest.folders.length]
        : null;
    const nextFolder =
      hasSiblings && subHubIndex >= 0
        ? manifest.folders[(subHubIndex + 1) % manifest.folders.length]
        : null;

    return (
      <div className="flex-1 overflow-y-auto bg-[#0b0c09] text-zinc-100 min-h-screen pb-28">
        {/* Full-Bleed Sub-Hub Scene Hero Showcase */}
        <UnifiedHeroShowcase
          slides={subHubHeroSlides}
          trackingMap={trackingMap}
          onSelectMedia={onSelectMedia}
          onWatchNow={handleHeroPlay}
          onQuickAction={onQuickAction}
          ariaLabel={`${matchedSubHub.title} Featured Showcase`}
          fallbackBackdropUrl={matchedSubHub.heroBackdropUrl || matchedSubHub.coverImageUrl}
          fallbackEyebrow={`${manifest.name}${hasSiblings ? ` · Scene ${subHubIndex + 1} of ${manifest.folders.length}` : ''}`}
          fallbackTitle={matchedSubHub.title}
          fallbackSubtitle={
            matchedSubHub.subtitle ||
            `${getHubTitleBarLabel(manifest.id)} · ${matchedSubHub.sources.length} curated rows`
          }
          onOpenHeroPicker={() => setIsHeroPickerOpen(true)}
          heroCustomCount={heroViewConfig.selectedRowIds.length + heroViewConfig.pinnedItems.length}
          heroPickerTitle={`Customize ${matchedSubHub.title} Hero catalogs`}
          topBarLeft={
            <nav
              aria-label="Hub breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-xs text-stone-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
            >
              <button
                type="button"
                onClick={() => navigate('/hubs')}
                className="hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer font-medium whitespace-nowrap"
              >
                Curated Hubs
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <button
                type="button"
                onClick={() => navigate(getHubParentPath(manifest.id))}
                className="hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer font-medium whitespace-nowrap"
              >
                {manifest.name}
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span className="text-white font-semibold whitespace-nowrap">{matchedSubHub.title}</span>
            </nav>
          }
          topBarRight={
            <div className="flex flex-wrap items-center gap-2">
              {manifest.id === 'genres' && (
                <button
                  type="button"
                  onClick={() => navigate(`/genre/${encodeURIComponent(toGenreRouteSlug(matchedSubHub.title, matchedSubHub.id))}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:bg-white/[0.14] text-xs font-semibold text-stone-100 hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-pineapple)]" />
                  <span>Deep Filter</span>
                </button>
              )}

              {hasSiblings && (
                <button
                  type="button"
                  onClick={() => navigate(getHubParentPath(manifest.id))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:bg-white/[0.14] text-xs font-semibold text-stone-100 hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[var(--accent-pineapple)]" />
                  <span>All ({manifest.folders.length})</span>
                </button>
              )}

              {hasSiblings && prevFolder && nextFolder && (
                <div className="flex items-center gap-1 hero-frosted-chip rounded-xl p-0.5">
                  <button
                    type="button"
                    onClick={() => openSubHubScene(prevFolder)}
                    title={`Previous: ${prevFolder.title}`}
                    aria-label={`Previous: ${prevFolder.title}`}
                    className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 text-[11px] font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                    {subHubIndex + 1} / {manifest.folders.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => openSubHubScene(nextFolder)}
                    title={`Next: ${nextFolder.title}`}
                    aria-label={`Next: ${nextFolder.title}`}
                    className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleRefreshVisibleRows}
                disabled={isRefreshingFolder}
                aria-label={`Refresh ${matchedSubHub.title} rows`}
                title="Refresh rows"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:bg-white/[0.14] text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingFolder ? 'animate-spin text-[var(--accent-pineapple)]' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          }
        />

        {/* Sleek Hairline Filter & Sort Toolbar */}
        <section
          aria-label="Sub-hub catalog filters"
          className="max-w-[1440px] mx-auto px-4 sm:px-7 lg:px-12 pt-5 pb-3 border-b border-white/[0.06] mb-3"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Format filter" className="flex items-center gap-1">
              {(
                [
                  { value: 'all', label: 'All' },
                  { value: 'MOVIE', label: 'Movies' },
                  { value: 'TV', label: 'TV Shows' }
                ] as const
              ).map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMediaFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mediaFilter === opt.value
                      ? 'bg-white text-zinc-950 font-bold'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Sort collection items"
              value={filterSort}
              onChange={e => setFilterSort(e.target.value)}
              className="bg-white/[0.05] text-zinc-100 border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs font-medium focus:outline-none focus:border-white/30 cursor-pointer"
            >
              <option value="" className="bg-zinc-950">Curated Order</option>
              <option value="mdblist_rank" className="bg-zinc-950">MDBList Rank</option>
              <option value="vote_average.desc" className="bg-zinc-950">Highest Rated</option>
              <option value="popularity.desc" className="bg-zinc-950">Most Popular</option>
              <option value="release_date.desc" className="bg-zinc-950">Newest Releases</option>
            </select>

            <select
              aria-label="Select collection row"
              value={selectedRowId}
              onChange={e => setSelectedRowId(e.target.value)}
              className="bg-white/[0.05] text-zinc-100 border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs font-medium focus:outline-none focus:border-white/30 cursor-pointer max-w-[220px] truncate"
            >
              <option value="all" className="bg-zinc-950">All Collections ({folderRows.length})</option>
              {folderRows.map(r => (
                <option key={r.id} value={r.id} className="bg-zinc-950">{r.title}</option>
              ))}
            </select>

            <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                <input
                  type="text"
                  placeholder={`Filter ${matchedSubHub.title}...`}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="bg-white/[0.05] text-zinc-100 placeholder-zinc-500 border border-white/[0.1] rounded-lg pl-8 pr-3 py-1.5 text-xs font-medium focus:outline-none focus:border-white/30 w-full sm:w-56"
                />
              </div>
              {(filterSort || selectedRowId !== 'all' || searchQuery || mediaFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterSort('');
                    setSelectedRowId('all');
                    setSearchQuery('');
                    setMediaFilter('all');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Sub-Hub Catalog Rows */}
        <div className="max-w-[1440px] mx-auto px-3.5 sm:px-7 lg:px-12 pt-2 flex flex-col gap-5 sm:gap-6">
          {visibleSources.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center gap-3 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <Film className="w-8 h-8 text-zinc-500" />
              <p className="text-sm font-semibold text-zinc-300">
                No rows match your active filter in {matchedSubHub.title}.
              </p>
            </div>
          ) : (
            visibleSources.map(source => {
              const key = `${matchedSubHub.collectionId}:${matchedSubHub.id}:${source.id}`;
              const state = rowStates[key] || {
                items: [],
                isLoading: true,
                isRefreshing: false,
                error: null
              };
              const filteredItems = filterAndSortItems(matchedSubHub, source);
              const q = searchQuery.trim().toLowerCase();
              if (q && !source.title.toLowerCase().includes(q) && filteredItems.length === 0) {
                return null;
              }

              return (
                <HubRowSection
                  key={key}
                  folder={matchedSubHub}
                  source={source}
                  state={state}
                  filteredItems={filteredItems}
                  searchQuery={searchQuery}
                  trackingMap={trackingMap}
                  onSelectMedia={onSelectMedia}
                  onQuickAction={onQuickAction}
                  onOpenNuvio={onOpenNuvio}
                  onVisible={(f, s) => void fetchRow(f, s, false)}
                  onRetry={(f, s) => void fetchRow(f, s, true)}
                  onSeeAll={(f, s, items) => {
                    const rowPath = `${encodeURIComponent(f.id)}/${encodeURIComponent(s.id)}`;
                    const backPath = hasSiblings
                      ? getSubHubScenePath(manifest.id, f.id)
                      : getHubParentPath(manifest.id);

                    if (onOpenBrowseModal) {
                      onOpenBrowseModal({
                        title: `${f.title} · ${s.title}`,
                        subtitle: `${manifest.name} · ${s.mediaType === 'TV' ? 'Series' : 'Movie'}`,
                        items,
                        scope: 'hub',
                        collectionId: f.collectionId,
                        rowId: rowPath,
                        backTo: backPath
                      });
                    } else {
                      navigate(`/see-all/hub/${encodeURIComponent(f.collectionId)}/${rowPath}`);
                    }
                  }}
                />
              );
            })
          )}
        </div>

        <HeroRowPickerModal
          isOpen={isHeroPickerOpen}
          onClose={() => setIsHeroPickerOpen(false)}
          title={matchedSubHub.title}
          config={heroViewConfig}
          defaultMaxSlides={10}
          sourceRows={subHubHeroSourceRows}
          onChangeConfig={handleHeroViewConfigChange}
        />
      </div>
    );
  }

  // ============================================================================
  // SCENE 2: PARENT HUB SCENE (Hero Showcase + Sub-Hub Scene Directory + Rows)
  // ============================================================================
  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0c09] text-zinc-100 min-h-screen pb-28">
      {/* Compact Clean Parent Hub Directory Header */}
      <div className="relative pt-6 pb-4 px-4 sm:px-7 lg:px-12 bg-gradient-to-b from-zinc-900/80 via-zinc-950/40 to-transparent border-b border-white/[0.06]">
        <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <nav aria-label="Hub breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-stone-400">
              <button
                type="button"
                onClick={() => navigate('/hubs')}
                className="hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer"
              >
                Curated Hubs
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
              <span className="text-white font-semibold">{manifest.name}</span>
            </nav>

            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0">
                {getHubIcon(manifest.id)}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
                {manifest.name}
              </h1>
            </div>

            {manifest.subtitle && (
              <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl">
                {manifest.subtitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {manifest.id === 'anime' && (
              <button
                type="button"
                onClick={() => navigate('/schedule')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-stone-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5 text-[var(--accent-pineapple)]" />
                <span>Simulcast Schedules</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/hubs')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-stone-100 hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--accent-pineapple)]" />
              <span>All Hubs</span>
            </button>

            <button
              type="button"
              onClick={handleRefreshVisibleRows}
              disabled={isRefreshingFolder}
              aria-label={`Refresh ${manifest.name} rows`}
              title="Refresh rows"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingFolder ? 'animate-spin text-[var(--accent-pineapple)]' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hub Editorial Identity Bar + Sub-Hub Filter Toolbar */}
      <section className="max-w-[1440px] mx-auto px-3.5 sm:px-7 lg:px-12 pt-5 sm:pt-6 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] flex items-center justify-center shrink-0">
              {getHubIcon(manifest.id)}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center flex-wrap gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold font-display text-white tracking-tight">
                  {manifest.name} Scenes
                </h2>
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  · {manifest.folders.length} standalone scenes
                </span>
              </div>
              {manifest.subtitle && (
                <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
                  {manifest.subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={folderQuery}
              onChange={e => setFolderQuery(e.target.value)}
              placeholder={`Search ${manifest.folders.length} ${manifest.name.toLowerCase()} scenes...`}
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/30"
            />
            {folderQuery && (
              <button
                type="button"
                onClick={() => setFolderQuery('')}
                aria-label="Clear scene search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {manifest.groups.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setSelectedGroup('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                selectedGroup === 'all'
                  ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              All Scenes ({manifest.folders.length})
            </button>
            {manifest.groups.map(grp => (
              <button
                key={grp}
                type="button"
                onClick={() => setSelectedGroup(grp)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedGroup === grp
                    ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {grp}
              </button>
            ))}
          </div>
        )}

        {visibleFolders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center gap-3 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <Compass className="w-8 h-8 text-zinc-500" />
            <p className="text-sm font-semibold text-zinc-300">
              No scenes match &ldquo;{folderQuery}&rdquo; in {manifest.name}.
            </p>
            {folderQuery && (
              <button
                type="button"
                onClick={() => setFolderQuery('')}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                Show all scenes
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {visibleFolders.map((folder, idx) => (
              <SubHubSceneCard
                key={folder.id}
                folder={folder}
                index={idx}
                onOpen={() => openSubHubScene(folder)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Featured Horizontal Media Rows Across This Hub's Sub-Scenes */}
      {parentFeaturedRowPairs.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-3.5 sm:px-7 lg:px-12 pt-10 sm:pt-12 space-y-4">
          <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border-subtle)] pb-3">
            <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
              Featured Across {manifest.name}
            </h2>
            <span className="text-xs font-mono text-zinc-400 tabular-nums whitespace-nowrap">
              {parentFeaturedRowPairs.length} featured rows
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {parentFeaturedRowPairs.map(({ folder, source }) => {
              const key = `${folder.collectionId}:${folder.id}:${source.id}`;
              const state = rowStates[key] || {
                items: [],
                isLoading: true,
                isRefreshing: false,
                error: null
              };
              return (
                <HubRowSection
                  key={key}
                  folder={folder}
                  source={source}
                  state={state}
                  filteredItems={state.items}
                  searchQuery=""
                  trackingMap={trackingMap}
                  sceneLabel={folder.title}
                  onOpenScene={() => openSubHubScene(folder)}
                  onSelectMedia={onSelectMedia}
                  onQuickAction={onQuickAction}
                  onOpenNuvio={onOpenNuvio}
                  onVisible={(f, s) => void fetchRow(f, s, false)}
                  onRetry={(f, s) => void fetchRow(f, s, true)}
                  onSeeAll={(f, s, items) => {
                    const rowPath = `${encodeURIComponent(f.id)}/${encodeURIComponent(s.id)}`;
                    if (onOpenBrowseModal) {
                      onOpenBrowseModal({
                        title: `${f.title} · ${s.title}`,
                        subtitle: `${manifest.name} · ${s.mediaType === 'TV' ? 'Series' : 'Movie'}`,
                        items,
                        scope: 'hub',
                        collectionId: f.collectionId,
                        rowId: rowPath,
                        backTo: getHubParentPath(manifest.id)
                      });
                    } else {
                      navigate(`/see-all/hub/${encodeURIComponent(f.collectionId)}/${rowPath}`);
                    }
                  }}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
