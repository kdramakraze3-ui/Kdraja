import React from 'react';
import { Home, Compass, Calendar, Bookmark, Search } from 'lucide-react';
import { NavView } from './Sidebar.js';

interface MobileBottomNavProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ currentView, onNavigate }) => {
  const items: Array<{ view: NavView; label: string; icon: React.FC<{ className?: string }> }> = [
    { view: 'home', label: 'Home', icon: Home },
    { view: 'discover', label: 'Discover', icon: Compass },
    { view: 'schedule', label: 'Calendar', icon: Calendar },
    { view: 'watchlist', label: 'Library', icon: Bookmark },
    { view: 'search', label: 'Search', icon: Search }
  ];

  return (
    <div
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden pointer-events-none flex justify-center px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
    >
      <nav
        aria-label="Mobile Bottom Navigation"
        className="pointer-events-auto nuvio-floating-dock rounded-full px-1.5 py-1.5 flex items-center gap-0.5 w-full max-w-[420px] justify-between"
      >
        {items.map(item => {
          const Icon = item.icon;
          const isActive = currentView === item.view;
          return (
            <button
              key={item.view}
              type="button"
              onClick={() => onNavigate(item.view)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-2 rounded-full transition-all duration-200 cursor-pointer ${
                isActive
                  ? 'bg-white text-zinc-950 font-semibold shadow-[0_6px_18px_-6px_rgba(255,255,255,0.45)]'
                  : 'text-zinc-400 hover:text-white font-medium hover:bg-white/[0.06]'
              }`}
            >
              <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-zinc-950 stroke-[2.25]' : 'text-zinc-400'}`} />
              <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
