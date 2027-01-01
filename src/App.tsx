import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import {
  NormalizedMediaStub,
  ContinueWatchingItem,
  NuvioAccountStatus,
  TrackingRecord,
  WatchHistoryEntry,
  CustomList,
  Profile,
  WatchStatus,
  TrendingSpotlightPayload,
  OwnerAuthStatus
} from './types/index.js';
import { api } from './services/api.js';
import { syncPermanentSettingsOnBoot } from './services/settingsPersistence.js';
import { RouterProvider, useRouter } from './router/index.js';
import { Sidebar, NavView } from './components/layout/Sidebar.js';
import { TopNav } from './components/layout/TopNav.js';
import { MobileBottomNav } from './components/layout/MobileBottomNav.js';
import { HomeView } from './views/HomeView.js';
import { NuvioTargetMedia } from './utils/nuvioCompanion.js';
import { PineappleLoadingScreen } from './components/common/PineappleLoadingScreen.js';
import { ProfileSelectorModal } from './components/profiles/ProfileSelectorModal.js';
import { WetrakrEnrollmentGate } from './components/auth/WetrakrEnrollmentGate.js';
import { getTokenData, StoredTokenData } from './services/accountsAuth.js';
import {
  isWetrakrTokenValid,
  shouldShowWetrakrEnrollmentGate,
  WETRAKR_AUTH_CHANGED_EVENT
} from './utils/wetrakrEnrollment.js';
import { initAndroidNativeBridge } from './services/androidNative.js';
import {
  apiFetch,
  BackendConnectivityState,
  getBackendConnectivity,
  probeMobileNodeHealth,
  subscribeBackendConnectivity,
  testBackendConnection
} from './services/embeddedLocalServer.js';

// Lazy-load secondary views so initial load remains ultra-fast
const TitleDetailsView = lazy(() => import('./views/TitleDetailsView.js').then(m => ({ default: m.TitleDetailsView })));
const PlayerView = lazy(() => import('./views/PlayerView.js').then(m => ({ default: m.PlayerView })));
const XperienceGroupsView = lazy(() => import('./views/XperienceGroupsView.js').then(m => ({ default: m.XperienceGroupsView })));
const XperienceCatalogsView = lazy(() => import('./views/XperienceCatalogsView.js').then(m => ({ default: m.XperienceCatalogsView })));
const DiscoverView = lazy(() => import('./views/DiscoverView.js').then(m => ({ default: m.DiscoverView })));
const WatchlistView = lazy(() => import('./views/WatchlistView.js').then(m => ({ default: m.WatchlistView })));
const ScheduleView = lazy(() => import('./views/ScheduleView.js').then(m => ({ default: m.ScheduleView })));
const ContinueWatchingView = lazy(() => import('./views/ContinueWatchingView.js').then(m => ({ default: m.ContinueWatchingView })));
const WatchHistoryView = lazy(() => import('./views/WatchHistoryView.js').then(m => ({ default: m.WatchHistoryView })));
const SearchView = lazy(() => import('./views/SearchView.js').then(m => ({ default: m.SearchView })));
const SeeAllView = lazy(() => import('./views/SeeAllView.js').then(m => ({ default: m.SeeAllView })));
const RecommendationsView = lazy(() => import('./views/RecommendationsView.js').then(m => ({ default: m.RecommendationsView })));
const ConnectionsView = lazy(() => import('./views/ConnectionsView.js').then(m => ({ default: m.ConnectionsView })));
const AddonsView = lazy(() => import('./views/AddonsView.js').then(m => ({ default: m.AddonsView })));
const SettingsView = lazy(() => import('./views/SettingsView.js').then(m => ({ default: m.SettingsView })));
const AnnouncementsView = lazy(() => import('./views/AnnouncementsView.js').then(m => ({ default: m.AnnouncementsView })));
const SourceSelectionView = lazy(() => import('./views/SourceSelectionView.js').then(m => ({ default: m.SourceSelectionView })));
const DeckView = lazy(() => import('./views/DeckView.js').then(m => ({ default: m.DeckView })));
const AsianHubView = lazy(() => import('./views/AsianHubView.js').then(m => ({ default: m.AsianHubView })));
const ListsView = lazy(() => import('./views/ListsView.js').then(m => ({ default: m.ListsView })));
const CuratedHubView = lazy(() => import('./views/CuratedHubView.js').then(m => ({ default: m.CuratedHubView })));
const CommandSearchModal = lazy(() => import('./components/search/CommandSearchModal.js').then(m => ({ default: m.CommandSearchModal })));
const NuvioCompanionModal = lazy(() => import('./components/nuvio/NuvioCompanionModal.js').then(m => ({ default: m.NuvioCompanionModal })));

const RouteFallback = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-zinc-400">
    <div className="w-8 h-8 rounded-full border-2 border-white/15 border-t-white animate-spin" />
    <span className="text-xs font-mono tracking-wider uppercase text-zinc-500">Loading view...</span>
  </div>
);

