import React, { useState, useRef, useEffect } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Play,
  Clock,
  XCircle,
  ChevronDown,
  Sparkles,
  Loader2,
  PauseCircle
} from 'lucide-react';
import { NormalizedMediaStub, WatchStatus, TrackingRecord } from '../../types/index.js';
import { api } from '../../services/api.js';

export interface TrackButtonProps {
  media: NormalizedMediaStub;
  currentStatus?: WatchStatus;
  variant?: 'hero' | 'modal' | 'card' | 'compact' | 'topbar';
  onStatusChange?: (newStatus: WatchStatus, media: NormalizedMediaStub, tracking?: TrackingRecord) => void;
  className?: string;
  showDropdownArrow?: boolean;
}

const STATUS_CONFIG: Record<
  WatchStatus,
  {
    label: string;
    shortLabel: string;
    description: string;
    colorClasses: {
      active: string;
      badge: string;
      border: string;
      text: string;
    };
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  untracked: {
    label: 'Track',
    shortLabel: 'Track',
    description: 'Not tracked yet',
    colorClasses: {
      active: 'bg-white/10 text-white hover:bg-white/20 border-white/20',
      badge: 'bg-zinc-800 text-zinc-300',
      border: 'border-white/10',
      text: 'text-zinc-300'
    },
    icon: Bookmark
  },
  watching: {
    label: 'Watching',
    shortLabel: 'Watching',
    description: 'Currently watching',
    colorClasses: {
      active: 'bg-amber-400 text-black hover:bg-amber-300 border-amber-400 shadow-amber-950/40 shadow-lg',
      badge: 'bg-amber-950/80 text-amber-400 border border-amber-500/30',
      border: 'border-amber-400',
      text: 'text-amber-400'
    },
    icon: Play
  },
  plan_to_watch: {
    label: 'Plan to Watch',
    shortLabel: 'Plan',
    description: 'Saved for later in watchlist',
    colorClasses: {
      active: 'bg-blue-500 text-white hover:bg-blue-400 border-blue-400 shadow-blue-950/40 shadow-lg',
      badge: 'bg-blue-950/80 text-blue-300 border border-blue-500/30',
      border: 'border-blue-400',
      text: 'text-blue-300'
    },
    icon: Clock
  },
  watched: {
    label: 'Watched',
    shortLabel: 'Watched',
    description: 'Finished / Completed',
    colorClasses: {
      active: 'bg-emerald-500 text-black hover:bg-emerald-400 border-emerald-400 shadow-emerald-950/40 shadow-lg',
      badge: 'bg-emerald-950/80 text-emerald-400 border border-emerald-500/30',
      border: 'border-emerald-400',
      text: 'text-emerald-400'
    },
    icon: Check
  },
  on_hold: {
    label: 'On Hold',
    shortLabel: 'On Hold',
    description: 'Paused for now',
    colorClasses: {
      active: 'bg-purple-500/20 text-purple-200 hover:bg-purple-500/30 border-purple-400/40',
      badge: 'bg-purple-950/80 text-purple-300 border border-purple-500/30',
      border: 'border-purple-400',
      text: 'text-purple-300'
    },
    icon: PauseCircle
  },
  dropped: {
    label: 'Dropped',
    shortLabel: 'Dropped',
    description: 'Stopped watching',
    colorClasses: {
      active: 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border-rose-400/40',
      badge: 'bg-rose-950/80 text-rose-300 border border-rose-400/30',
      border: 'border-rose-400',
      text: 'text-rose-400'
    },
    icon: XCircle
  }
};

