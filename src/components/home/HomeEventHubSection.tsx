import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Play,
  Info,
  Pin,
  MessageSquare,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import {
  DynamicEventSummary,
  NewsHubItem,
  NormalizedMediaStub,
  TrackingRecord,
  TrendingPalette,
  TrendingSpotlightPayload
} from '../../types/index.js';
import { api, withPosterRefreshParam } from '../../services/api.js';
import { EventCountdown } from './EventCountdown.js';
import { DynamicEventsModal } from './DynamicEventsModal.js';
import { CustomEventPoster } from './CustomEventPoster.js';
import { MediaImage } from '../common/MediaImage.js';
import { MediaRow } from '../media/MediaRow.js';
import { usePosterOrientation } from '../../hooks/usePosterUrlPattern.js';
import { usePosterRefreshToken } from '../../hooks/usePosterRefreshToken.js';
import { useRouter } from '../../router/index.js';
import { extractPaletteFromPosterUrl, STANDARD_NORMAL_PALETTE } from '../../utils/trendingTheme.js';
import { hexToRgba } from '../../hooks/usePosterColorGlow.js';
import { NewsArticleReaderModal } from '../buzz/NewsArticleReaderModal.js';

interface HomeEventHubSectionProps {
  title?: string;
  subtitle?: string;
  pinned?: boolean;
  initialEventId?: string;
  trackingMap?: Record<string, TrackingRecord>;
  onSelectMedia?: (media: NormalizedMediaStub) => void;
  onQuickAction?: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const HomeEventHubSection: React.FC<HomeEventHubSectionProps> = ({
  title = 'Event Hub',
  subtitle = 'Upcoming premieres, spotlights & essentials',
  pinned = false,
  initialEventId,
  trackingMap = {},
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const posterOrientation = usePosterOrientation();
  const posterRefreshToken = usePosterRefreshToken();
  const [events, setEvents] = useState<DynamicEventSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialEventId || null);
  const [isLoading, setIsLoading] = useState(true);
  const [logoFailed, setLogoFailed] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [spotlight, setSpotlight] = useState<TrendingSpotlightPayload | null>(null);
  const [isLoadingEssentials, setIsLoadingEssentials] = useState(false);
  const [dynamicPalette, setDynamicPalette] = useState<TrendingPalette | null>(null);
  const [eventTheories, setEventTheories] = useState<NewsHubItem[]>([]);
  const [isLoadingTheories, setIsLoadingTheories] = useState(false);
  const [activeTheoryItem, setActiveTheoryItem] = useState<NewsHubItem | null>(null);

  useEffect(() => {
    if (initialEventId) {
      setSelectedId(initialEventId);
    }
  }, [initialEventId]);

  useEffect(() => {
    let active = true;
    const fetchEvents = (forceRefresh = false) => {
      api
        .getDynamicEvents(forceRefresh ? { refresh: true } : undefined)
        .then(res => {
          if (active && Array.isArray(res)) {
            setEvents(res);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setIsLoading(false);
        });
    };
    fetchEvents(false);
    const onManualRefresh = () => {
      fetchEvents(true);
    };
    window.addEventListener('manual-poster-refresh', onManualRefresh);
    window.addEventListener('pineapple-mobile-node-ready', onManualRefresh);
    return () => {
      active = false;
      window.removeEventListener('manual-poster-refresh', onManualRefresh);
      window.removeEventListener('pineapple-mobile-node-ready', onManualRefresh);
    };
  }, []);

  const upcomingEvents = useMemo(() => events.filter(e => e.status === 'upcoming'), [events]);
  const liveOrReleased = useMemo(() => events.filter(e => e.status !== 'upcoming'), [events]);
  const orderedEvents = useMemo(
    () => [...upcomingEvents, ...liveOrReleased],
    [upcomingEvents, liveOrReleased]
  );

  const activeEvent = useMemo(() => {
    if (selectedId) {
      const found = events.find(e => e.id === selectedId);
      if (found) return found;
    }
    return orderedEvents[0] || events[0] || null;
  }, [selectedId, events, orderedEvents]);

  const activeIndex = useMemo(() => {
    if (!activeEvent || orderedEvents.length === 0) return 0;
    const idx = orderedEvents.findIndex(e => e.id === activeEvent.id);
    return idx >= 0 ? idx : 0;
  }, [activeEvent, orderedEvents]);

  const handleCycleEvent = useCallback(
    (delta: number) => {
      if (orderedEvents.length <= 1) return;
      const nextIdx = (activeIndex + delta + orderedEvents.length) % orderedEvents.length;
      const nextEv = orderedEvents[nextIdx];
      if (nextEv) setSelectedId(nextEv.id);
    },
    [orderedEvents, activeIndex]
  );

  useEffect(() => {
    setLogoFailed(false);
  }, [activeEvent?.id, activeEvent?.logoUrl]);

  useEffect(() => {
    if (!activeEvent?.id) {
      setSpotlight(null);
      return;
    }
    let active = true;
    setIsLoadingEssentials(true);
    api
      .getTrendingSpotlight({ eventId: activeEvent.id })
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
  }, [activeEvent?.id]);

  useEffect(() => {
    if (!activeEvent?.id) {
      setEventTheories([]);
      return;
    }
    let active = true;
    setIsLoadingTheories(true);
    api
      .getEventRedditTheories(activeEvent.id, activeEvent.title)
      .then(res => {
        if (active) setEventTheories(Array.isArray(res) ? res : []);
      })
      .catch(() => {
        if (active) setEventTheories([]);
      })
      .finally(() => {
        if (active) setIsLoadingTheories(false);
      });
    return () => {
      active = false;
    };
  }, [activeEvent?.id, activeEvent?.title]);

  useEffect(() => {
    let active = true;
    const primaryArt =
      activeEvent?.backdropUrl ||
      activeEvent?.officialPosterUrl ||
      activeEvent?.posterUrl;
    const secondaryArt =
      activeEvent?.officialPosterUrl ||
      activeEvent?.posterUrl ||
      activeEvent?.backdropUrl;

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
  }, [activeEvent?.id, activeEvent?.backdropUrl, activeEvent?.officialPosterUrl, activeEvent?.posterUrl]);

  const essentialSections = useMemo(() => {
    if (Array.isArray(spotlight?.essentialSections) && spotlight!.essentialSections.length > 0) {
      return spotlight!.essentialSections.filter(s => Array.isArray(s.items) && s.items.length > 0);
    }
    if (Array.isArray(spotlight?.essentials) && spotlight!.essentials.length > 0) {
      return [
        {
          id: 'core' as const,
          title: spotlight?.essentialsTitle || 'Essential Watchlist',
          subtitle:
            spotlight?.essentialsSubtitle ||
            (activeEvent ? `Verified titles to watch for ${activeEvent.title}` : 'Essential watchlist'),
          items: spotlight!.essentials
        }
      ];
    }
    return [];
  }, [spotlight, activeEvent]);

  if (!isLoading && events.length === 0) {
    return null;
  }

  const openEventDetails = (ev: DynamicEventSummary) => {
    const mType: 'movie' | 'tv' = ev.mediaType === 'tv' ? 'tv' : 'movie';
    const mId = ev.tmdbId ? `tmdb-${mType}-${ev.tmdbId}` : ev.id;
    if (onSelectMedia) {
      onSelectMedia({
        id: mId,
        tmdbId: ev.tmdbId,
        mediaType: mType,
        title: ev.title,
        posterUrl: ev.officialPosterUrl || ev.posterUrl || '',
        backdropUrl: ev.backdropUrl || '',
        voteAverage: 0
      });
      return;
    }
    navigate(`/details/${mType}/${encodeURIComponent(mId)}`);
  };

  const openEventSources = (ev: DynamicEventSummary) => {
    const mType: 'movie' | 'tv' = ev.mediaType === 'tv' ? 'tv' : 'movie';
    const mId = ev.tmdbId ? `tmdb-${mType}-${ev.tmdbId}` : ev.id;
    navigate(`/sources/${mType}/${encodeURIComponent(mId)}`);
  };

  const rawAccent = activeEvent?.accentColor;
  const accent = rawAccent && !['#f5b800', '#f5c518', '#fcd34d', '#d97706'].includes(rawAccent.toLowerCase())
    ? rawAccent
    : '#ffffff';
  const dynamicPrimaryHex = dynamicPalette?.accent400 || accent;
  const dynamicGlow = dynamicPalette?.glow || 'rgba(255, 255, 255, 0.08)';
  const dynamicSecondaryGlow = dynamicPalette?.secondaryGlow || 'rgba(180, 195, 235, 0.12)';
  const spotlightBackdrop =
    activeEvent?.backdropUrl || activeEvent?.officialPosterUrl || activeEvent?.posterUrl || '';

  const ambientBleedStyle = {
    '--accent-glow': dynamicGlow,
    '--accent-secondary-glow': dynamicSecondaryGlow
  } as React.CSSProperties;

  return (
    <section
      aria-label="Event Hub Spotlight"
      className="w-full overflow-x-clip px-4 sm:px-7 py-4 sm:py-6 space-y-5"
    >
      {/* Minimal Original Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-200 font-semibold">
            {pinned && <Pin className="w-3.5 h-3.5 shrink-0" />}
            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
            <span>Premiere Spotlight</span>
          </div>
          <h2 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-white tracking-tight">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-stone-400">{subtitle}</p>}
        </div>

        <button
          type="button"
          onClick={() => setIsCalendarOpen(true)}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-white hover:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Full Calendar</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Classic Home Event Hub Luminous Stage */}
      {isLoading && events.length === 0 ? (
        <div className="p-2 sm:p-2.5 rounded-[22px] sm:rounded-[30px] hero-glass-shell">
          <div className="rounded-[16px] sm:rounded-[20px] bg-[#08090f] p-6 sm:p-8 min-h-[460px] sm:min-h-[520px] lg:min-h-[580px] animate-pulse" />
        </div>
      ) : activeEvent ? (
        <div className="relative space-y-6" style={ambientBleedStyle}>
          {/* Diffuse outer ambient glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-0 bottom-0 rounded-[34px] blur-2xl opacity-70 -z-10 transition-all duration-700"
            style={{
              background: `radial-gradient(ellipse 75% 70% at 35% 50%, ${dynamicGlow} 0%, transparent 72%), radial-gradient(ellipse 65% 65% at 75% 45%, ${dynamicSecondaryGlow} 0%, transparent 72%)`
            }}
          />

          <div className="p-1.5 sm:p-2.5 rounded-[22px] sm:rounded-[30px] hero-glass-shell hero-glow-boundary">
            <div className="relative rounded-[16px] sm:rounded-[20px] overflow-hidden hero-glass-viewport bg-[#07080e] border border-white/[0.16] min-h-[460px] sm:min-h-[520px] lg:min-h-[580px] flex flex-col justify-between">
              {/* Full-bleed Backdrop */}
              <div aria-hidden="true" className="absolute inset-0 z-0 overflow-hidden">
                {spotlightBackdrop ? (
                  <MediaImage
                    key={activeEvent.id}
                    src={spotlightBackdrop}
                    fallbackSrc={activeEvent.officialPosterUrl || activeEvent.posterUrl}
                    alt={activeEvent.title}
                    aspectRatio="backdrop"
                    disableCustomPattern
                    priority
                    className="!aspect-auto w-full h-full object-cover object-[center_22%] brightness-[1.06] contrast-[1.04] saturate-[1.12] transition-transform duration-700"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-[#07080e]" />
                )}

                <div
                  className="absolute inset-0 pointer-events-none transition-all duration-700"
                  style={{
                    background: `radial-gradient(ellipse 65% 85% at 62% 35%, ${dynamicGlow} 0%, ${dynamicSecondaryGlow} 42%, transparent 74%)`
                  }}
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(5,6,10,0.92) 0%, rgba(5,6,10,0.58) 44%, rgba(5,6,10,0.22) 100%)'
                  }}
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(5,6,10,0.14) 0%, rgba(5,6,10,0.28) 55%, rgba(5,6,10,0.9) 100%)'
                  }}
                />
                <div className="absolute inset-0 pointer-events-none hero-frosted-rim" />
              </div>