function toNuvioTargetMedia(media: NormalizedMediaStub | NuvioTargetMedia): NuvioTargetMedia {
  const stub = media as Partial<NormalizedMediaStub>;
  const existing = media as Partial<NuvioTargetMedia>;
  const inferredTmdbId =
    existing.tmdbId ??
    stub.tmdbId ??
    (typeof stub.id === 'string' && /^tmdb-(?:movie|tv)-(\d+)/i.test(stub.id)
      ? Number(stub.id.match(/^tmdb-(?:movie|tv)-(\d+)/i)?.[1])
      : undefined);

  return {
    title: media.title,
    mediaType: existing.mediaType === 'episode' ? 'episode' : media.mediaType === 'tv' ? 'tv' : 'movie',
    tmdbId: Number.isFinite(inferredTmdbId) ? inferredTmdbId : undefined,
    tvdbId: existing.tvdbId ?? stub.tvdbId,
    imdbId: existing.imdbId ?? stub.imdbId,
    seasonNumber: existing.seasonNumber,
    episodeNumber: existing.episodeNumber,
    episodeTitle: existing.episodeTitle,
    episodeId: existing.episodeId,
    year: existing.year ?? stub.year,
    posterUrl: existing.posterUrl ?? stub.posterUrl,
    backdropUrl: existing.backdropUrl ?? stub.backdropUrl,
    overview: existing.overview ?? stub.overview,
    action: existing.action ?? 'open',
    progressPercent: existing.progressPercent,
    positionSeconds: existing.positionSeconds,
    durationSeconds: existing.durationSeconds
  };
}