export const TrackButton: React.FC<TrackButtonProps> = ({
  media,
  currentStatus = 'untracked',
  variant = 'compact',
  onStatusChange,
  className = '',
  showDropdownArrow = true
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [activeStatus, setActiveStatus] = useState<WatchStatus>(currentStatus);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveStatus(currentStatus);
  }, [currentStatus]);

  // Click outside listener
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectStatus = async (status: WatchStatus, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setIsOpen(false);

    if (status === activeStatus) {
      return;
    }

    setIsUpdating(true);
    setActiveStatus(status);

    try {
      if (status === 'untracked') {
        await api.deleteTracking(media.id);
        if (onStatusChange) {
          onStatusChange('untracked', media);
        }
      } else {
        const record = await api.saveTracking({
          mediaId: media.id,
          mediaType: media.mediaType,
          title: media.title,
          posterUrl: media.posterUrl,
          backdropUrl: media.backdropUrl,
          year: media.year,
          status
        });
        if (onStatusChange) {
          onStatusChange(status, media, record?.tracking);
        }
      }
    } catch (err) {
      console.error('[TrackButton] Error updating tracking status:', err);
      // Revert on failure
      setActiveStatus(currentStatus);
    } finally {
      setIsUpdating(false);
    }
  };

  const isTracked = activeStatus !== 'untracked';
  const CurrentIcon = isUpdating ? Loader2 : isTracked ? BookmarkCheck : Bookmark;
  const config = STATUS_CONFIG[activeStatus] || STATUS_CONFIG.untracked;

  // Variant-specific trigger button styles
  let triggerClasses = '';
  let labelText = '';

  switch (variant) {
    case 'hero':
      labelText = isTracked ? `Tracked: ${config.label}` : 'Track Title';
      triggerClasses = `flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-xs sm:text-sm transition-all backdrop-blur-xl active:scale-95 cursor-pointer border ${
        isTracked
          ? 'bg-amber-400 text-zinc-950 font-bold border-amber-400 hover:bg-amber-300 shadow-lg shadow-amber-950/50'
          : 'bg-white/12 text-white hover:bg-white/20 border-white/20'
      }`;
      break;

    case 'modal':
      labelText = isTracked ? `Tracked: ${config.label}` : 'Track Title';
      triggerClasses = `flex items-center gap-2 px-4 py-2.5 rounded-full font-semibold text-xs transition-all active:scale-95 cursor-pointer border backdrop-blur-xl ${
        isTracked
          ? 'bg-amber-400/20 text-amber-200 border-amber-400/45 hover:bg-amber-400/35'
          : 'bg-white/[0.08] text-zinc-200 hover:text-white hover:bg-white/[0.14] border-white/[0.14]'
      }`;
      break;

    case 'topbar':
      labelText = isTracked ? config.label : 'Track';
      triggerClasses = `px-3.5 py-1.5 rounded-full flex items-center gap-1.5 text-xs font-semibold transition-all shadow-xl backdrop-blur-xl cursor-pointer border ${
        isTracked
          ? 'bg-amber-400 text-zinc-950 font-bold border-amber-400 hover:bg-amber-300'
          : 'bg-black/75 hover:bg-black text-zinc-200 hover:text-white border-white/15'
      }`;
      break;

    case 'card':
      labelText = isTracked ? config.shortLabel : 'Track';
      triggerClasses = `flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all active:scale-95 cursor-pointer border backdrop-blur-md ${
        isTracked
          ? 'bg-amber-400 text-zinc-950 font-bold border-amber-400 hover:bg-amber-300 shadow-sm'
          : 'bg-black/75 text-zinc-200 hover:text-white hover:bg-black border-white/20'
      }`;
      break;

    case 'compact':
    default:
      labelText = isTracked ? config.label : 'Track';
      triggerClasses = `flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 cursor-pointer border ${
        isTracked
          ? 'bg-amber-400 text-zinc-950 font-bold border-amber-400 hover:bg-amber-300 shadow-sm'
          : 'bg-white/10 text-white hover:bg-white/20 border-white/12'
      }`;
      break;
  }

  return (
    <div
      ref={containerRef}
      className={`relative inline-block text-left ${className}`}
      onClick={e => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        disabled={isUpdating}
        className={`${triggerClasses} ${isUpdating ? 'opacity-70 cursor-wait' : ''}`}
        title={`Track "${media.title}" (Current: ${config.label})`}
        aria-expanded={isOpen}
      >
        <CurrentIcon className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''} stroke-[2.2]`} />
        <span>{labelText}</span>
        {showDropdownArrow && (
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        )}
      </button>

      {/* Floating Status Dropdown Menu */}
      {isOpen && (
        <div
          className="absolute z-50 mt-1.5 w-60 rounded-2xl bg-[#181b14] border border-white/15 shadow-2xl p-1.5 backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150 right-0 sm:right-auto sm:left-0"
          style={{ minWidth: '220px' }}
        >
          <div className="px-3 py-1.5 border-b border-white/10 mb-1 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" />
              Tracking Status
            </span>
            {isTracked && (
              <span className="text-[10px] text-zinc-400 font-mono">
                {config.label}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-0.5">
            {/* 1. Watching */}
            <button
              type="button"
              onClick={e => handleSelectStatus('watching', e)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                activeStatus === 'watching'
                  ? 'bg-amber-400/15 text-amber-200 border border-amber-400/40'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <Play className="w-3.5 h-3.5 text-amber-400 fill-current" />
                <div className="flex flex-col text-left">
                  <span>Currently Watching</span>
                  <span className="text-[10px] text-zinc-400 font-normal">Active in progress</span>
                </div>
              </div>
              {activeStatus === 'watching' && <Check className="w-3.5 h-3.5 text-amber-400" />}
            </button>

            {/* 2. Plan to Watch */}
            <button
              type="button"
              onClick={e => handleSelectStatus('plan_to_watch', e)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeStatus === 'plan_to_watch'
                  ? 'bg-blue-500/20 text-blue-300 border border-blue-400/40'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-blue-400" />
                <div className="flex flex-col text-left">
                  <span>Plan to Watch</span>
                  <span className="text-[10px] text-zinc-400 font-normal">Add to Watchlist queue</span>
                </div>
              </div>
              {activeStatus === 'plan_to_watch' && <Check className="w-3.5 h-3.5 text-blue-400" />}
            </button>

            {/* 3. Watched */}
            <button
              type="button"
              onClick={e => handleSelectStatus('watched', e)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeStatus === 'watched'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
                <div className="flex flex-col text-left">
                  <span>Completed / Watched</span>
                  <span className="text-[10px] text-zinc-400 font-normal">Finished all seasons/film</span>
                </div>
              </div>
              {activeStatus === 'watched' && <Check className="w-3.5 h-3.5 text-emerald-400" />}
            </button>

            {/* 4. On Hold */}
            <button
              type="button"
              onClick={e => handleSelectStatus('on_hold', e)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeStatus === 'on_hold'
                  ? 'bg-purple-500/20 text-purple-200 border border-purple-400/40'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <PauseCircle className="w-3.5 h-3.5 text-purple-300" />
                <div className="flex flex-col text-left">
                  <span>On Hold</span>
                  <span className="text-[10px] text-zinc-400 font-normal">Paused for later</span>
                </div>
              </div>
              {activeStatus === 'on_hold' && <Check className="w-3.5 h-3.5 text-purple-300" />}
            </button>

            {/* 5. Dropped */}
            <button
              type="button"
              onClick={e => handleSelectStatus('dropped', e)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeStatus === 'dropped'
                  ? 'bg-rose-500/15 text-rose-300 border border-rose-400/40'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <XCircle className="w-3.5 h-3.5 text-rose-400" />
                <div className="flex flex-col text-left">
                  <span>Dropped</span>
                  <span className="text-[10px] text-zinc-400 font-normal">Stopped watching</span>
                </div>
              </div>
              {activeStatus === 'dropped' && <Check className="w-3.5 h-3.5 text-rose-400" />}
            </button>

            {/* 5. Untracked (Remove) */}
            {isTracked && (
              <div className="pt-1 mt-1 border-t border-white/10">
                <button
                  type="button"
                  onClick={e => handleSelectStatus('untracked', e)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-amber-300 hover:bg-amber-300/10 transition-colors cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5 text-zinc-500 hover:text-amber-400" />
                  <span>Remove Tracking</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
