import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CalendarClock,
  Flame,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Play,
  Film,
  Tv,
  Info,
  ListOrdered,
  LayoutGrid,
  Rows3,
  ChevronLeft,
  ChevronRight,
  ArrowLeftRight
} from 'lucide-react';
import {
  DynamicEventSummary,
  NormalizedMediaStub,
  TrackingRecord,
  TrendingPalette,
  TrendingSpotlightPayload
} from '../types/index.js';
import { api, withPosterRefreshParam } from '../services/api.js';
import { refreshStagnantPosters, usePosterRefreshToken } from '../hooks/usePosterRefreshToken.js';
import { EventCountdown } from '../components/home/EventCountdown.js';
import { CustomEventPoster } from '../components/home/CustomEventPoster.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { MediaRow } from '../components/media/MediaRow.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../utils/posterPattern.js';
import { useRouter } from '../router/index.js';
import { recordRecentDestination } from '../utils/recentDestinations.js';
import {
  extractPaletteFromPosterUrl,
  STANDARD_NORMAL_PALETTE,
  applyPosterGlow,
  applyNormalTheme
} from '../utils/trendingTheme.js';
import { hexToRgba } from '../hooks/usePosterColorGlow.js';

type HubTab = 'upcoming' | 'released' | 'all';

interface EventHubViewProps {
  trackingMap?: Record<string, TrackingRecord>;
  onSelectMedia?: (media: NormalizedMediaStub) => void;
  onQuickAction?: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const EventHubView: React.FC<EventHubViewProps> = ({
  trackingMap = {},
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate, query } = useRouter();
  const posterOrientation = usePosterOrientation();
  const [events, setEvents] = useState<DynamicEventSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<HubTab>('upcoming');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(() => query.eventId || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [logoFailed, setLogoFailed] = useState(false);
  const [spotlight, setSpotlight] = useState<TrendingSpotlightPayload | null>(null);
  const [isLoadingEssentials, setIsLoadingEssentials] = useState(false);
  const [expandAllEssentials, setExpandAllEssentials] = useState(false);
  const [dynamicPalette, setDynamicPalette] = useState<TrendingPalette | null>(null);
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
    loadEvents(false);
    recordRecentDestination({
      id: 'event-hub',
      type: 'event-hub',
      title: 'Event Hub',
      subtitle: 'Live Releases & Drops',
      path: '/event-hub'
    });
  }, [loadEvents]);

  const upcomingEvents = useMemo(() => events.filter(e => e.status === 'upcoming'), [events]);
  const releasedEvents = useMemo(() => events.filter(e => e.status === 'released'), [events]);

  const categories = useMemo(() => {
    const base = activeTab === 'upcoming' ? upcomingEvents : activeTab === 'released' ? releasedEvents : events;
    const set = new Set(base.map(e => e.category).filter(Boolean));
    return ['all', ...Array.from(set)];
  }, [activeTab, upcomingEvents, releasedEvents, events]);

  const filteredEvents = useMemo(() => {
    let list = activeTab === 'upcoming' ? upcomingEvents : activeTab === 'released' ? releasedEvents : events;
    if (selectedCategory !== 'all') {
      list = list.filter(e => e.category === selectedCategory);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(e => e.title.toLowerCase().includes(q) || (e.subtitle && e.subtitle.toLowerCase().includes(q)));
    }
    return list;
  }, [activeTab, upcomingEvents, releasedEvents, events, selectedCategory, searchQuery]);

  const featuredEvent = useMemo(() => {
    if (selectedEventId) {
      const match = events.find(e => e.id === selectedEventId);
      if (match) return match;
    }
    return filteredEvents[0] || upcomingEvents[0] || events[0] || null;
  }, [selectedEventId, events, filteredEvents, upcomingEvents]);

  const eventCycleList = useMemo(() => {
    const base = filteredEvents.length > 0 ? filteredEvents : events;
    if (featuredEvent && !base.some(e => e.id === featuredEvent.id)) {
      return [featuredEvent, ...base];
    }
    return base;
  }, [filteredEvents, events, featuredEvent]);

  const currentEventIndex = useMemo(() => {
    if (!featuredEvent || eventCycleList.length === 0) return 0;
    const idx = eventCycleList.findIndex(e => e.id === featuredEvent.id);
    return idx >= 0 ? idx : 0;
  }, [featuredEvent, eventCycleList]);

