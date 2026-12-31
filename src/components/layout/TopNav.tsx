import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  Search,
  ChevronLeft,
  RefreshCw,
  Trash2,
  Network,
  SlidersHorizontal,
  Settings,
  Bookmark,
  History,
  ChevronDown,
  Check,
  Puzzle,
  Eye,
  EyeOff,
  Lock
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

  return (
    <header
      className={`sticky top-0 z-40 pt-safe min-h-14 sm:min-h-16 transition-all duration-300 flex items-center justify-between gap-4 sm:gap-8 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] lg:pl-[max(1.5rem,env(safe-area-inset-left))] lg:pr-[max(1.5rem,env(safe-area-inset-right))] ${
        isScrolled ? 'nuvio-top-bar-scrolled' : 'nuvio-top-bar'
      }`}
    >
      {/* Zone 1: Menu Trigger + Optional Back + Clean Wordmark */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 hover:text-white transition-colors cursor-pointer"
          aria-label="Open navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>

        {showBackButton && onGoBack && (
          <button
            type="button"
            onClick={onGoBack}
            className="flex items-center gap-1 min-h-[38px] px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.08] text-xs font-medium text-white transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center cursor-pointer group text-left whitespace-nowrap shrink-0 min-h-[40px]"
          title="Go to Home"
        >
          <span
            className={`${
              showBackButton ? 'hidden sm:inline' : 'inline'
            } text-base sm:text-lg font-bold tracking-tight font-display text-white group-hover:text-sky-200 transition-colors whitespace-nowrap shrink-0`}
          >
            Pineapple+
          </span>
        </button>
      </div>

      {/* Zone 2: Nuvio 5-Link Primary Desktop Navigation */}
      <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-6 xl:gap-7 min-w-0">
        {([
          { view: 'home' as NavView, label: 'Home' },
          { view: 'discover' as NavView, label: 'Discover' },
          { view: 'watchlist' as NavView, label: 'Library' },
          { view: 'schedule' as NavView, label: 'Calendar' },
          { view: 'addons' as NavView, label: 'Addons' }
        ]).map(link => {
          const isActive = currentView === link.view;
          return (
            <button
              key={link.view}
              type="button"
              onClick={() => onNavigate(link.view)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive ? 'text-white font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>{link.label}</span>
              {isActive && (
                <span className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-white" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Quick Search + Profile Menu */}
      <div className="flex items-center gap-2 shrink-0">
        {onOpenCommandSearch && (
          <button
            type="button"
            onClick={onOpenCommandSearch}
            className="flex items-center gap-2 min-h-[40px] px-3 sm:px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-xs font-medium text-zinc-200 hover:text-white transition-all cursor-pointer whitespace-nowrap shrink-0"
            title="Search titles (⌘K)"
            aria-label="Search titles"
          >
            <Search className="w-4 h-4 text-zinc-200 shrink-0" />
            <span className="hidden sm:inline">Search</span>
          </button>
        )}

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
