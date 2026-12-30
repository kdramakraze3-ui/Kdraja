import React, { useRef } from 'react';
import {
  Flame,
  Star,
  Calendar,
  Film,
  Tv,
  ChevronLeft,
  ChevronRight,
  Compass,
  Sparkles
} from 'lucide-react';
import { NavView } from './Sidebar.js';

interface CategoryNavRowProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
}

interface NavLinkItem {
  id: NavView;
  originalName: string;
  categoryTag: 'Anime Series' | 'Anime Movies' | 'K-Drama Series' | 'K-Drama Movies' | 'Movies' | 'TV Shows' | 'Schedules' | 'General';
  icon?: React.ComponentType<{ className?: string }>;
}

export const CategoryNavRow: React.FC<CategoryNavRowProps> = ({
  currentView,
  onNavigate
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Dedicated straight row of all links with their full, unabbreviated original names
  // Anime and K-Drama are split into separate series and movie links
  const links: NavLinkItem[] = [
    // Anime Series
    { id: 'anime-series-popular', originalName: 'Popular Anime Series', categoryTag: 'Anime Series', icon: Flame },
    { id: 'anime-series-recent', originalName: 'Recent Anime Series', categoryTag: 'Anime Series', icon: Calendar },
    { id: 'anime-series-top', originalName: 'Top Rated Anime Series', categoryTag: 'Anime Series', icon: Star },
    { id: 'anime-calendar', originalName: 'Anime Air Schedule', categoryTag: 'Anime Series', icon: Calendar },

    // Anime Movies
    { id: 'anime-movies-popular', originalName: 'Popular Anime Movies', categoryTag: 'Anime Movies', icon: Flame },
    { id: 'anime-movies-recent', originalName: 'Recent Anime Movies', categoryTag: 'Anime Movies', icon: Calendar },
    { id: 'anime-movies-top', originalName: 'Top Rated Anime Movies', categoryTag: 'Anime Movies', icon: Star },

    // K-Drama Series
    { id: 'kdrama-series-popular', originalName: 'Popular K-Drama Series', categoryTag: 'K-Drama Series', icon: Flame },
    { id: 'kdrama-series-recent', originalName: 'Recent K-Drama Series', categoryTag: 'K-Drama Series', icon: Calendar },
    { id: 'kdrama-series-top', originalName: 'Top Rated K-Drama Series', categoryTag: 'K-Drama Series', icon: Star },

    // K-Drama Movies
    { id: 'kdrama-movies-popular', originalName: 'Popular K-Drama Movies', categoryTag: 'K-Drama Movies', icon: Flame },
    { id: 'kdrama-movies-recent', originalName: 'Recent K-Drama Movies', categoryTag: 'K-Drama Movies', icon: Calendar },
    { id: 'kdrama-movies-top', originalName: 'Top Rated K-Drama Movies', categoryTag: 'K-Drama Movies', icon: Star },

    // Feature Films
    { id: 'movies-popular', originalName: 'Popular Feature Movies', categoryTag: 'Movies', icon: Flame },
    { id: 'movies-recent', originalName: 'Recent / In Theaters', categoryTag: 'Movies', icon: Calendar },
    { id: 'movies-top', originalName: 'Top Rated Movies', categoryTag: 'Movies', icon: Star },

    // TV Series
    { id: 'series-popular', originalName: 'Popular TV Series', categoryTag: 'TV Shows', icon: Flame },
    { id: 'series-recent', originalName: 'Recent TV Series', categoryTag: 'TV Shows', icon: Calendar },
    { id: 'series-top', originalName: 'Top Rated TV Series', categoryTag: 'TV Shows', icon: Star },
    { id: 'schedule', originalName: 'TV Air Schedule', categoryTag: 'TV Shows', icon: Calendar }
  ];

  const handleScroll = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollAmount = direction === 'left' ? -350 : 350;
      scrollContainerRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  const getBadgeStyle = (categoryTag: string) => {
    switch (categoryTag) {
      case 'Anime Series':
        return 'bg-pink-500/10 text-pink-400 border-pink-500/30';
      case 'Anime Movies':
        return 'bg-amber-400/10 text-amber-300 border-amber-400/30';
      case 'K-Drama Series':
        return 'bg-purple-500/10 text-purple-300 border-purple-500/30';
      case 'K-Drama Movies':
        return 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30';
      case 'Movies':
        return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
      case 'TV Shows':
        return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30';
      default:
        return 'bg-zinc-800 text-zinc-300 border-zinc-700';
    }
  };

  return (
    <div className="relative z-20 w-full bg-[var(--bg-canvas)]/95 border-b border-white/5 py-2 px-3 sm:px-6 transition-colors duration-500">
      <div className="flex items-center gap-2">
        {/* Left Scroll Button */}
        <button
          onClick={() => handleScroll('left')}
          className="hidden sm:flex shrink-0 w-7 h-7 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white items-center justify-center border border-white/10 transition-colors"
          aria-label="Scroll links left"
          title="Scroll Left"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Straight Horizontal Row of Links with Original Full Names */}
        <div
          ref={scrollContainerRef}
          className="flex items-center gap-2 overflow-x-auto whitespace-nowrap scroll-smooth py-1 scrollbar-none"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {links.map(link => {
            const Icon = link.icon;
            // Check active state including backwards compatibility aliases
            const isActive =
              currentView === link.id ||
              (link.id === 'anime-series-popular' && currentView === 'anime-popular') ||
              (link.id === 'anime-series-recent' && currentView === 'anime-recent') ||
              (link.id === 'anime-series-top' && currentView === 'anime-top') ||
              (link.id === 'kdrama-series-popular' && currentView === 'kdrama-popular') ||
              (link.id === 'kdrama-series-recent' && currentView === 'kdrama-recent') ||
              (link.id === 'kdrama-series-top' && currentView === 'kdrama-top');

            return (
              <button
                key={link.id}
                onClick={() => onNavigate(link.id)}
                className={`group flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-all cursor-pointer border ${
                  isActive
                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/50 shadow-sm shadow-amber-500/10 font-bold'
                    : 'bg-white/[0.03] text-zinc-300 border-white/10 hover:bg-white/[0.08] hover:text-white hover:border-white/20'
                }`}
                title={link.originalName}
              >
                {Icon && (
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-amber-400' : 'text-zinc-400 group-hover:text-zinc-200'
                    }`}
                  />
                )}
                {/* Full original name displayed without abbreviation */}
                <span className="whitespace-nowrap tracking-tight">{link.originalName}</span>
                <span
                  className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-mono border ${getBadgeStyle(
                    link.categoryTag
                  )}`}
                >
                  {link.categoryTag}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right Scroll Button */}
        <button
          onClick={() => handleScroll('right')}
          className="hidden sm:flex shrink-0 w-7 h-7 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white items-center justify-center border border-white/10 transition-colors"
          aria-label="Scroll links right"
          title="Scroll Right"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