  const handleCycleEvent = useCallback(
    (delta: number) => {
      if (eventCycleList.length <= 1) return;
      const nextIndex = (currentEventIndex + delta + eventCycleList.length) % eventCycleList.length;
      const nextEvent = eventCycleList[nextIndex];
      if (nextEvent) setSelectedEventId(nextEvent.id);
    },
    [eventCycleList, currentEventIndex]
  );

  const stageAccent = featuredEvent?.accentColor || '#f5b800';
  const stageBackdrop =
    featuredEvent?.backdropUrl ||
    featuredEvent?.officialPosterUrl ||
    featuredEvent?.posterUrl ||
    '';

  useEffect(() => {
    let active = true;
    const primaryArt =
      featuredEvent?.backdropUrl ||
      featuredEvent?.officialPosterUrl ||
      featuredEvent?.posterUrl;
    const secondaryArt =
      featuredEvent?.officialPosterUrl ||
      featuredEvent?.posterUrl ||
      featuredEvent?.backdropUrl;

    if (!primaryArt) {
      setDynamicPalette(null);
      return;
    }

    extractPaletteFromPosterUrl(primaryArt, STANDARD_NORMAL_PALETTE, secondaryArt)
      .then(pal => {
        if (active) setDynamicPalette(pal);
      })
      .catch(() => {
        if (active) setDynamicPalette(null);
      });

    return () => {
      active = false;
    };
  }, [featuredEvent?.id, featuredEvent?.backdropUrl, featuredEvent?.officialPosterUrl, featuredEvent?.posterUrl]);

  useEffect(() => {
    const primaryHex = dynamicPalette?.accent400 || stageAccent;
    applyPosterGlow({
      primaryGlow: dynamicPalette?.glow || hexToRgba(primaryHex, 0.44),
      secondaryGlow: dynamicPalette?.secondaryGlow || hexToRgba(stageAccent, 0.28),
      accentHex: primaryHex
    });
  }, [dynamicPalette, stageAccent]);

  useEffect(() => {
    return () => {
      applyNormalTheme();
    };
  }, []);

  useEffect(() => {
    setLogoFailed(false);
  }, [featuredEvent?.id, featuredEvent?.logoUrl]);

  useEffect(() => {
    if (query.eventId) {
      setSelectedEventId(query.eventId);
    }
  }, [query.eventId]);

  useEffect(() => {
    if (!featuredEvent?.id) {
      setSpotlight(null);
      return;
    }
    let active = true;
    setIsLoadingEssentials(true);
    setExpandAllEssentials(false);
    api
      .getTrendingSpotlight({ eventId: featuredEvent.id })
      .then(res => {
        if (active) setSpotlight(res || null);
      })
      .catch(() => {
        if (active) setSpotlight(null);
      })
      .finally(() => {
        if (active) setIsLoadingEssentials(false);
      });
    return () => {
      active = false;
    };
  }, [featuredEvent?.id]);

  const essentialItems = spotlight?.essentials || [];
  const essentialsWatchedCount = useMemo(
    () => essentialItems.filter(item => trackingMap[item.id]?.status === 'watched').length,
    [essentialItems, trackingMap]
  );

  const handleOpenDetails = (ev: DynamicEventSummary) => {
    if (ev.tmdbId && ev.mediaType) {
      navigate(`/details/${ev.mediaType}/tmdb-${ev.mediaType}-${ev.tmdbId}`);
    } else {
      navigate(`/details/${ev.mediaType || 'movie'}/${encodeURIComponent(ev.id)}`);
    }
  };

  const handlePlayDirect = (ev: DynamicEventSummary) => {
    const mType = ev.mediaType || 'movie';
    const mId = ev.tmdbId ? `tmdb-${mType}-${ev.tmdbId}` : ev.id;
    navigate(`/sources/${mType}/${encodeURIComponent(mId)}`);
  };

  const dynamicPrimaryHex = dynamicPalette?.accent400 || stageAccent;
  const dynamicSecondaryHex = dynamicPalette?.accent500 || stageAccent;
  const dynamicGlowColor = dynamicPalette?.glow || hexToRgba(stageAccent, 0.36);
  const dynamicSecondaryGlowColor = dynamicPalette?.secondaryGlow || hexToRgba(dynamicSecondaryHex, 0.24);

