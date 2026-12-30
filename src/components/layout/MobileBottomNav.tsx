import React from 'react';
import { Home, Compass, Search, Bookmark, Flame } from 'lucide-react';
import { NavView } from './Sidebar.js';

interface MobileBottomNavProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ currentView, onNavigate }) => {
  const items: Array<{ view: NavView; label: string; icon: React.FC<{ className?: string }> }> = [
    { view: 'home', label: 'Home', icon: Home },
    { view: 'discover', label: 'Discover', icon: Compass },
    { view: 'announcements', label: 'News', icon: Flame },
    { view: 'watchlist', label: 'List', icon: Bookmark },
    { view: 'search', label: 'Search', icon: Search }
  ];

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-[#0a0c10]/95 backdrop-blur-2xl border-t border-white/[0.12] py-1.5 pl-[max(0.375rem,env(safe-area-inset-left))] pr-[max(0.375rem,env(safe-area-inset-right))] flex items-center justify-around shadow-[0_-10px_30px_rgba(0,0,0,0.85)] pb-safe"
    >
      {items.map(item => {
        const Icon = item.icon;
        const isActive = currentView === item.view;
        return (
          <button
            key={item.view}
            type="button"
            onClick={() => onNavigate(item.view)}
            className={`min-h-[44px] min-w-[52px] flex flex-col items-center justify-center gap-0.5 py-1 px-2.5 rounded-xl transition-all duration-200 cursor-pointer ${
              isActive
                ? 'text-white bg-white/[0.10] font-bold'
                : 'text-zinc-400 hover:text-white font-medium'
            }`}
          >
            <Icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-zinc-400'}`} />
            <span className="text-[10px] tracking-tight whitespace-nowrap">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