function PineappleApp() {
  const { route, navigate, goBack } = useRouter();

  // Sidebar & global modal states
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCommandSearchOpen, setIsCommandSearchOpen] = useState(false);
  const [nuvioModalMedia, setNuvioModalMedia] = useState<NuvioTargetMedia | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('nosplash') === '1') {
        return false;
      }
      if (sessionStorage.getItem('pineapple_splash_dismissed') === '1') {
        return false;
      }
    } catch {}
    return true;
  });

  const [wetrakrToken, setWetrakrToken] = useState<StoredTokenData>(() => getTokenData('wetrakr'));

  useEffect(() => {
    const syncToken = () => setWetrakrToken(getTokenData('wetrakr'));
    const onAuthChanged = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!detail || detail.service === 'wetrakr') {
        syncToken();
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === 'pineapple_token_wetrakr') {
        syncToken();
      }
    };
    window.addEventListener(WETRAKR_AUTH_CHANGED_EVENT, onAuthChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(WETRAKR_AUTH_CHANGED_EVENT, onAuthChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const wetrakrEnrollmentRequired = shouldShowWetrakrEnrollmentGate({ token: wetrakrToken });
  const wetrakrEnrollmentReason: 'expired' | 'missing' =
    Boolean(wetrakrToken?.access_token) && !isWetrakrTokenValid(wetrakrToken) ? 'expired' : 'missing';

  const handleWetrakrEnrolled = useCallback(
    (username: string) => {
      setWetrakrToken(getTokenData('wetrakr'));
      setToastMessage(`Enrolled with WeTrakr as ${username}`);
    },
    []
  );

  const toggleSidebar = useCallback(() => {
    setIsSidebarOpen(prev => !prev);
  }, []);

  const openSidebar = useCallback(() => {
    setIsSidebarOpen(true);
  }, []);

  const openCommandSearch = useCallback(() => {
    setIsCommandSearchOpen(true);
  }, []);

  const handleCustomizeHome = useCallback(() => {
    navigate('/?customize=1');
  }, [navigate]);

  const handleGoBackHome = useCallback(() => {
    goBack('/');
  }, [goBack]);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  // Owner Authentication State (unlocked by default) & Backend Connectivity State
  const [ownerAuth, setOwnerAuth] = useState<OwnerAuthStatus>({
    configured: true,
    setupRequired: false,
    authenticated: true,
    mode: 'claimed',
    ownerId: 'owner'
  });
  const [backendConn, setBackendConn] = useState<BackendConnectivityState>(() => getBackendConnectivity());

  const checkOwnerAuth = useCallback(async () => {
    try {
      const status = await api.getOwnerAuthStatus();
      setOwnerAuth({ ...status, authenticated: true, setupRequired: false });
      return status;
    } catch {
      const fallbackUnlocked: OwnerAuthStatus = {
        configured: true,
        setupRequired: false,
        authenticated: true,
        mode: 'claimed',
        ownerId: 'owner',
        offline: true,
        error: 'Unable to reach backend server.'
      };
      setOwnerAuth(fallbackUnlocked);
      return null;
    }
  }, []);

  useEffect(() => {
    initAndroidNativeBridge();
    const unsubConn = subscribeBackendConnectivity(next => {
      setBackendConn(next);
    });
    const onNetOrResume = () => {
      void probeMobileNodeHealth().then(() => {
        void testBackendConnection().then(res => {
          if (res.ok) {
            void checkOwnerAuth();
          }
        });
      });
    };
    window.addEventListener('pineapple-network-change', onNetOrResume);
    window.addEventListener('pineapple-app-resume', onNetOrResume);
    return () => {
      unsubConn();
      window.removeEventListener('pineapple-network-change', onNetOrResume);
      window.removeEventListener('pineapple-app-resume', onNetOrResume);
    };
  }, [checkOwnerAuth]);

  useEffect(() => {
    const syncHealthFlags = () => {
      apiFetch('/api/health')
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (typeof data?.capabilities?.serverless === 'boolean') {
            try {
              sessionStorage.setItem('pineapple_backend_serverless', data.capabilities.serverless ? '1' : '0');
            } catch {}
          }
        })
        .catch(() => {});
    };

    checkOwnerAuth();
    syncHealthFlags();

    const onMobileNodeReady = () => {
      syncHealthFlags();
      void checkOwnerAuth();
    };
    window.addEventListener('pineapple-mobile-node-ready', onMobileNodeReady);
    return () => {
      window.removeEventListener('pineapple-mobile-node-ready', onMobileNodeReady);
    };
  }, [checkOwnerAuth]);

  const handleLockApp = useCallback(async () => {
    await api.logoutOwner();
    setOwnerAuth(prev => ({ ...prev, authenticated: true, setupRequired: false }));
    setToastMessage('Vault lock is disabled.');
    setTimeout(() => setToastMessage(null), 3500);
  }, []);

  // Global Cmd/Ctrl + K quick search shortcut
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  // Reconcile permanent user settings/custom addons on boot once authenticated (never bake private API keys into client bundle)
  useEffect(() => {
    if (!ownerAuth?.authenticated) return;
    syncPermanentSettingsOnBoot().catch(() => {});
  }, [ownerAuth?.authenticated]);

  // User Profile (backed by /api/auth/profiles)
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [currentProfile, setCurrentProfile] = useState<Profile>({
    id: 'profile-pineapple',
    name: 'Pineapple (Main)',
    avatar: 'pineapple',
    isKids: false,
    createdAt: new Date().toISOString(),
    lastActive: new Date().toISOString()
  });
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  // Tracking, Lists, History, Spotlight, and Nuvio State
  const [trackingList, setTrackingList] = useState<TrackingRecord[]>([]);
  const [lists, setLists] = useState<CustomList[]>([]);
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>([]);
  const [continueWatchingItems, setContinueWatchingItems] = useState<ContinueWatchingItem[]>([]);
  const [trendingSpotlight, setTrendingSpotlight] = useState<TrendingSpotlightPayload | null>(null);
  const [nuvioStatus, setNuvioStatus] = useState<NuvioAccountStatus | null>(null);
  const [isSyncingNuvio, setIsSyncingNuvio] = useState<boolean>(false);

  const historyCount = watchHistory.length;

  const refreshCoreData = useCallback(() => {
    api.getTracking().then(res => setTrackingList(Array.isArray(res) ? res : [])).catch(() => {});
    api.getLists().then(res => setLists(Array.isArray(res) ? res : [])).catch(() => {});
    api.getWatchHistory().then(res => setWatchHistory(Array.isArray(res) ? res : [])).catch(() => {});
    api.getContinueWatching().then(res => setContinueWatchingItems(Array.isArray(res) ? res : [])).catch(() => {});
    api.getProfiles().then(res => {
      if (Array.isArray(res?.profiles)) setProfiles(res.profiles);
      if (res?.currentProfile) setCurrentProfile(res.currentProfile);
    }).catch(() => {});
  }, []);

  const refreshNuvioStatus = useCallback((forceRefresh = true) => {
    api.getNuvioStatus(forceRefresh).then(res => setNuvioStatus(res || null)).catch(() => {});
  }, []);

  // Load initial app state once authenticated
  useEffect(() => {
    if (!ownerAuth?.authenticated) return;
    const syncAll = () => {
      refreshCoreData();
      api.getNuvioStatus().then(res => setNuvioStatus(res || null)).catch(() => {});
      api.getTrendingSpotlight().then(res => setTrendingSpotlight(res || null)).catch(() => {});
    };
    syncAll();
    window.addEventListener('pineapple-mobile-node-ready', syncAll);
    return () => {
      window.removeEventListener('pineapple-mobile-node-ready', syncAll);
    };
  }, [ownerAuth?.authenticated, refreshCoreData]);

  const trackingMap = useMemo(() => {
    const map: Record<string, TrackingRecord> = {};
    trackingList.forEach(t => {
      map[t.mediaId] = t;
    });
    return map;
  }, [trackingList]);

  const allMediaMap = useMemo(() => {
    const map: Record<string, NormalizedMediaStub> = {};
    trackingList.forEach(t => {
      map[t.mediaId] = {
        id: t.mediaId,
        mediaType: t.mediaType,
        title: t.title,
        posterUrl: t.posterUrl,
        backdropUrl: t.backdropUrl,
        year: t.year,
        genres: t.genres || [],
        voteAverage: t.userRating || 0
      };
    });
    return map;
  }, [trackingList]);

  const watchlistItems = useMemo<NormalizedMediaStub[]>(() => {
    return trackingList
      .filter(t => t.status === 'plan_to_watch')
      .map(t => ({
        id: t.mediaId,
        mediaType: t.mediaType,
        title: t.title,
        posterUrl: t.posterUrl,
        backdropUrl: t.backdropUrl,
        year: t.year,
        genres: t.genres || [],
        voteAverage: t.userRating || 0
      }));
  }, [trackingList]);

  const libraryItems = useMemo<NormalizedMediaStub[]>(() => {
    return trackingList
      .filter(t => t.status && t.status !== 'untracked')
      .map(t => ({
        id: t.mediaId,
        mediaType: t.mediaType,
        title: t.title,
        posterUrl: t.posterUrl,
        backdropUrl: t.backdropUrl,
        year: t.year,
        genres: t.genres || [],
        voteAverage: t.userRating || 0
      }));
  }, [trackingList]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const handleSelectMedia = useCallback((media: NormalizedMediaStub) => {
    navigate(`/details/${media.mediaType || 'movie'}/${encodeURIComponent(media.id)}`);
  }, [navigate]);

  const handleOpenNuvio = useCallback((media: NormalizedMediaStub | NuvioTargetMedia) => {
    setNuvioModalMedia(toNuvioTargetMedia(media));
  }, []);

  const handleTrackingUpdated = useCallback((tracking: TrackingRecord) => {
    setTrackingList(prev => {
      const idx = prev.findIndex(t => t.mediaId === tracking.mediaId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = tracking;
        return copy;
      }
      return [tracking, ...prev];
    });
  }, []);

  const handleQuickAction = useCallback(
    async (
      action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
      media: NormalizedMediaStub
    ) => {
      try {
        const res = await api.quickAction({
          mediaId: media.id,
          action,
          mediaType: media.mediaType,
          title: media.title,
          posterUrl: media.posterUrl,
          backdropUrl: media.backdropUrl,
          year: media.year,
          genres: media.genres
        });
        if (res?.tracking) {
          handleTrackingUpdated(res.tracking);
        }
        if (action === 'toggle-watched') {
          showToast(res?.status === 'watched' ? `Marked "${media.title}" watched` : `Updated "${media.title}"`);
        } else if (action === 'toggle-watchlist') {
          showToast(res?.status === 'plan_to_watch' ? `Added "${media.title}" to Watchlist` : `Removed "${media.title}" from Watchlist`);
        } else if (action === 'toggle-favorite') {
          showToast(res?.favorite ? `Favorited "${media.title}"` : `Removed "${media.title}" from favorites`);
        }
      } catch {
        showToast('Could not update tracking status');
      }
    },
    [handleTrackingUpdated, showToast]
  );

  const handleSetTrackingStatus = useCallback(
    async (media: NormalizedMediaStub, status: WatchStatus) => {
      try {
        const res = await api.quickAction({
          mediaId: media.id,
          action: 'set-status',
          status,
          mediaType: media.mediaType,
          title: media.title,
          posterUrl: media.posterUrl,
          backdropUrl: media.backdropUrl,
          year: media.year,
          genres: media.genres
        });
        if (res?.tracking) {
          handleTrackingUpdated(res.tracking);
        }
        const label =
          status === 'on_hold'
            ? 'On Hold'
            : status === 'plan_to_watch'
            ? 'Plan to Watch'
            : status === 'watched'
            ? 'Completed'
            : status === 'watching'
            ? 'Watching'
            : status === 'dropped'
            ? 'Dropped'
            : 'removed';
        showToast(status === 'untracked' ? `Removed "${media.title}" from Library` : `Moved "${media.title}" to ${label}`);
      } catch {
        showToast('Could not update library status');
      }
    },
    [handleTrackingUpdated, showToast]
  );

  const handleCreateList = useCallback(
    async (name: string, description: string) => {
      try {
        const res = await api.createList({ name, description });
        if (res?.list) {
          setLists(prev => [res.list, ...prev]);
          showToast(`Created list "${res.list.name}"`);
        }
      } catch {
        showToast('Failed to create list');
      }
    },
    [showToast]
  );

  const handleSyncNuvio = useCallback(async () => {
    if (isSyncingNuvio) return;
    setIsSyncingNuvio(true);
    try {
      const res = await api.syncNuvioHistory();
      if (res?.success) {
        showToast(res.message || `Synced ${res.importedCount ?? 0} entries from Nuvio`);
        refreshCoreData();
        refreshNuvioStatus(true);
      } else {
        showToast(res?.error || res?.message || 'Nuvio sync failed');
      }
    } catch (err: any) {
      showToast(err?.message || 'Nuvio sync error');
    } finally {
      setIsSyncingNuvio(false);
    }
  }, [isSyncingNuvio, refreshCoreData, refreshNuvioStatus, showToast]);

  const handleSwitchProfile = useCallback(
    async (profileId: string, pin?: string) => {
      try {
        const res = await api.switchProfile(profileId, pin);
        if (res?.pinRequired) {
          return { success: false, error: res.error || 'Incorrect PIN', pinRequired: true };
        }
        if (res?.currentProfile) {
          setCurrentProfile(res.currentProfile);
          showToast(`Switched to "${res.currentProfile.name}"`);
          refreshCoreData();
          return { success: true };
        }
        return { success: false, error: res?.error || 'Could not switch profile' };
      } catch {
        showToast('Could not switch profile');
        return { success: false, error: 'Could not switch profile' };
      }
    },
    [refreshCoreData, showToast]
  );

  const handleCreateProfile = useCallback(
    async (name: string, avatar: string, isKids = false, pin?: string) => {
      try {
        const res = await api.createProfile({ name, avatar, isKids, pin });
        if (res?.success && res.profile) {
          setProfiles(prev => [...prev, res.profile!]);
          showToast(`Created profile "${res.profile.name}"`);
        } else {
          showToast(res?.error || 'Could not create profile');
        }
      } catch {
        showToast('Could not create profile');
      }
    },
    [showToast]
  );

  const handleUpdateProfile = useCallback(
    async (data: { profileId: string; name?: string; avatar?: string; isKids?: boolean; pin?: string | null }) => {
      try {
        const res = await api.updateProfile(data);
        if (res?.success) {
          if (Array.isArray(res.profiles)) setProfiles(res.profiles);
          if (res.currentProfile) setCurrentProfile(res.currentProfile);
          showToast('Profile settings saved');
          return { success: true };
        }
        return { success: false, error: res?.error || 'Could not update profile' };
      } catch {
        return { success: false, error: 'Could not update profile' };
      }
    },
    [showToast]
  );

  const handleDeleteHistoryEntry = useCallback(
    async (id: string) => {
      try {
        await api.deleteHistoryEntry(id);
        setWatchHistory(prev => prev.filter(item => item.id !== id));
        showToast('Removed entry from Watch History');
      } catch {
        showToast('Could not remove history entry');
      }
    },
    [showToast]
  );

  const handleLogManualWatch = useCallback(
    async (entry: {
      mediaId: string;
      title: string;
      mediaType: 'movie' | 'tv' | 'episode';
      seasonNumber?: number;
      episodeNumber?: number;
      episodeTitle?: string;
      progress?: number;
      durationMinutes?: number;
      posterUrl?: string;
      backdropUrl?: string;
    }) => {
      try {
        await api.logWatch(entry);
        const updated = await api.getWatchHistory();
        if (Array.isArray(updated)) setWatchHistory(updated);
        showToast(`Logged "${entry.title}" to Watch History`);
      } catch {
        showToast('Failed to log watch entry');
      }
    },
    [showToast]
  );

  const handleNavigate = useCallback((view: NavView) => {
    if (view === 'home') navigate('/');
    else if (view === 'discover') navigate('/discover');
    else if (view === 'hubs') navigate('/hubs');
    else if (view === 'asian-hub') navigate('/asian-hub');
    else if (view === 'recommendations') navigate('/recommendations');
    else if (view === 'groups') navigate('/groups');
    else if (view === 'xperience-catalogs') navigate('/catalogs');
    else if (view === 'genres') navigate('/genres');
    else if (view.startsWith('hub:')) navigate(`/hub/${encodeURIComponent(view.slice(4))}`);
    else if (view.startsWith('group:')) navigate(`/group/${encodeURIComponent(view.slice(6))}`);
    else if (view === 'event-hub') navigate('/?focusEventHub=1#home-event-hub');
    else if (view === 'announcements') navigate('/buzz');
    else if (view === 'xperience-collection') navigate('/hubs');
    else if (view === 'watchlist') navigate('/watchlist');
    else if (view === 'schedule') navigate('/schedule');
    else if (view === 'history') navigate('/history');
    else if (view === 'search') navigate('/search');
    else if (view === 'roulette') navigate('/roulette');
    else if (view === 'connections') navigate('/connections');
    else if (view === 'addons') navigate('/addons');
    else if (view === 'settings') navigate('/settings');
    else if (view === 'details') navigate('/details/movie/tmdb-movie-1003596');
    else if (view === 'player') navigate('/sources/movie/tmdb-movie-1003596');
    else navigate('/');
  }, [navigate]);

  const currentNavView: NavView = useMemo(() => {
    if (route.page === 'discover') return 'discover';
    if (route.page === 'hubs') return 'hubs';
    if (route.page === 'curated-hub') return `hub:${route.params.hubId || ''}`;
    if (route.page === 'asian-hub') return 'asian-hub';
    if (route.page === 'recommendations') return 'recommendations';
    if (route.page === 'groups') return 'groups';
    if (route.page === 'xperience-catalogs') return 'xperience-catalogs';
    if (route.page === 'genres') return 'genres';
    if (route.page === 'group' || route.page === 'folder') {
      return route.params.groupId === 'genres' ? 'genres' : `group:${route.params.groupId || ''}`;
    }
    if (route.page === 'announcements') return 'announcements';
    if (route.page === 'xperience-collection') return 'hubs';
    if (route.page === 'watchlist') return 'watchlist';
    if (route.page === 'schedule') return 'schedule';
    if (route.page === 'history') return 'history';
    if (route.page === 'search') return 'search';
    if (route.page === 'roulette') return 'roulette';
    if (route.page === 'connections') return 'connections';
    if (route.page === 'addons') return 'addons';
    if (route.page === 'settings') return 'settings';
    if (route.page === 'details') return 'details';
    if (route.page === 'player') return 'player';
    return 'home';
  }, [route.page, route.params.groupId, route.params.hubId]);

  const activeNuvioTracking = useMemo(() => {
    if (!nuvioModalMedia) return undefined;
    if (nuvioModalMedia.tmdbId) {
      const prefix = nuvioModalMedia.mediaType === 'tv' || nuvioModalMedia.mediaType === 'episode' ? 'tv' : 'movie';
      return trackingMap[`tmdb-${prefix}-${nuvioModalMedia.tmdbId}`];
    }
    return undefined;
  }, [nuvioModalMedia, trackingMap]);

  // Mandatory WeTrakr Enrollment Gate (blocks both shell and theater player until enrolled)
  if (wetrakrEnrollmentRequired) {
    if (showSplash) {
      return (
        <div className="min-h-screen bg-[#050507] text-zinc-100">
          <PineappleLoadingScreen durationMs={4500} onComplete={handleSplashComplete} />
        </div>
      );
    }
    return (
      <WetrakrEnrollmentGate
        reason={wetrakrEnrollmentReason}
        onEnrolled={handleWetrakrEnrolled}
      />
    );
  }

  // Dedicated Theater Mode for Player screen
  if (route.page === 'player') {
    return (
      <div className="fixed inset-0 w-full h-[100dvh] max-h-[100dvh] overflow-hidden bg-black text-zinc-100 flex flex-col antialiased select-none">
        <Suspense fallback={<RouteFallback />}>
          <PlayerView
            mediaType={route.params.mediaType || 'movie'}
            mediaId={route.params.id || ''}
            seasonNumber={route.params.season}
            episodeNumber={route.params.episode}
            onTrackingUpdated={handleTrackingUpdated}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050507] text-zinc-100 flex flex-col antialiased selection:bg-white selection:text-zinc-950 relative">
      {showSplash && (
        <PineappleLoadingScreen
          durationMs={4500}
          onComplete={handleSplashComplete}
        />
      )}
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 lg:bottom-6 right-4 sm:right-6 z-50 max-w-[calc(100vw-2rem)] bg-[#0d0d13]/90 backdrop-blur-2xl border border-white/15 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold text-white flex items-center gap-2.5 animate-smooth-in shadow-2xl"
        >
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Navigation Drawer */}
      <Sidebar
        isOpen={isSidebarOpen}
        onToggle={toggleSidebar}
        currentView={currentNavView}
        onNavigate={handleNavigate}
        onOpenCommandSearch={openCommandSearch}
        nuvioConnected={Boolean(nuvioStatus?.connected)}
        currentProfile={currentProfile}
        profiles={profiles}
        onSwitchProfile={handleSwitchProfile}
        continueWatchingCount={continueWatchingItems.length}
        watchlistCount={watchlistItems.length}
        historyCount={historyCount}
      />

      {/* Main Viewport Container */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Navigation */}
        <TopNav
          currentView={currentNavView}
          onNavigate={handleNavigate}
          onToggleSidebar={openSidebar}
          currentProfile={currentProfile}
          profiles={profiles}
          onSwitchProfile={handleSwitchProfile}
          onOpenCommandSearch={openCommandSearch}
          onCustomizeHome={handleCustomizeHome}
          showBackButton={route.page !== 'home' && route.page !== 'sources'}
          onGoBack={handleGoBackHome}
          nuvioConnected={Boolean(nuvioStatus?.connected)}
        />

        {/* Mobile Bottom Navigation Dock */}
        <MobileBottomNav currentView={currentNavView} onNavigate={handleNavigate} />

        {/* Non-intrusive Backend Connectivity Banner when dedicated backend drops offline */}
        {backendConn.status === 'offline' && (
          <div className="mx-3 sm:mx-6 mt-2 px-3.5 py-2 rounded-xl bg-rose-950/75 border border-rose-500/35 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2 z-30">
            <span className="truncate">
              Backend server unreachable ({backendConn.backendUrl || 'server'}). {backendConn.lastError || ''}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void testBackendConnection().then(res => {
                    if (res.ok) refreshCoreData();
                  });
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 text-white font-semibold cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 font-semibold cursor-pointer"
              >
                Server Settings
              </button>
            </div>
          </div>
        )}

        {/* View Routing */}
        <main className="flex-1 pb-28 sm:pb-16">
          <div key={route.pathname} className="animate-view-enter">
            <Suspense fallback={<RouteFallback />}>
              {/* 1. Title Details Screen */}
              {route.page === 'details' && (
                <TitleDetailsView
                  mediaType={route.params.mediaType || 'movie'}
                  mediaId={route.params.id || ''}
                  initialSeason={route.params.season}
                  trackingMap={trackingMap}
                  lists={lists}
                  onTrackingUpdated={handleTrackingUpdated}
                  onListsUpdated={() => api.getLists().then(setLists)}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2. Stremio Discover Workspace & Curated Hubs */}
              {route.page === 'discover' && (
                <DiscoverView
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2a. Country-Separated Asian Hub */}
              {route.page === 'asian-hub' && (
                <AsianHubView
                  initialCountry={route.params.subHubId}
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2a2. Curated Hubs Directory (/hubs, /lists, /collections) */}
              {route.page === 'hubs' && (
                <ListsView
                  lists={lists}
                  allMediaMap={allMediaMap}
                  trackingMap={trackingMap}
                  onCreateList={handleCreateList}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2a3. Individual Curated Hub (/hub/:hubId, /anime, /genres, /moods, /themes, etc.) */}
              {route.page === 'curated-hub' && (
                <CuratedHubView
                  hubId={route.params.hubId || 'anime'}
                  subHubId={route.params.subHubId}
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2bb. For You Recommendations Workspace */}
              {route.page === 'recommendations' && (
                <RecommendationsView
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2b. Catalogs Directory (Landscape Rows) */}
              {route.page === 'xperience-catalogs' && (
                <XperienceCatalogsView
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                  initialGroup={route.params.catalogGroup}
                  initialCatalogId={route.params.catalogId}
                  initialCatalogType={route.params.catalogType}
                />
              )}

              {/* 2b2. Xperience 19 Root Groups & 355 Folders Hierarchy */}
              {(route.page === 'groups' ||
                route.page === 'group' ||
                route.page === 'folder' ||
                route.page === 'genres') && (
                <XperienceGroupsView
                  initialGroupId={
                    route.page === 'genres'
                      ? 'genres'
                      : route.params.groupId || route.params.catalogGroup
                  }
                  initialFolderId={route.params.folderId}
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                  onShowToast={showToast}
                />
              )}

              {/* 2c. My List / Watchlist */}
              {route.page === 'watchlist' && (
                <WatchlistView
                  watchlistItems={watchlistItems}
                  libraryItems={libraryItems}
                  trackingMap={trackingMap}
                  profileId={currentProfile.id}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onSetStatus={handleSetTrackingStatus}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2c1. Episode Calendar & Airing Schedule */}
              {route.page === 'schedule' && (
                <ScheduleView
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2c2. Continue Watching & Catch Up Hub */}
              {route.page === 'continue-watching' && (
                <ContinueWatchingView
                  items={continueWatchingItems}
                  initialTab={route.pathname.includes('catch') || route.query.tab === 'catchup' ? 'catchup' : 'all'}
                  onResume={cw => {
                    if (cw.mediaType === 'movie') {
                      navigate(`/sources/movie/${encodeURIComponent(cw.mediaId)}`);
                      return;
                    }
                    const useNext = Boolean(
                      cw.nextEpisode && ((cw.progressPercent || 0) >= 90 || (cw.isCatchUp && (cw.progressPercent || 0) > 0))
                    );
                    const season = useNext ? cw.nextEpisode!.seasonNumber : cw.currentSeason || 1;
                    const episode = useNext ? cw.nextEpisode!.episodeNumber : cw.currentEpisode || 1;
                    navigate(`/sources/tv/${encodeURIComponent(cw.mediaId)}/${season}/${episode}`);
                  }}
                  onSelectTitle={(id, type) => navigate(`/details/${type}/${encodeURIComponent(id)}`)}
                  onAdvanceEpisode={async (cw, mode = 'episode') => {
                    try {
                      const useNext = Boolean(cw.nextEpisode && (cw.progressPercent || 0) >= 90);
                      const targetSeason = useNext ? cw.nextEpisode!.seasonNumber : cw.currentSeason || 1;
                      const targetEpisode = useNext ? cw.nextEpisode!.episodeNumber : cw.currentEpisode || 1;
                      const res = await api.advanceContinueWatchingEpisode({
                        mediaId: cw.mediaId,
                        season: targetSeason,
                        episode: targetEpisode,
                        mode,
                        title: cw.title,
                        posterUrl: cw.posterUrl,
                        backdropUrl: cw.backdropUrl
                      });
                      if (Array.isArray(res?.continueWatching)) {
                        setContinueWatchingItems(res.continueWatching);
                      }
                      if (res?.caughtUp) {
                        showToast(`All caught up on "${cw.title}"`);
                      } else if (res?.nextEpisode) {
                        showToast(`Up next: S${res.nextEpisode.seasonNumber} E${res.nextEpisode.episodeNumber}`);
                      }
                      refreshCoreData();
                    } catch {
                      showToast('Failed to update episode progress');
                    }
                  }}
                  onQuickFinish={async mediaId => {
                    const cw = continueWatchingItems.find(i => i.mediaId === mediaId);
                    try {
                      if (cw) {
                        await api.saveTracking({
                          mediaId: cw.mediaId,
                          mediaType: cw.mediaType === 'movie' ? 'movie' : 'tv',
                          title: cw.title,
                          posterUrl: cw.posterUrl || '',
                          backdropUrl: cw.backdropUrl || '',
                          status: 'watched'
                        });
                      }
                      const res = await api.removeFromContinueWatching(mediaId);
                      if (Array.isArray(res?.continueWatching)) {
                        setContinueWatchingItems(res.continueWatching);
                      } else {
                        setContinueWatchingItems(prev => prev.filter(i => i.mediaId !== mediaId));
                      }
                      showToast(cw ? `Marked "${cw.title}" as watched` : 'Marked as watched');
                      refreshCoreData();
                    } catch {
                      showToast('Failed to mark as watched');
                    }
                  }}
                  onRemove={async mediaId => {
                    try {
                      const res = await api.removeFromContinueWatching(mediaId);
                      if (Array.isArray(res?.continueWatching)) {
                        setContinueWatchingItems(res.continueWatching);
                      } else {
                        setContinueWatchingItems(prev => prev.filter(i => i.mediaId !== mediaId));
                      }
                      showToast('Removed from Continue Watching');
                    } catch {
                      showToast('Failed to remove item');
                    }
                  }}
                  onRefresh={async () => {
                    const items = await api.getContinueWatching().catch(() => []);
                    if (Array.isArray(items)) setContinueWatchingItems(items);
                  }}
                />
              )}

              {/* 2d. Watch History */}
              {route.page === 'history' && (
                <WatchHistoryView
                  history={watchHistory}
                  onSelectMediaById={(id, type) => navigate(`/details/${type}/${encodeURIComponent(id)}`)}
                  onDeleteEntry={handleDeleteHistoryEntry}
                  onLogManualWatch={handleLogManualWatch}
                />
              )}

              {/* 2e. Full Search */}
              {route.page === 'search' && (
                <SearchView
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 2f. 3D Random Poster Deck */}
              {route.page === 'roulette' && (
                <DeckView />
              )}

              {/* 3. Full Catalog See All View */}
              {route.page === 'see-all' && (
                <SeeAllView
                  scope={route.params.seeAllScope}
                  rowId={route.params.seeAllRowId}
                  brandId={route.params.brandId}
                  categoryId={route.params.categoryId}
                  trackingMap={trackingMap}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {route.page === 'announcements' && (
                <AnnouncementsView />
              )}

              {/* 6. Nuvio Connections, Account Sync & Data Backup */}
              {route.page === 'connections' && (
                <ConnectionsView
                  nuvioStatus={nuvioStatus}
                  onRefreshNuvioStatus={() => refreshNuvioStatus(true)}
                  onSyncNuvio={handleSyncNuvio}
                  isSyncing={isSyncingNuvio}
                />
              )}

              {/* 7. Addons & Stream Sources */}
              {route.page === 'addons' && (
                <AddonsView
                  onShowToast={showToast}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onOpenNuvio={handleOpenNuvio}
                  trackingMap={trackingMap}
                />
              )}

              {/* 7.5 Source Selection Screen */}
              {route.page === 'sources' && (
                <SourceSelectionView
                  mediaType={route.params.mediaType || 'movie'}
                  mediaId={route.params.id || ''}
                  seasonNumber={route.params.season}
                  episodeNumber={route.params.episode}
                  onOpenNuvio={handleOpenNuvio}
                />
              )}

              {/* 8. Settings & Diagnostics */}
              {route.page === 'settings' && (
                <SettingsView
                  currentProfile={currentProfile}
                  trackingCount={trackingList.length}
                  historyCount={historyCount}
                  listsCount={lists.length}
                  onRefreshData={refreshCoreData}
                  onLockApp={handleLockApp}
                  onOpenProfileManager={() => setIsProfileModalOpen(true)}
                  onShowToast={showToast}
                />
              )}

              {/* 9. Home Launchpad (Landscape Rows + Single Unified Event Hub) */}
              {route.page === 'home' && (
                <HomeView
                  currentProfileName={currentProfile.name}
                  trendingSpotlight={trendingSpotlight}
                  nuvioStatus={nuvioStatus}
                  isSyncingNuvio={isSyncingNuvio}
                  onSyncNuvio={handleSyncNuvio}
                  onOpenNuvio={handleOpenNuvio}
                  onSelectMedia={handleSelectMedia}
                  onQuickAction={handleQuickAction}
                  onShowToast={showToast}
                  trackingMap={trackingMap}
                  trackingList={trackingList}
                  watchHistory={watchHistory}
                  focusEventId={route.query.eventId}
                  focusEventHub={route.query.focusEventHub === '1' || window.location.hash === '#home-event-hub'}
                />
              )}
            </Suspense>
          </div>
        </main>
      </div>

      {/* Global Nuvio Companion Handoff Modal */}
      {nuvioModalMedia && (
        <Suspense fallback={null}>
          <NuvioCompanionModal
            isOpen={Boolean(nuvioModalMedia)}
            onClose={() => setNuvioModalMedia(null)}
            media={nuvioModalMedia}
            initialAction={nuvioModalMedia.action}
            isWatching={activeNuvioTracking?.status === 'watching'}
            isWatched={activeNuvioTracking?.status === 'watched'}
            onMarkWatching={async () => {
              if (!nuvioModalMedia?.tmdbId) return;
              const prefix =
                nuvioModalMedia.mediaType === 'tv' || nuvioModalMedia.mediaType === 'episode'
                  ? 'tv'
                  : 'movie';
              try {
                const res = await api.saveTracking({
                  mediaId: `tmdb-${prefix}-${nuvioModalMedia.tmdbId}`,
                  mediaType: prefix,
                  title: nuvioModalMedia.title,
                  posterUrl: nuvioModalMedia.posterUrl || '',
                  backdropUrl: nuvioModalMedia.backdropUrl || '',
                  year: nuvioModalMedia.year,
                  status: 'watching'
                });
                if (res?.tracking) handleTrackingUpdated(res.tracking);
                showToast(`Marked "${nuvioModalMedia.title}" as watching`);
              } catch {
                showToast('Failed to update watching status');
              }
            }}
            onMarkWatched={async () => {
              if (!nuvioModalMedia?.tmdbId) return;
              const prefix =
                nuvioModalMedia.mediaType === 'tv' || nuvioModalMedia.mediaType === 'episode'
                  ? 'tv'
                  : 'movie';
              try {
                const res = await api.saveTracking({
                  mediaId: `tmdb-${prefix}-${nuvioModalMedia.tmdbId}`,
                  mediaType: prefix,
                  title: nuvioModalMedia.title,
                  posterUrl: nuvioModalMedia.posterUrl || '',
                  backdropUrl: nuvioModalMedia.backdropUrl || '',
                  year: nuvioModalMedia.year,
                  status: 'watched'
                });
                if (res?.tracking) handleTrackingUpdated(res.tracking);
                showToast(`Marked "${nuvioModalMedia.title}" as watched`);
              } catch {
                showToast('Failed to update watched status');
              }
            }}
          />
        </Suspense>
      )}

      {/* Command Search Modal (Cmd+K) */}
      {isCommandSearchOpen && (
        <Suspense fallback={null}>
          <CommandSearchModal
            isOpen={isCommandSearchOpen}
            onClose={() => setIsCommandSearchOpen(false)}
            onSelectMedia={handleSelectMedia}
            onOpenFullSearch={q => navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search')}
          />
        </Suspense>
      )}

      {/* Nuvio Profile Switcher & PIN Lock Manager */}
      <ProfileSelectorModal
        profiles={profiles}
        currentProfile={currentProfile}
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        onSelectProfile={handleSwitchProfile}
        onCreateProfile={handleCreateProfile}
        onUpdateProfile={handleUpdateProfile}
      />
    </div>
  );
}

export default function App() {
  return (
    <RouterProvider>
      <PineappleApp />
    </RouterProvider>
  );
}