  return (
    <div className="relative min-h-screen bg-[#050507] text-zinc-100 flex flex-col pb-36 overflow-x-clip">
      {/* Dynamic Full-Viewport Event Mode Ambient Background */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      >
        {stageBackdrop && (
          <img
            key={`event-bg-${featuredEvent?.id || stageBackdrop}`}
            src={withPosterRefreshParam(stageBackdrop, posterRefreshToken)}
            alt=""
            data-poster-managed="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-3xl opacity-30 saturate-150 transition-opacity duration-700"
          />
        )}

        {/* Primary & Secondary Dynamic Event Aura Washes */}
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{
            background: `radial-gradient(ellipse 85% 65% at 18% 12%, ${dynamicGlowColor} 0%, transparent 62%), radial-gradient(ellipse 75% 65% at 84% 24%, ${dynamicSecondaryGlowColor} 0%, transparent 64%), radial-gradient(ellipse 90% 55% at 50% 92%, ${hexToRgba(dynamicPrimaryHex, 0.16)} 0%, transparent 68%)`
          }}
        />

        {/* Cinema Contrast Scrim Keeping Content Crisp */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(5,5,7,0.48) 0%, rgba(5,5,7,0.74) 44%, rgba(5,5,7,0.90) 100%)'
          }}
        />
      </div>

      {/* Top Hero Banner / Featured Stage */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 pt-4 sm:pt-6 pb-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 -top-1 -bottom-3 rounded-[34px] blur-2xl opacity-80 -z-10 transition-all duration-700"
          style={{
            background: `radial-gradient(ellipse 75% 70% at 50% 45%, ${hexToRgba(dynamicPrimaryHex, 0.34)} 0%, transparent 72%)`
          }}
        />
        <div
          className="p-2 sm:p-3 rounded-[24px] sm:rounded-[32px] hero-glass-shell hero-glow-boundary"
          style={
            {
              '--hero-boundary-border': `${stageAccent}ab`,
              '--hero-boundary-glow': `${stageAccent}8c`,
              '--hero-boundary-secondary': `${stageAccent}4d`,
              '--accent-glow': `${stageAccent}52`,
              '--accent-secondary-glow': `${stageAccent}24`
            } as React.CSSProperties
          }
        >
          <div className="relative w-full rounded-[18px] sm:rounded-[22px] hero-glass-viewport bg-[#07080c] border border-white/[0.16] overflow-hidden min-h-[480px] sm:min-h-[540px] lg:min-h-[600px] flex flex-col justify-between">
            {/* Full-bleed photographic backdrop behind the Event Hub stage */}
            <div aria-hidden="true" className="absolute inset-0 z-0 overflow-hidden">
              {stageBackdrop ? (
                <MediaImage
                  key={featuredEvent?.id || stageBackdrop}
                  src={stageBackdrop}
                  fallbackSrc={featuredEvent?.officialPosterUrl || featuredEvent?.posterUrl}
                  alt={featuredEvent?.title || 'Event backdrop'}
                  aspectRatio="backdrop"
                  disableCustomPattern
                  mediaId={featuredEvent?.id}
                  tmdbId={featuredEvent?.tmdbId}
                  mediaType={featuredEvent?.mediaType}
                  title={featuredEvent?.title}
                  priority
                  className="!aspect-auto w-full h-full brightness-[1.08] contrast-[1.05] saturate-[1.15]"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-[#07080c]" />
              )}

              {/* Ambient event accent light */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: `radial-gradient(ellipse 68% 85% at 72% 38%, ${stageAccent}40 0%, ${stageAccent}14 45%, transparent 74%)`
                }}
              />

              {/* Corner-weighted readability scrims (keeps photographic backdrop luminous) */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(6,7,11,0.84) 0%, rgba(6,7,11,0.44) 36%, rgba(6,7,11,0.12) 72%, rgba(6,7,11,0.28) 100%)'
                }}
              />
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(6,7,11,0.10) 0%, rgba(6,7,11,0.18) 54%, rgba(6,7,11,0.86) 100%)'
                }}
              />
              <div className="absolute inset-0 pointer-events-none hero-frosted-rim" />
            </div>

            {/* Top Stage Switcher & Change Event Controls */}
            {featuredEvent && eventCycleList.length > 0 && (
              <div className="relative z-10 w-full px-5 sm:px-9 pt-5 sm:pt-7 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-stone-200 drop-shadow tabular-nums">
                  <span style={{ color: stageAccent }} className="font-bold">
                    {String(currentEventIndex + 1).padStart(2, '0')} / {String(eventCycleList.length).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>{featuredEvent.status === 'upcoming' ? 'Upcoming Event' : 'Featured Release'}</span>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap justify-end">
                  {eventCycleList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleCycleEvent(-1)}
                      aria-label="Previous event"
                      className="hero-frosted-chip w-11 h-11 rounded-xl flex items-center justify-center text-white/85 hover:text-white hover:border-white/35 active:scale-95 transition-all cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}

                  <select
                    aria-label="Select featured event"
                    value={featuredEvent.id}
                    onChange={e => setSelectedEventId(e.target.value)}
                    className="hero-frosted-chip min-h-[44px] max-w-[190px] sm:max-w-[260px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer truncate focus:outline-none"
                  >
                    {eventCycleList.map(ev => (
                      <option key={ev.id} value={ev.id} className="bg-[#0c0d13] text-white">
                        {ev.title}
                      </option>
                    ))}
                  </select>

                  {eventCycleList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleCycleEvent(1)}
                      className="hero-frosted-chip min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white hover:text-[#f5b800] hover:border-white/35 active:scale-95 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-4 h-4 text-[#f5b800] shrink-0" />
                      <span>Change Event</span>
                      <ChevronRight className="w-4 h-4 opacity-80 shrink-0" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Featured Event Info */}
            {featuredEvent && (
              <div className="relative z-10 w-full px-5 sm:px-9 pt-8 pb-8 sm:pb-12 flex flex-col-reverse sm:flex-row sm:items-end justify-between gap-6 lg:gap-12">
                <div className="max-w-2xl flex flex-col gap-4">
                  <div className="flex items-center gap-2.5 text-[11px] font-mono uppercase tracking-[0.14em] drop-shadow">
                    <span
                      className="font-bold"
                      style={{ color: stageAccent }}
                    >
                      {featuredEvent.tag || 'Featured Event'}
                    </span>
                    <span aria-hidden="true" className="text-white/35">·</span>
                    <span className="text-stone-200">
                      {featuredEvent.category ? featuredEvent.category.toUpperCase() : 'PREMIERE'}
                    </span>
                  </div>

                  {featuredEvent.logoUrl && !logoFailed ? (
                    <img
                      src={withPosterRefreshParam(featuredEvent.logoUrl, posterRefreshToken)}
                      alt={featuredEvent.title}
                      data-poster-managed="true"
                      onError={() => setLogoFailed(true)}
                      className="max-h-16 sm:max-h-20 max-w-[340px] sm:max-w-[420px] w-auto object-contain object-left drop-shadow-[0_4px_20px_rgba(0,0,0,0.9)] my-1"
                    />
                  ) : (
                    <h1 className="text-3xl sm:text-5xl font-black font-display text-white tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
                      {featuredEvent.title}
                    </h1>
                  )}

                  <p className="text-sm sm:text-base text-stone-100/95 line-clamp-2 leading-relaxed drop-shadow">
                    {featuredEvent.quote?.text || featuredEvent.subtitle}
                  </p>

                  <div className="pt-1">
                    <EventCountdown
                      releaseDate={featuredEvent.releaseDate}
                      status={featuredEvent.status}
                      accentColor={stageAccent}
                      region={featuredEvent.region}
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 flex flex-wrap items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => handlePlayDirect(featuredEvent)}
                      className="min-h-[44px] px-6 py-3 rounded-xl font-extrabold text-xs sm:text-sm text-black flex items-center gap-2 shadow-lg hover:scale-[1.02] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                      style={{ backgroundColor: stageAccent }}
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" />
                      <span>Choose Sources</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenDetails(featuredEvent)}
                      className="min-h-[44px] px-6 py-3 rounded-xl font-bold text-xs sm:text-sm bg-black/50 hover:bg-black/70 backdrop-blur-md active:scale-95 text-white border border-white/20 flex items-center gap-2 shadow-md transition-all cursor-pointer whitespace-nowrap"
                    >
                      <Info className="w-4 h-4 text-[#f5b800] shrink-0" />
                      <span>Explore Title Details</span>
                    </button>
                  </div>
                </div>

                {/* Clean poster thumbnail preview (dynamically resolved via Settings poster link) */}
                <div className="shrink-0 self-start sm:self-end">
                  <div className="w-36 sm:w-44 md:w-52 lg:w-60 aspect-[2/3] rounded-2xl overflow-hidden border border-white/25 shadow-2xl">
                    <CustomEventPoster
                      title={featuredEvent.title}
                      mediaId={featuredEvent.tmdbId ? `tmdb-${featuredEvent.mediaType || 'movie'}-${featuredEvent.tmdbId}` : featuredEvent.id}
                      tmdbId={featuredEvent.tmdbId}
                      mediaType={featuredEvent.mediaType}
                      posterUrl={featuredEvent.posterUrl}
                      officialPosterUrl={featuredEvent.officialPosterUrl}
                      backdropUrl={featuredEvent.backdropUrl}
                      accentColor={stageAccent}
                      isActive
                      size="lg"
                      className="w-full h-full"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Event Hub Essential Watchlist for Active Event */}
      {featuredEvent && (isLoadingEssentials || essentialItems.length > 0) && (
        <section
          aria-label="Event Hub Essential Watchlist"
          className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 pt-8 sm:pt-10 space-y-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] font-semibold">
                <span className="inline-flex items-center gap-1.5" style={{ color: stageAccent }}>
                  <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                  <span>Essential Watchlist · {featuredEvent.title}</span>
                </span>
                {essentialItems.length > 0 && (
                  <>
                    <span aria-hidden="true" className="text-stone-600">·</span>
                    <span className="text-stone-400 normal-case tracking-normal tabular-nums">
                      {essentialsWatchedCount} of {essentialItems.length} watched
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-white tracking-tight">
                {spotlight?.essentialsTitle || `Essential Watchlist · ${featuredEvent.title}`}
              </h2>
              {spotlight?.essentialsSubtitle && (
                <p className="text-xs sm:text-sm text-stone-400">
                  {spotlight.essentialsSubtitle}
                </p>
              )}
            </div>

            {essentialItems.length > 6 && (
              <button
                type="button"
                onClick={() => setExpandAllEssentials(prev => !prev)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-semibold text-stone-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {expandAllEssentials ? (
                  <>
                    <Rows3 className="w-3.5 h-3.5 text-[#f5b800]" />
                    <span>Row View</span>
                  </>
                ) : (
                  <>
                    <LayoutGrid className="w-3.5 h-3.5 text-[#f5b800]" />
                    <span>View All ({essentialItems.length})</span>
                  </>
                )}
              </button>
            )}
          </div>

          {expandAllEssentials ? (
            <div className={`grid gap-3.5 sm:gap-4 ${getMediaGridClassName(posterOrientation)}`}>
              {essentialItems.map(media => (
                <MediaCard
                  key={media.id}
                  media={media}
                  tracking={trackingMap[media.id]}
                  aspectRatio={posterOrientation === 'landscape' ? 'backdrop' : 'poster'}
                  layout="grid"
                  onSelect={item => {
                    if (onSelectMedia) {
                      onSelectMedia(item);
                    } else {
                      navigate(`/details/${item.mediaType || 'movie'}/${encodeURIComponent(item.id)}`);
                    }
                  }}
                  onQuickAction={onQuickAction || (() => {})}
                  onOpenNuvio={onOpenNuvio}
                />
              ))}
            </div>
          ) : (
            <div className="-mx-3.5 sm:-mx-7">
              <MediaRow
                title=""
                items={essentialItems}
                trackingMap={trackingMap}
                aspectRatio={posterOrientation === 'landscape' ? 'backdrop' : 'poster'}
                isLoading={isLoadingEssentials && essentialItems.length === 0}
                onSelect={item => {
                  if (onSelectMedia) {
                    onSelectMedia(item);
                  } else {
                    navigate(`/details/${item.mediaType || 'movie'}/${encodeURIComponent(item.id)}`);
                  }
                }}
                onQuickAction={onQuickAction || (() => {})}
                onOpenNuvio={onOpenNuvio}
              />
            </div>
          )}
        </section>
      )}

      {/* Main Content & Timeline Grid */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 pt-10 sm:pt-12 flex flex-col gap-7">
        {/* Controls & Category Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('upcoming')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'upcoming'
                  ? 'bg-amber-400 text-zinc-950 shadow-md'
                  : 'bg-white/5 hover:bg-white/10 text-stone-300 border border-white/10'
              }`}
            >
              Upcoming ({upcomingEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('released')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'released'
                  ? 'bg-amber-400 text-zinc-950 shadow-md'
                  : 'bg-white/5 hover:bg-white/10 text-stone-300 border border-white/10'
              }`}
            >
              Recent Releases ({releasedEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'all'
                  ? 'bg-amber-400 text-zinc-950 shadow-md'
                  : 'bg-white/5 hover:bg-white/10 text-stone-300 border border-white/10'
              }`}
            >
              All Events ({events.length})
            </button>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            <input
              type="text"
              placeholder="Filter events..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="flex-1 md:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-white/5 border border-white/15 text-xs sm:text-sm text-stone-200 placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors w-full md:w-64"
            />
            <button
              type="button"
              onClick={() => {
                refreshStagnantPosters();
                loadEvents(true);
              }}
              disabled={isRefreshing}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 border border-white/15 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Categories Chips */}
        {categories.length > 2 && (
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
            {categories.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold capitalize transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-white/20 text-white border border-white/30'
                    : 'bg-white/5 hover:bg-white/10 text-stone-400 border border-white/5'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Events Grid */}
        {isLoading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-stone-400">
            <div className="w-8 h-8 rounded-full border-2 border-amber-400/20 border-t-amber-400 animate-spin" />
            <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Loading Event Timeline...</span>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="py-24 text-center text-stone-500">
            <p className="text-sm">No events found matching your filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5 sm:gap-7">
            {filteredEvents.map(ev => {
              const isSelected = (selectedEventId || featuredEvent?.id) === ev.id;
              const accent = ev.accentColor || '#f5b800';

              return (
                <div
                  key={ev.id}
                  onClick={() => setSelectedEventId(ev.id)}
                  className={`group relative flex flex-col gap-3 p-3 rounded-2xl transition-all cursor-pointer border ${
                    isSelected
                      ? 'bg-white/10 border-amber-400/50 shadow-xl ring-1 ring-amber-400/30'
                      : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="relative aspect-[2/3] rounded-xl overflow-hidden bg-black/40">
                    <CustomEventPoster
                      title={ev.title}
                      mediaId={ev.tmdbId ? `tmdb-${ev.mediaType || 'movie'}-${ev.tmdbId}` : ev.id}
                      tmdbId={ev.tmdbId}
                      mediaType={ev.mediaType}
                      posterUrl={ev.posterUrl}
                      officialPosterUrl={ev.officialPosterUrl}
                      backdropUrl={ev.backdropUrl}
                      accentColor={accent}
                      size="sm"
                      className="w-full h-full"
                    />

                    {/* Tag badge */}
                    {ev.tag && (
                      <span
                        className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider backdrop-blur-md shadow-md"
                        style={{
                          backgroundColor: `${accent}cc`,
                          color: '#000'
                        }}
                      >
                        {ev.tag}
                      </span>
                    )}

                    {/* Quick action buttons on hover */}
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-2 p-3 transition-opacity">
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleOpenDetails(ev);
                        }}
                        className="w-full py-2 rounded-lg bg-white text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md hover:bg-zinc-200 transition-colors cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handlePlayDirect(ev);
                        }}
                        className="w-full py-2 rounded-lg bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md hover:bg-amber-300 transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Sources</span>
                      </button>
                    </div>
                  </div>

                  {/* Metadata */}
                  <div className="flex flex-col gap-1 px-1">
                    <h3 className="text-xs sm:text-sm font-bold text-white tracking-tight truncate group-hover:text-amber-400 transition-colors">
                      {ev.title}
                    </h3>
                    <div className="flex items-center justify-between gap-1 text-[11px] text-stone-400">
                      <span className="truncate">{ev.releaseDate || 'TBA'}</span>
                      {ev.daysUntil !== null && ev.daysUntil !== undefined && (
                        <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-amber-300 shrink-0">
                          {ev.daysUntil > 0 ? `${ev.daysUntil}d` : 'Today'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
