import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  Search,
  ChevronLeft,
  RefreshCw,
  Trash2,
  Layers,
  Network,
  Compass,
  SlidersHorizontal,
  Settings,
  Bookmark,
  History,
  ChevronDown,
  Check,
  Puzzle,
  Flame,
  Eye,
  EyeOff,
  Lock,
  Globe
} from 'lucide-react';
import { NavView } from './Sidebar.js';
import { Profile } from '../../types/index.js';
import { ProfileAvatar } from '../common/ProfileAvatar.js';
import { refreshStagnantPosters, triggerManualPosterRefresh } from '../../hooks/usePosterRefreshToken.js';
import { api } from '../../services/api.js';
import { clearClientDynamicCoverCache } from '../../hooks/useDynamicCover.js';
import { useSecondaryHeroVisibility } from '../../hooks/useSecondaryHeroVisibility.js';
import { registerAndroidBackHandler } from '../../services/androidNative.js';

interface TopNavProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  onToggleSidebar: () => void;
  currentProfile?: Profile;
  profiles?: Profile[];
  onSwitchProfile?: (profileId: string) => void;
  onOpenCommandSearch?: () => void;
  onCustomizeHome?: () => void;
  showBackButton?: boolean;
  onGoBack?: () => void;
  nuvioConnected?: boolean;
  onLockApp?: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  currentView,
  onNavigate,
  onToggleSidebar,
  currentProfile = {
    id: 'main',
    name: 'Pineapple',
    avatar: 'pineapple',
    isKids: false,
    createdAt: '',
    lastActive: ''
  },
  profiles = [],
  onSwitchProfile,
  onOpenCommandSearch,
  onCustomizeHome,
  showBackButton = false,
  onGoBack,
  nuvioConnected = false,
  onLockApp
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isRefreshingPosters, setIsRefreshingPosters] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isSecondaryHeroVisible, , toggleSecondaryHeroVisible] = useSecondaryHeroVisibility();
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled((window.scrollY || 0) > 10);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!isProfileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    const unregisterBack = registerAndroidBackHandler(() => {
      setIsProfileMenuOpen(false);
      return true;
    });
    return () => {
      unregisterBack();
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isProfileMenuOpen]);

  const handleRefreshPosters = () => {
    refreshStagnantPosters();
    setIsRefreshingPosters(true);
    setTimeout(() => {
      setIsRefreshingPosters(false);
    }, 750);
  };

  const handleClearCache = async () => {
    setIsClearingCache(true);
    try {
      await api.clearXperienceCoverCache();
      clearClientDynamicCoverCache();
      triggerManualPosterRefresh();
    } catch {}
    setTimeout(() => {
      setIsClearingCache(false);
      window.location.reload();
    }, 350);
  };

  const isGroupsActive =
    currentView === 'groups' || currentView === 'genres' || currentView.startsWith('group:');

  return (
    <header
      className={`sticky top-0 z-40 pt-safe min-h-14 sm:min-h-16 transition-all duration-300 flex items-center justify-between gap-2 sm:gap-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] lg:pl-[max(1.5rem,env(safe-area-inset-left))] lg:pr-[max(1.5rem,env(safe-area-inset-right))] backdrop-blur-xl ${
        isScrolled
          ? 'bg-[#050507]/92 border-b border-white/[0.08] shadow-lg'
          : 'bg-gradient-to-b from-[#050507]/90 via-[#050507]/55 to-transparent border-b border-transparent'
      }`}
    >
      {/* Left Zone: Sidebar Hamburger + Optional Back Button + Brand Logo */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-stone-200 hover:text-white transition-colors cursor-pointer"
          aria-label="Open navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>

        {showBackButton && onGoBack && (
          <button
            type="button"
            onClick={onGoBack}
            className="flex items-center gap-1 min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-semibold text-white transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2 cursor-pointer group text-left whitespace-nowrap shrink-0 min-h-[40px]"
          title="Go to Home"
        >
          <div className="w-8 h-8 rounded-xl bg-white/[0.08] border border-white/25 flex items-center justify-center shadow-sm group-hover:border-white/55 transition-colors">
            <span className="text-white text-sm font-black">P+</span>
          </div>
          <span
            className={`${
              showBackButton ? 'hidden sm:inline' : 'inline'
            } text-sm sm:text-lg font-black tracking-tight font-display text-white`}
          >
            PINEAPPLE<span className="text-zinc-300">+</span>
          </span>
        </button>
      </div>

      {/* Center Zone: Desktop Primary Navigation */}
      <nav aria-label="Main navigation" className="hidden xl:flex items-center gap-3 2xl:gap-5 min-w-0">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'home' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <span>Home</span>
          {currentView === 'home' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('discover')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'discover' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <Compass className="w-3.5 h-3.5 text-zinc-300" />
          <span>Discover</span>
          {currentView === 'discover' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('asian-hub')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'asian-hub' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <Globe className="w-3.5 h-3.5 text-zinc-300" />
          <span>Asian Hub</span>
          {currentView === 'asian-hub' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('groups')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isGroupsActive ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <span>All 19 Groups</span>
          {isGroupsActive && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('xperience-catalogs')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'xperience-catalogs' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <span>Catalogs</span>
          {currentView === 'xperience-catalogs' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('xperience-collection')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'xperience-collection' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-sky-400" />
          <span>Collections</span>
          {currentView === 'xperience-collection' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('announcements')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'announcements' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-zinc-300" />
          <span>News Hub</span>
          {currentView === 'announcements' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('watchlist')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'watchlist' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <span>My List</span>
          {currentView === 'watchlist' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('connections')}
          className={`relative py-2 text-xs 2xl:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            currentView === 'connections' ? 'text-white' : 'text-stone-400 hover:text-white'
          }`}
        >
          <Network className={`w-3.5 h-3.5 ${nuvioConnected ? 'text-emerald-400' : 'text-stone-400'}`} />
          <span>Connections</span>
          {currentView === 'connections' && (
            <span className="absolute left-0 right-0 bottom-0 h-0.5 rounded-full bg-white" />
          )}
        </button>
      </nav>

      {/* Right Zone: Search + Profile Menu */}
      <div className="flex items-center gap-2 shrink-0">
        {onOpenCommandSearch && (
          <button
            type="button"
            onClick={onOpenCommandSearch}
            className="flex items-center gap-1.5 sm:gap-2 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs text-stone-300 hover:text-white transition-all cursor-pointer whitespace-nowrap shrink-0"
            title="Search titles & details (⌘K)"
          >
            <Search className="w-4 h-4 text-zinc-200" />
            <span className="hidden sm:inline">Search...</span>
            <kbd className="hidden 2xl:inline-flex px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-stone-400">
              ⌘K
            </kbd>
          </button>
        )}

        {/* Global Hero View toggle button (available on all pages except Home) */}
        {currentView !== 'home' && (
          <button
            type="button"
            onClick={toggleSecondaryHeroVisible}
            className={`hidden sm:flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isSecondaryHeroVisible
                ? 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] hover:border-white/30 text-stone-200 hover:text-white'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-400'
            }`}
            title={isSecondaryHeroVisible ? 'Hide Hero View on secondary pages' : 'Enable Hero View on secondary pages'}
            aria-label={isSecondaryHeroVisible ? 'Hide Hero View' : 'Enable Hero View'}
          >
            {isSecondaryHeroVisible ? (
              <EyeOff className="w-4 h-4 text-zinc-200 shrink-0" />
            ) : (
              <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {isSecondaryHeroVisible ? 'Hide Hero' : 'Show Hero'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={handleRefreshPosters}
          disabled={isRefreshingPosters}
          title="Refresh stagnant or cached posters"
          aria-label="Refresh stagnant posters"
          className="hidden md:flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] hover:border-white/30 text-xs font-semibold text-stone-200 hover:text-white transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 text-zinc-200 shrink-0 ${isRefreshingPosters ? 'animate-spin' : ''}`} />
          <span className="hidden md:inline 2xl:hidden">Refresh</span>
          <span className="hidden 2xl:inline">Refresh Posters</span>
        </button>

        <div className="relative" ref={profileMenuRef}>
          <button
            type="button"
            onClick={() => setIsProfileMenuOpen(prev => !prev)}
            aria-haspopup="menu"
            aria-expanded={isProfileMenuOpen}
            aria-label="Profile & Quick Menu"
            className="flex items-center gap-1.5 min-h-[40px] sm:min-h-[44px] px-1 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <ProfileAvatar avatar={currentProfile.avatar} name={currentProfile.name} size="sm" />
            <ChevronDown className="w-3.5 h-3.5 text-stone-400 hidden sm:block" />
          </button>

          {isProfileMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-64 rounded-2xl bg-[#0c0d13] border border-white/[0.14] shadow-2xl p-1.5 z-50 animate-fade-in"
            >
              <div className="px-3 py-2 border-b border-white/[0.08] mb-1">
                <div className="text-xs font-bold text-white truncate">{currentProfile.name}</div>
                <div className="text-[11px] font-mono text-stone-400">
                  {nuvioConnected ? 'Nuvio Linked' : 'Standalone Mode'}
                </div>
              </div>

              {profiles.length > 1 && onSwitchProfile && (
                <div className="px-1 py-1 border-b border-white/[0.08] mb-1 space-y-0.5">
                  <div className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-stone-500">
                    Switch Profile
                  </div>
                  {profiles.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        if (p.id !== currentProfile.id) onSwitchProfile(p.id);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-stone-200 hover:bg-white/[0.08] cursor-pointer"
                    >
                      <span className="truncate">{p.name}</span>
                      {p.id === currentProfile.id && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  if (onCustomizeHome) onCustomizeHome();
                  else onNavigate('home');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-white hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-200 shrink-0" />
                <span>Customize Home</span>
              </button>

              {currentView !== 'home' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    toggleSecondaryHeroVisible();
                  }}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {isSecondaryHeroVisible ? (
                      <EyeOff className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span>Hero View</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                      isSecondaryHeroVisible
                        ? 'bg-white/15 text-zinc-200'
                        : 'bg-emerald-400/20 text-emerald-300'
                    }`}
                  >
                    {isSecondaryHeroVisible ? 'Enabled' : 'Hidden'}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  onNavigate('watchlist');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Bookmark className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span>My List</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  onNavigate('history');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
              >
                <History className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span>Watch History</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  onNavigate('addons');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Puzzle className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                <span>Addons</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  onNavigate('connections');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Network className={`w-3.5 h-3.5 shrink-0 ${nuvioConnected ? 'text-emerald-400' : 'text-stone-400'}`} />
                <span>Connections</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  onNavigate('settings');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Settings className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span>Settings</span>
              </button>

              {onLockApp && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    onLockApp();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left"
                >
                  <Lock className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                  <span>Lock App Vault</span>
                </button>
              )}

              <div className="border-t border-white/[0.08] mt-1 pt-1 space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  disabled={isRefreshingPosters}
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    handleRefreshPosters();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-zinc-300 shrink-0 ${isRefreshingPosters ? 'animate-spin' : ''}`} />
                  <span>Refresh Stagnant Posters</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={isClearingCache}
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    handleClearCache();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-stone-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer text-left disabled:opacity-50"
                >
                  <Trash2 className={`w-3.5 h-3.5 text-zinc-300 shrink-0 ${isClearingCache ? 'animate-pulse' : ''}`} />
                  <span>Clear Artwork Cache</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
