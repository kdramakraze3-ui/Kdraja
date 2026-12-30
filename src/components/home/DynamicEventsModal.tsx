import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { DynamicEventSummary } from '../../types/index.js';
import { api, withPosterRefreshParam } from '../../services/api.js';
import { EventCountdown } from './EventCountdown.js';
import { CustomEventPoster } from './CustomEventPoster.js';
import { refreshStagnantPosters, usePosterRefreshToken } from '../../hooks/usePosterRefreshToken.js';
import { ArrowRight, X, RefreshCw, Flame } from 'lucide-react';

interface DynamicEventsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeEventId: string;
  spotlightMode?: 'live' | 'after-doomsday';
  onSelectEvent: (eventId: string, mode?: 'live' | 'after-doomsday') => void;
}

type HubTab = 'upcoming' | 'released';

export const DynamicEventsModal: React.FC<DynamicEventsModalProps> = ({
  isOpen,
  onClose,
  activeEventId,
  spotlightMode = 'live',
  onSelectEvent
}) => {
  const [events, setEvents] = useState<DynamicEventSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<HubTab>('upcoming');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [previewEventId, setPreviewEventId] = useState<string | null>(null);
  const [stageLogoFailed, setStageLogoFailed] = useState(false);
  const posterRefreshToken = usePosterRefreshToken();

  const loadEvents = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      const res = await api.getDynamicEvents({ refresh: forceRefresh });
      setEvents(res || []);
    } catch (err) {
      console.error('Failed loading dynamic events:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setPreviewEventId(null);
    loadEvents(false);
  }, [isOpen, loadEvents]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const upcomingEvents = useMemo(
    () => events.filter(e => e.status === 'upcoming'),
    [events]
  );

  const releasedEvents = useMemo(
    () => events.filter(e => e.status === 'released'),
    [events]
  );

  const liveTrendingEvent = useMemo(
    () => events.find(e => e.status === 'live' || e.id === 'live-trending'),
    [events]
  );

  const categories = useMemo(() => {
    const base = activeTab === 'upcoming' ? upcomingEvents : releasedEvents;
    const set = new Set(base.map(e => e.category));
    return ['all', ...Array.from(set)];
  }, [activeTab, upcomingEvents, releasedEvents]);

  const displayedEvents = useMemo(() => {
    const list = activeTab === 'upcoming' ? upcomingEvents : releasedEvents;
    if (selectedCategory === 'all') return list;
    return list.filter(e => e.category === selectedCategory);
  }, [activeTab, upcomingEvents, releasedEvents, selectedCategory]);

  const featuredStageEvent = useMemo(() => {
    if (previewEventId) {
      const found = events.find(e => e.id === previewEventId);
      if (found) return found;
    }
    const activeMatch = events.find(e => e.id === activeEventId);
    if (activeMatch) return activeMatch;
    return displayedEvents[0] || upcomingEvents[0] || events[0] || null;
  }, [previewEventId, events, activeEventId, displayedEvents, upcomingEvents]);

  useEffect(() => {
    setStageLogoFailed(false);
  }, [featuredStageEvent?.id, featuredStageEvent?.logoUrl]);

  if (!isOpen || typeof document === 'undefined') return null;

  const stageAccent = featuredStageEvent?.accentColor || '#10b981';
  const stageBackdrop =
    featuredStageEvent?.backdropUrl ||
    featuredStageEvent?.officialPosterUrl ||
    featuredStageEvent?.posterUrl ||
    '';
  const isStageAlreadyActive = featuredStageEvent ? activeEventId === featuredStageEvent.id : false;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-5 bg-black/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Pop-Culture Event Hub"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-6xl max-h-[94vh] overflow-y-auto rounded-2xl bg-[var(--bg-canvas)] border border-white/12 shadow-2xl transition-colors duration-500">
        {/* Solid Compact Sticky Control Bar */}
        <div className="sticky top-0 z-30 bg-[var(--bg-surface)] border-b border-white/10 px-5 sm:px-8 py-4 flex flex-col gap-3.5 transition-colors duration-500">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.16em] text-amber-400">
                <span>Pop-Culture Event Hub</span>
                <span className="text-stone-600" aria-hidden="true">·</span>
                <span className="text-stone-400 tabular-nums">
                  {upcomingEvents.length} Upcoming
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold font-display text-white tracking-tight truncate">
                Premiere &amp; Release Timeline
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  refreshStagnantPosters();
                  loadEvents(true);
                }}
                disabled={isRefreshing}
                className="px-3 sm:px-3.5 py-2 rounded-xl bg-[var(--bg-card)] hover:bg-white/10 text-stone-200 border border-white/12 text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-pineapple)] ${isRefreshing ? 'animate-spin' : ''}`} />
                <span className="sm:hidden">Refresh</span>
                <span className="hidden sm:inline">Refresh Posters</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Event Hub"
                className="p-2 rounded-xl bg-[var(--bg-card)] hover:bg-white/10 text-stone-300 hover:text-white border border-white/12 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Navigation Controls: Upcoming vs Released + Category Filter + Live #1 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('upcoming');
                  setSelectedCategory('all');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'upcoming'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-[var(--bg-card)] text-stone-300 hover:text-white border border-white/10'
                }`}
              >
                Upcoming ({upcomingEvents.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('released');
                  setSelectedCategory('all');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'released'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-[var(--bg-card)] text-stone-300 hover:text-white border border-white/10'
                }`}
              >
                Released ({releasedEvents.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {categories.length > 2 && (
                <div className="flex items-center gap-1 bg-[var(--bg-card)] p-1 rounded-lg border border-white/10 overflow-x-auto no-scrollbar">
                  {categories.map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedCategory === cat
                          ? 'bg-white/15 text-white'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {liveTrendingEvent && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectEvent(liveTrendingEvent.id, 'after-doomsday');
                    onClose();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    spotlightMode === 'after-doomsday' || activeEventId === liveTrendingEvent.id
                      ? 'bg-amber-400 text-zinc-950 border-amber-400'
                      : 'bg-[var(--bg-card)] hover:bg-white/10 text-stone-200 border-white/15'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>{liveTrendingEvent.title}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Illuminated Featured Event Preview Stage */}
        {!isLoading && featuredStageEvent && (
          <div className="relative w-full overflow-hidden border-b border-white/10 bg-[var(--bg-canvas)]">
            {stageBackdrop && (
              <img
                src={withPosterRefreshParam(stageBackdrop, posterRefreshToken)}
                alt={featuredStageEvent.title}
                data-poster-managed="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-[72%_25%] brightness-[1.08] contrast-[1.04] saturate-[1.14]"
              />
            )}

            {/* Event-Specific Luminous Glow */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none mix-blend-screen opacity-75"
              style={{
                background: `radial-gradient(ellipse 60% 90% at 76% 48%, ${stageAccent}52 0%, ${stageAccent}24 42%, transparent 74%)`
              }}
            />

            {/* Directional Left + Bottom Contrast Scrims (Artwork Remains Bright & Clear) */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none hero-vignette-left"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none hero-vignette-bottom"
            />

            <div className="relative z-10 px-6 sm:px-8 py-8 sm:py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
              <div className="space-y-4 max-w-xl min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] font-semibold">
                  <span style={{ color: stageAccent }}>{featuredStageEvent.tag}</span>
                  <span className="text-stone-500" aria-hidden="true">·</span>
                  <span className="text-stone-200 font-sans normal-case tracking-normal">
                    {featuredStageEvent.paletteName}
                  </span>
                  {featuredStageEvent.region && featuredStageEvent.region !== 'GLOBAL' && (
                    <>
                      <span className="text-stone-500" aria-hidden="true">·</span>
                      <span className="text-stone-300">{featuredStageEvent.region}</span>
                    </>
                  )}
                </div>

                {featuredStageEvent.logoUrl && !stageLogoFailed ? (
                  <img
                    src={withPosterRefreshParam(featuredStageEvent.logoUrl, posterRefreshToken)}
                    alt={featuredStageEvent.title}
                    data-poster-managed="true"
                    referrerPolicy="no-referrer"
                    onError={() => setStageLogoFailed(true)}
                    className="max-h-14 sm:max-h-16 w-auto object-contain drop-shadow-[0_4px_16px_rgba(0,0,0,0.92)]"
                  />
                ) : (
                  <h3 className="text-3xl sm:text-4xl font-extrabold font-display text-white tracking-tight leading-[1.06] text-balance drop-shadow-[0_4px_16px_rgba(0,0,0,0.92)]">
                    {featuredStageEvent.title}
                  </h3>
                )}

                <p className="text-sm text-stone-200 leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  {featuredStageEvent.subtitle}
                </p>

                <EventCountdown
                  releaseDate={featuredStageEvent.releaseDate}
                  status={featuredStageEvent.status}
                  accentColor={stageAccent}
                  region={featuredStageEvent.region}
                />

                <div className="pt-1 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectEvent(
                        featuredStageEvent.id,
                        featuredStageEvent.status === 'live' ? 'after-doomsday' : 'live'
                      );
                      onClose();
                    }}
                    className="px-5 py-2.5 rounded-xl font-extrabold text-xs tracking-wide transition-transform hover:scale-[1.02] cursor-pointer whitespace-nowrap shadow-xl flex items-center gap-2"
                    style={{
                      backgroundColor: stageAccent,
                      color: 'var(--bg-canvas)'
                    }}
                  >
                    <span>
                      {isStageAlreadyActive ? 'Active on Homepage' : 'Activate Event & Theme'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="relative shrink-0 hidden sm:block">
                <div
                  aria-hidden="true"
                  className="absolute -inset-5 rounded-full blur-2xl pointer-events-none opacity-75"
                  style={{
                    background: `radial-gradient(circle, ${stageAccent}55 0%, transparent 72%)`
                  }}
                />
                <CustomEventPoster
                  title={featuredStageEvent.title}
                  mediaId={featuredStageEvent.tmdbId && featuredStageEvent.mediaType ? `tmdb-${featuredStageEvent.mediaType}-${featuredStageEvent.tmdbId}` : featuredStageEvent.id}
                  tmdbId={featuredStageEvent.tmdbId}
                  mediaType={featuredStageEvent.mediaType}
                  posterUrl={featuredStageEvent.posterUrl}
                  officialPosterUrl={featuredStageEvent.officialPosterUrl}
                  backdropUrl={featuredStageEvent.backdropUrl}
                  logoUrl={featuredStageEvent.logoUrl}
                  accentColor={stageAccent}
                  tag={featuredStageEvent.tag}
                  releaseDate={featuredStageEvent.releaseDate}
                  category={featuredStageEvent.category}
                  daysUntil={featuredStageEvent.daysUntil}
                  status={featuredStageEvent.status}
                  quote={featuredStageEvent.quote}
                  isActive
                  size="md"
                  onClick={() => {
                    onSelectEvent(
                      featuredStageEvent.id,
                      featuredStageEvent.status === 'live' ? 'after-doomsday' : 'live'
                    );
                    onClose();
                  }}
                  className="relative w-44 md:w-48"
                />
              </div>
            </div>
          </div>
        )}

        {/* Main 2:3 Custom Poster Gallery (Pure Posters, Zero Nested Card Clutter) */}
        <div className="p-6 sm:p-8">
          {isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6 sm:gap-7">
              {[0, 1, 2, 3, 4, 5, 6, 7].map(idx => (
                <div key={idx} className="space-y-3">
                  <div className="aspect-[2/3] w-full rounded-2xl bg-zinc-900 animate-pulse" />
                  <div className="h-3.5 w-3/4 bg-zinc-800 rounded animate-pulse" />
                  <div className="h-3 w-1/2 bg-zinc-900 rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : displayedEvents.length === 0 ? (
            <div className="py-20 text-center space-y-2">
              <p className="text-base font-semibold text-white">No events match this filter.</p>
              <p className="text-sm text-stone-400">
                Try switching categories or refreshing the timeline.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6 sm:gap-8">
              {displayedEvents.map(ev => {
                const isSelected = activeEventId === ev.id;
                const accentColor = ev.accentColor || '#10b981';

                return (
                  <div
                    key={ev.id}
                    onMouseEnter={() => setPreviewEventId(ev.id)}
                    onFocus={() => setPreviewEventId(ev.id)}
                    className="group flex flex-col gap-3"
                  >
                    <CustomEventPoster
                      title={ev.title}
                      mediaId={ev.tmdbId && ev.mediaType ? `tmdb-${ev.mediaType}-${ev.tmdbId}` : ev.id}
                      tmdbId={ev.tmdbId}
                      mediaType={ev.mediaType}
                      posterUrl={ev.posterUrl}
                      officialPosterUrl={ev.officialPosterUrl}
                      backdropUrl={ev.backdropUrl}
                      logoUrl={ev.logoUrl}
                      accentColor={accentColor}
                      tag={ev.tag}
                      releaseDate={ev.releaseDate}
                      category={ev.category}
                      daysUntil={ev.daysUntil}
                      status={ev.status}
                      quote={ev.quote}
                      isActive={isSelected}
                      size="md"
                      onClick={() => {
                        onSelectEvent(ev.id, 'live');
                        onClose();
                      }}
                      className="w-full"
                    />

                    {/* Clean Unboxed Metadata & Compact Countdown */}
                    <div className="px-0.5 flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] font-semibold truncate"
                        style={{ color: accentColor }}
                      >
                        {ev.paletteName}
                      </span>
                      <EventCountdown
                        releaseDate={ev.releaseDate}
                        status={ev.status}
                        accentColor={accentColor}
                        region={ev.region}
                        compact
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
