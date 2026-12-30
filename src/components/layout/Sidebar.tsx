import React, { useState, useEffect, useRef } from 'react';
import {
  Home,
  Search,
  X,
  Layers,
  Compass,
  Network,
  Settings,
  Bookmark,
  LayoutGrid,
  History,
  ChevronRight,
  Users,
  Check,
  FolderOpen,
  Megaphone,
  Puzzle,
  Flame,
  Sparkles,
  Film,
  Dices,
  PlayCircle,
  Globe
} from 'lucide-react';
import { useRouter } from '../../router/index.js';
import { Profile, TraktStatusResponse, SimklStatusResponse } from '../../types/index.js';
import { ProfileAvatar } from '../common/ProfileAvatar.js';
import { api } from '../../services/api.js';
import {
  getRecentDestinations,
  RecentDestination,
  RECENT_DESTINATIONS_EVENT
} from '../../utils/recentDestinations.js';
import { registerAndroidBackHandler } from '../../services/androidNative.js';

export type NavView =
  | 'home'
  | 'discover'
  | 'asian-hub'
  | 'groups'
  | 'genres'
  | 'event-hub'
  | 'announcements'
  | 'xperience-catalogs'
  | 'xperience-collection'
  | 'watchlist'
  | 'continue-watching'
  | 'history'
  | 'search'
  | 'recommendations'
  | 'connections'
  | 'addons'
  | 'settings'
  | 'details'
  | 'player'
  | string;

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  onOpenCommandSearch?: () => void;
  nuvioConnected?: boolean;
  currentProfile?: Profile;
  profiles?: Profile[];
  onSwitchProfile?: (profileId: string) => void;
  continueWatchingCount?: number;
  watchlistCount?: number;
  historyCount?: number;
  groupsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onToggle,
  currentView,
  onNavigate,
  onOpenCommandSearch,
  nuvioConnected = false,
  currentProfile = {
    id: 'profile-pineapple',
    name: 'Pineapple (Main)',
    avatar: 'pineapple',
    isKids: false,
    createdAt: '',
    lastActive: ''
  },
  profiles = [],
  onSwitchProfile,
  continueWatchingCount = 0,
  watchlistCount = 0,
  historyCount = 0,
  groupsCount = 19
}) => {
  const { navigate } = useRouter();
  const [recentDestinations, setRecentDestinations] = useState<RecentDestination[]>(getRecentDestinations);
  const [showProfileSwitcher, setShowProfileSwitcher] = useState(false);
  const [traktStatus, setTraktStatus] = useState<TraktStatusResponse | null>(null);
  const [simklStatus, setSimklStatus] = useState<SimklStatusResponse | null>(null);
  const [liveGroupsCount, setLiveGroupsCount] = useState<number>(groupsCount);
  const [sidebarGroups, setSidebarGroups] = useState<any[]>([]);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const pushedHistorySentinelRef = useRef(false);

  // Sync recent destinations when localStorage changes
  useEffect(() => {
    const syncRecent = () => setRecentDestinations(getRecentDestinations());
    syncRecent();
    window.addEventListener(RECENT_DESTINATIONS_EVENT, syncRecent);
    window.addEventListener('storage', syncRecent);
    return () => {
      window.removeEventListener(RECENT_DESTINATIONS_EVENT, syncRecent);
      window.removeEventListener('storage', syncRecent);
    };
  }, [isOpen]);

  // Fetch genuine service connection statuses & group count on mount & when drawer opens
  useEffect(() => {
    let active = true;
    api.getXperienceGroups(false).then(res => {
      if (active && Array.isArray(res?.groups) && res.groups.length > 0) {
        setLiveGroupsCount(res.groups.length);
        setSidebarGroups(res.groups.slice(0, 6));
      }
    }).catch(() => {});

    if (!isOpen) {
      setShowProfileSwitcher(false);
      setSwipeOffsetX(0);
      return;
    }

    api.getTraktStatus().then(res => { if (active) setTraktStatus(res || null); }).catch(() => {});
    api.getSimklStatus().then(res => { if (active) setSimklStatus(res || null); }).catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen]);

  // Body scroll lock + Escape key + System/Browser back dismissal
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onToggle();
      }
    };

    // Push a lightweight drawer history state so Android/browser back closes drawer cleanly
    try {
      if (!window.history.state?.pineappleDrawer) {
        window.history.pushState({ ...window.history.state, pineappleDrawer: true }, '');
        pushedHistorySentinelRef.current = true;
      }
    } catch {}

    const onPopState = () => {
      if (pushedHistorySentinelRef.current) {
        pushedHistorySentinelRef.current = false;
        onToggle();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('popstate', onPopState);
    const unregisterBack = registerAndroidBackHandler(() => {
      pushedHistorySentinelRef.current = false;
      onToggle();
      return true;
    });

    return () => {
      unregisterBack();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onPopState);
      if (pushedHistorySentinelRef.current) {
        pushedHistorySentinelRef.current = false;
        try {
          if (window.history.state?.pineappleDrawer) {
            window.history.back();
          }
        } catch {}
      }
    };
  }, [isOpen, onToggle]);

  if (!isOpen) return null;

  const isGroupsActive =
    currentView === 'groups' ||
    currentView === 'genres' ||
    currentView.startsWith('group:');

  const closeAndNavigateTo = (path: string) => {
    pushedHistorySentinelRef.current = false;
    onToggle();
    navigate(path);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    if (!touchStartRef.current) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = Math.abs(t.clientY - touchStartRef.current.y);
    if (dx < 0 && Math.abs(dx) > dy) {
      setSwipeOffsetX(Math.max(-220, dx));
    }
  };

  const handleTouchEnd = () => {
    if (swipeOffsetX <= -64) {
      setSwipeOffsetX(0);
      touchStartRef.current = null;
      onToggle();
    } else {
      setSwipeOffsetX(0);
      touchStartRef.current = null;
    }
  };

  const navItemClass = (active: boolean) =>
    `w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer text-left ${
      active
        ? 'bg-[#f5b800] text-zinc-950 font-bold shadow-[0_6px_18px_-6px_rgba(245,184,0,0.45)]'
        : 'text-stone-300 hover:text-white hover:bg-white/[0.06] active:bg-white/[0.09]'
    }`;

  return (
    <>
      {/* Backdrop Scrim */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-black/78 backdrop-blur-sm z-50 animate-fade-in"
        onClick={onToggle}
      />

      {/* Side Navigation Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Navigation Drawer"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={
          swipeOffsetX < 0
            ? { transform: `translate3d(${swipeOffsetX}px, 0, 0)`, transition: 'none' }
            : undefined
        }
        className="fixed inset-y-0 left-0 w-[min(86vw,340px)] bg-[#0c0d13] border-r border-white/[0.1] z-50 flex flex-col shadow-[16px_0_48px_rgba(0,0,0,0.85)] animate-drawer-in nav-drawer-safe"
      >
        {/* Drawer Header: Brand + Close + Compact Profile Row */}
        <div className="px-4 pt-2 pb-3.5 border-b border-white/[0.08] shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-2 min-h-[44px]">
            <button
              type="button"
              onClick={() => closeAndNavigateTo('/')}
              className="flex items-center gap-2.5 cursor-pointer text-left group min-h-[44px]"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shadow-sm">
                <span className="text-[#f5b800] text-sm font-black">P+</span>
              </div>
              <span className="text-base font-extrabold tracking-tight font-display text-white">
                PINEAPPLE<span className="text-[#f5b800]">+</span>
              </span>
            </button>

            <button
              type="button"
              onClick={onToggle}
              aria-label="Close navigation drawer"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-stone-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Compact Profile Row */}
          <div className="rounded-xl bg-[#11131a] border border-white/[0.08] p-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <ProfileAvatar avatar={currentProfile.avatar} name={currentProfile.name} size="sm" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{currentProfile.name}</div>
                  <div className="text-[11px] font-mono text-stone-400 truncate">
                    {currentProfile.isKids ? 'Kids Profile' : 'Active Profile'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (profiles.length > 1) {
                    setShowProfileSwitcher(prev => !prev);
                  } else {
                    closeAndNavigateTo('/settings');
                  }
                }}
                className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-semibold text-stone-200 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-[#f5b800]" />
                <span>Switch</span>
              </button>
            </div>

            {showProfileSwitcher && profiles.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-white/[0.08] space-y-1">
                {profiles.map(p => {
                  const isCurrent = p.id === currentProfile.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (!isCurrent && onSwitchProfile) {
                          onSwitchProfile(p.id);
                        }
                        setShowProfileSwitcher(false);
                      }}
                      className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-amber-400/15 text-amber-200 font-semibold'
                          : 'text-stone-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ProfileAvatar avatar={p.avatar} name={p.name} size="sm" />
                        <span className="truncate">{p.name}</span>
                      </span>
                      {isCurrent && <Check className="w-3.5 h-3.5 text-[#f5b800] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Search Trigger */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                pushedHistorySentinelRef.current = false;
                onToggle();
                if (onOpenCommandSearch) {
                  onOpenCommandSearch();
                } else {
                  navigate('/search');
                }
              }}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-xs font-medium text-stone-300 flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Search className="w-4 h-4 text-[#f5b800] shrink-0" />
                <span>Quick search...</span>
              </span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-mono text-stone-400">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/search')}
              aria-label="Open full search page"
              title="Full Search Page"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-stone-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Navigation Sections */}
        <nav aria-label="Primary drawer navigation" className="flex-1 overflow-y-auto px-3 py-3.5 space-y-5">
          {/* BROWSE */}
          <section aria-labelledby="drawer-browse-label" className="space-y-1">
            <h2
              id="drawer-browse-label"
              className="px-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-500"
            >
              Browse
            </h2>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/')}
              className={navItemClass(currentView === 'home')}
            >
              <span className="flex items-center gap-3">
                <Home className="w-4 h-4 shrink-0" />
                <span>Home</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/discover')}
              className={navItemClass(currentView === 'discover')}
            >
              <span className="flex items-center gap-3">
                <Compass className={`w-4 h-4 shrink-0 ${currentView === 'discover' ? 'text-zinc-950' : 'text-[#f5b800]'}`} />
                <span>Discover</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/asian-hub')}
              className={navItemClass(currentView === 'asian-hub')}
            >
              <span className="flex items-center gap-3">
                <Globe className={`w-4 h-4 shrink-0 ${currentView === 'asian-hub' ? 'text-zinc-950' : 'text-amber-400'}`} />
                <span>Asian Hub</span>
              </span>
              <span className={`text-[11px] font-mono tabular-nums ${currentView === 'asian-hub' ? 'text-zinc-900' : 'text-stone-400'}`}>
                7
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/recommendations')}
              className={navItemClass(currentView === 'recommendations')}
            >
              <span className="flex items-center gap-3">
                <Sparkles className={`w-4 h-4 shrink-0 ${currentView === 'recommendations' ? 'text-zinc-950' : 'text-amber-400'}`} />
                <span>For You</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/groups')}
              className={navItemClass(isGroupsActive)}
            >
              <span className="flex items-center gap-3">
                <LayoutGrid className={`w-4 h-4 shrink-0 ${isGroupsActive ? 'text-zinc-950' : 'text-[#f5b800]'}`} />
                <span>All Groups</span>
              </span>
              <span className={`text-[11px] font-mono tabular-nums ${isGroupsActive ? 'text-zinc-900' : 'text-stone-400'}`}>
                {liveGroupsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/catalogs')}
              className={navItemClass(currentView === 'xperience-catalogs')}
            >
              <span className="flex items-center gap-3">
                <Film className={`w-4 h-4 shrink-0 ${currentView === 'xperience-catalogs' ? 'text-zinc-950' : 'text-[#f5b800]'}`} />
                <span>Xperience Catalogs</span>
              </span>
            </button>

            {sidebarGroups.length > 0 && (
              <div className="pl-4 pr-1 py-1 space-y-0.5 border-l border-white/[0.08] ml-3.5 my-1">
                {sidebarGroups.map(g => {
                  const isActive = currentView === `group:${g.slug}` || window.location.pathname.includes(`/group/${encodeURIComponent(g.slug)}`);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => closeAndNavigateTo(`/group/${encodeURIComponent(g.slug)}`)}
                      className={`w-full min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer text-left ${
                        isActive
                          ? 'bg-amber-400/20 text-amber-300 font-semibold'
                          : 'text-stone-400 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="truncate">{g.title}</span>
                      <span className="text-[10px] font-mono tabular-nums text-stone-500">
                        {g.folderCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/collections')}
              className={navItemClass(currentView === 'xperience-collection')}
            >
              <span className="flex items-center gap-3">
                <Layers className={`w-4 h-4 shrink-0 ${currentView === 'xperience-collection' ? 'text-zinc-950' : 'text-sky-400'}`} />
                <span>Collections</span>
              </span>
            </button>
          </section>

          {/* LIBRARY */}
          <section aria-labelledby="drawer-library-label" className="space-y-1">
            <h2
              id="drawer-library-label"
              className="px-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-500"
            >
              Library
            </h2>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/continue-watching')}
              className={navItemClass(currentView === 'continue-watching')}
            >
              <span className="flex items-center gap-3">
                <PlayCircle className={`w-4 h-4 shrink-0 ${currentView === 'continue-watching' ? 'text-zinc-950' : 'text-[#f5b800]'}`} />
                <span>Catch Up</span>
              </span>
              {continueWatchingCount > 0 && (
                <span className={`text-[11px] font-mono tabular-nums ${currentView === 'continue-watching' ? 'text-zinc-900' : 'text-stone-400'}`}>
                  {continueWatchingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/watchlist')}
              className={navItemClass(currentView === 'watchlist')}
            >
              <span className="flex items-center gap-3">
                <Bookmark className={`w-4 h-4 shrink-0 ${currentView === 'watchlist' ? 'text-zinc-950' : 'text-[#f5b800]'}`} />
                <span>My List</span>
              </span>
              {watchlistCount > 0 && (
                <span className={`text-[11px] font-mono tabular-nums ${currentView === 'watchlist' ? 'text-zinc-900' : 'text-stone-400'}`}>
                  {watchlistCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/history')}
              className={navItemClass(currentView === 'history')}
            >
              <span className="flex items-center gap-3">
                <History className={`w-4 h-4 shrink-0 ${currentView === 'history' ? 'text-zinc-950' : 'text-stone-300'}`} />
                <span>History</span>
              </span>
              {historyCount > 0 && (
                <span className={`text-[11px] font-mono tabular-nums ${currentView === 'history' ? 'text-zinc-900' : 'text-stone-400'}`}>
                  {historyCount}
                </span>
              )}
            </button>
          </section>

          {/* RECENT (hidden when empty) */}
          {recentDestinations.length > 0 && (
            <section aria-labelledby="drawer-recent-label" className="space-y-1">
              <h2
                id="drawer-recent-label"
                className="px-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-500"
              >
                Recent
              </h2>

              {recentDestinations.slice(0, 4).map(dest => (
                <button
                  key={`${dest.type}-${dest.id}`}
                  type="button"
                  onClick={() => closeAndNavigateTo(dest.path)}
                  className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-stone-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  {dest.thumbnailUrl ? (
                    <img
                      src={dest.thumbnailUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-8 h-6 rounded-md object-cover bg-zinc-900 border border-white/10 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-6 rounded-md bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0">
                      <FolderOpen className="w-3.5 h-3.5 text-[#f5b800]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-stone-200 truncate">{dest.title}</div>
                    {dest.subtitle && (
                      <div className="text-[10px] font-mono text-stone-500 truncate">{dest.subtitle}</div>
                    )}
                  </div>
                </button>
              ))}
            </section>
          )}

          {/* LIVE */}
          <section aria-labelledby="drawer-live-label" className="space-y-1">
            <h2
              id="drawer-live-label"
              className="px-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-500"
            >
              Live
            </h2>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/buzz')}
              className={navItemClass(currentView === 'announcements')}
            >
              <span className="flex items-center gap-3">
                <Flame className={`w-4 h-4 shrink-0 ${currentView === 'announcements' ? 'text-zinc-950' : 'text-amber-400'}`} />
                <span className="font-bold tracking-tight">News Hub</span>
              </span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${currentView === 'announcements' ? 'bg-zinc-950 text-amber-300 font-bold' : 'bg-amber-400/15 text-amber-300 font-bold'}`}>
                BUZZ
              </span>
            </button>
          </section>

          {/* ROULETTE */}
          <section aria-labelledby="drawer-roulette-label" className="space-y-1">
            <h2
              id="drawer-roulette-label"
              className="px-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-500"
            >
              Surprise Me
            </h2>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/roulette')}
              className={navItemClass(currentView === 'roulette')}
            >
              <span className="flex items-center gap-3">
                <Dices className={`w-4 h-4 shrink-0 ${currentView === 'roulette' ? 'text-zinc-950' : 'text-amber-400'}`} />
                <span>Roulette Wheel</span>
              </span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${currentView === 'roulette' ? 'bg-zinc-950 text-amber-300 font-bold' : 'bg-amber-400/15 text-amber-300 font-bold'}`}>
                SPIN
              </span>
            </button>
          </section>

          {/* CONNECTIONS & ADDONS */}
          <section aria-labelledby="drawer-connections-label" className="space-y-1">
            <h2
              id="drawer-connections-label"
              className="px-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-stone-500"
            >
              Connections &amp; Addons
            </h2>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/addons')}
              className={navItemClass(currentView === 'addons')}
            >
              <span className="flex items-center gap-3">
                <Puzzle className={`w-4 h-4 shrink-0 ${currentView === 'addons' ? 'text-zinc-950' : 'text-[#f5b800]'}`} />
                <span>Addons</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/connections')}
              className={navItemClass(currentView === 'connections')}
            >
              <span className="flex items-center gap-3">
                <Network className={`w-4 h-4 shrink-0 ${currentView === 'connections' ? 'text-zinc-950' : nuvioConnected ? 'text-emerald-400' : 'text-stone-400'}`} />
                <span>Nuvio</span>
              </span>
              <span
                className={`text-[11px] font-mono ${
                  currentView === 'connections'
                    ? 'text-zinc-900'
                    : nuvioConnected
                    ? 'text-emerald-400'
                    : 'text-stone-500'
                }`}
              >
                {nuvioConnected ? 'Linked' : 'Setup'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/connections')}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-stone-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer text-left"
            >
              <span className="pl-7">Trakt</span>
              <span className={`text-[11px] font-mono ${traktStatus?.connected ? 'text-emerald-400' : 'text-stone-500'}`}>
                {traktStatus === null ? '—' : traktStatus.connected ? 'Linked' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => closeAndNavigateTo('/connections')}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-stone-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer text-left"
            >
              <span className="pl-7">Simkl</span>
              <span className={`text-[11px] font-mono ${simklStatus?.connected ? 'text-emerald-400' : 'text-stone-500'}`}>
                {simklStatus === null ? '—' : simklStatus.connected ? 'Linked' : 'Off'}
              </span>
            </button>
          </section>
        </nav>

        {/* Pinned Bottom Settings & Version Footer */}
        <div className="px-3 pt-2.5 pb-3 border-t border-white/[0.08] bg-[#0a0b10] shrink-0 space-y-2">
          <button
            type="button"
            onClick={() => closeAndNavigateTo('/settings')}
            className={navItemClass(currentView === 'settings')}
          >
            <span className="flex items-center gap-3">
              <Settings className={`w-4 h-4 shrink-0 ${currentView === 'settings' ? 'text-zinc-950' : 'text-stone-400'}`} />
              <span>Settings</span>
            </span>
          </button>

          <div className="px-3 flex items-center justify-between text-[10px] font-mono text-stone-500">
            <span>Pineapple+</span>
            <span>Collections Edition</span>
          </div>
        </div>
      </aside>
    </>
  );
};