              {/* Top Right Next / Prev Event Switcher Inside Spotlight */}
              <div className="relative z-10 px-4 sm:px-7 pt-4 sm:pt-6 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] tabular-nums drop-shadow">
                  <span className="font-bold" style={{ color: accent }}>
                    {String(activeIndex + 1).padStart(2, '0')} / {String(orderedEvents.length).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span className="text-stone-100">
                    {activeEvent.status === 'upcoming' ? 'Upcoming Drop' : activeEvent.tag || 'Now Playing'}
                  </span>
                </div>

                {orderedEvents.length > 1 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCycleEvent(-1)}
                      aria-label="Previous event"
                      className="hero-frosted-chip w-10 h-10 rounded-xl flex items-center justify-center text-white/90 hover:text-white hover:border-white/35 active:scale-95 transition-all cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCycleEvent(1)}
                      className="hero-frosted-chip min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold text-white hover:text-zinc-200 hover:border-white/35 active:scale-95 inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-4 h-4 text-white shrink-0" />
                    </button>
                  </div>
                )}
              </div>

              {/* Main Spotlight Content: Info Left + Poster Right */}
              <div className="relative z-10 p-4 sm:p-7 lg:p-10 pt-8 flex flex-col-reverse sm:flex-row sm:items-end justify-between gap-6 lg:gap-12">
                {/* Active Event Details */}
                <div className="flex-1 flex flex-col justify-end space-y-3 min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] tabular-nums drop-shadow">
                    <span className="text-stone-100">{activeEvent.category || 'Premiere'}</span>
                    {activeEvent.releaseDate && (
                      <>
                        <span aria-hidden="true" className="text-white/35">·</span>
                        <span className="text-stone-200">{activeEvent.releaseDate}</span>
                      </>
                    )}
                  </div>

                  {activeEvent.logoUrl && !logoFailed ? (
                    <img
                      src={withPosterRefreshParam(activeEvent.logoUrl, posterRefreshToken)}
                      alt={activeEvent.title}
                      data-poster-managed="true"
                      onError={() => setLogoFailed(true)}
                      className="max-h-14 sm:max-h-20 max-w-[260px] sm:max-w-[360px] w-auto object-contain object-left drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] my-1"
                    />
                  ) : (
                    <h3 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold font-display text-white tracking-tight text-balance leading-[1.08] drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
                      {activeEvent.title}
                    </h3>
                  )}

                  {activeEvent.subtitle && (
                    <p className="text-sm sm:text-base text-stone-100/90 line-clamp-2 leading-relaxed drop-shadow max-w-xl">
                      {activeEvent.subtitle}
                    </p>
                  )}

                  {activeEvent.status === 'upcoming' && activeEvent.releaseDate && (
                    <div className="pt-0.5">
                      <EventCountdown
                        releaseDate={activeEvent.releaseDate}
                        status={activeEvent.status}
                        accentColor={accent}
                        compact
                      />
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openEventSources(activeEvent)}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-extrabold shadow-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Choose Sources</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEventDetails(activeEvent)}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-black/50 hover:bg-black/70 backdrop-blur-md border border-white/20 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Info className="w-4 h-4 text-zinc-200" />
                      <span>Details</span>
                    </button>
                  </div>
                </div>

                {/* Prominent Event Poster */}
                <div className="shrink-0 self-start sm:self-end">
                  <div className="w-36 sm:w-44 md:w-52 lg:w-60 aspect-[2/3] rounded-2xl overflow-hidden border border-white/25 shadow-2xl">
                    <CustomEventPoster
                      title={activeEvent.title}
                      mediaId={activeEvent.tmdbId ? `tmdb-${activeEvent.mediaType || 'movie'}-${activeEvent.tmdbId}` : activeEvent.id}
                      tmdbId={activeEvent.tmdbId}
                      mediaType={activeEvent.mediaType}
                      posterUrl={activeEvent.posterUrl}
                      officialPosterUrl={activeEvent.officialPosterUrl}
                      backdropUrl={activeEvent.backdropUrl}
                      accentColor={accent}
                      isActive
                      size="lg"
                      className="w-full h-full"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Three-Tier Essentials Watchlists: Core / If You Have Time / If You're a Completionist */}
          {(isLoadingEssentials || essentialSections.length > 0) && (
            <div className="space-y-1">
              {isLoadingEssentials && essentialSections.length === 0 ? (
                <div className="-mx-3.5 sm:-mx-7">
                  <MediaRow
                    title={`Essential Watchlist · ${activeEvent.title}`}
                    subtitle="Loading Core, If You Have Time, and Completionist tiers..."
                    items={[]}
                    trackingMap={trackingMap}
                    aspectRatio={posterOrientation === 'landscape' ? 'backdrop' : 'poster'}
                    isLoading
                    onSelect={() => {}}
                    onQuickAction={() => {}}
                  />
                </div>
              ) : (
                essentialSections.map(section => (
                  <div key={`${activeEvent.id}-${section.id}`} className="-mx-4 sm:-mx-7">
                    <MediaRow
                      title={section.title}
                      subtitle={section.subtitle}
                      items={section.items}
                      trackingMap={trackingMap}
                      aspectRatio={posterOrientation === 'landscape' ? 'backdrop' : 'poster'}
                      onSelect={media => {
                        if (onSelectMedia) {
                          onSelectMedia(media);
                        } else {
                          navigate(`/details/${media.mediaType || 'movie'}/${encodeURIComponent(media.id)}`);
                        }
                      }}
                      onQuickAction={onQuickAction || (() => {})}
                      onOpenNuvio={onOpenNuvio}
                      onSeeMore={() =>
                        navigate(
                          `/see-all/essentials/${encodeURIComponent(section.id)}?eventId=${encodeURIComponent(activeEvent.id)}`,
                          {
                            state: {
                              title: `${activeEvent.title} · ${section.title}`,
                              subtitle: section.subtitle,
                              items: section.items,
                              backTo: '/?focusEventHub=1#home-event-hub'
                            }
                          }
                        )
                      }
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {/* Event-Matched Reddit Discussions & Fan Theories */}
          {(isLoadingTheories || eventTheories.length > 0) && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-4 h-4 text-white shrink-0" />
                  <h3 className="text-base sm:text-lg font-bold font-display text-white truncate">
                    Reddit Theories · {activeEvent.title}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/buzz?eventId=${encodeURIComponent(activeEvent.id)}&category=Reddit`
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold text-white hover:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>See all in BUZZ</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {isLoadingTheories && eventTheories.length === 0 ? (
                <div className="flex gap-3 overflow-x-auto no-scrollbar">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="w-72 sm:w-80 h-32 rounded-xl bg-white/[0.04] border border-white/[0.06] animate-pulse shrink-0"
                    />
                  ))}
                </div>
              ) : (
                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                  {eventTheories.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTheoryItem(item)}
                      className="group w-72 sm:w-80 shrink-0 text-left rounded-xl bg-[#090b10] hover:bg-white/[0.05] border border-white/[0.1] hover:border-white/30 p-3.5 flex flex-col justify-between gap-2.5 transition-colors cursor-pointer"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="font-bold text-white truncate">
                            {item.communitySource || 'r/FanTheories'}
                          </span>
                          <span className="text-stone-500 shrink-0">{item.dateLabel}</span>
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-white line-clamp-2 leading-snug group-hover:text-zinc-200 transition-colors">
                          {item.title}
                        </div>
                        <p className="text-[11px] text-stone-400 line-clamp-2 leading-relaxed">
                          {item.summary}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-white font-semibold pt-1 border-t border-white/[0.06]">
                        <span className="truncate text-stone-400 font-normal">{item.publisher}</span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          Read <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {activeEvent && (
        <DynamicEventsModal
          isOpen={isCalendarOpen}
          onClose={() => setIsCalendarOpen(false)}
          activeEventId={activeEvent.id}
          onSelectEvent={eventId => setSelectedId(eventId)}
        />
      )}

      {activeTheoryItem && (
        <NewsArticleReaderModal
          item={activeTheoryItem}
          relatedItems={eventTheories.filter(i => i.id !== activeTheoryItem.id).slice(0, 3)}
          onClose={() => setActiveTheoryItem(null)}
          onSelectRelated={next => setActiveTheoryItem(next)}
          onOpenTitleDetails={item => {
            const tmdbId = item.titleMatch?.tmdbId || item.tmdbId;
            const mediaType = item.titleMatch?.mediaType || item.mediaType || 'movie';
            if (tmdbId) {
              navigate(`/details/${mediaType}/tmdb-${mediaType}-${tmdbId}`);
            }
          }}
        />
      )}
    </section>
  );
};
