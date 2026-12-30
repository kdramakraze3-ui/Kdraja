import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Newspaper
} from 'lucide-react';
import { useRouter } from '../../router/index.js';
import { api } from '../../services/api.js';
import { NewsHubItem } from '../../types/index.js';
import { NewsArticleReaderModal } from '../buzz/NewsArticleReaderModal.js';

interface HomeAnnouncementSectionProps {
  title?: string;
  subtitle?: string;
  pinned?: boolean;
}

export const HomeAnnouncementSection: React.FC<HomeAnnouncementSectionProps> = ({
  title = 'Event & Entertainment News',
  subtitle = 'Live Google News, Screen Rant & Entertainment Tonight headlines synced to Event Hub'
}) => {
  const { navigate } = useRouter();
  const [articles, setArticles] = useState<NewsHubItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [readerArticle, setReaderArticle] = useState<NewsHubItem | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    api
      .getNewsHub()
      .then(res => {
        if (!active) return;
        const top = Array.isArray(res?.items) ? res.items.slice(0, 4) : [];
        setArticles(top);
        if (top[0]) setSelectedId(top[0].id);
      })
      .catch(() => {
        if (active) setArticles([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeArticle = useMemo(() => {
    return articles.find(a => a.id === selectedId) || articles[0] || null;
  }, [selectedId, articles]);

  useEffect(() => {
    setImgFailed(false);
  }, [activeArticle?.id, activeArticle?.imageUrl]);

  if (!isLoading && articles.length === 0) {
    return null;
  }

  const accent = activeArticle?.accentColor && !['#f5b800', '#f5c518', '#fcd34d', '#d97706'].includes(activeArticle.accentColor.toLowerCase())
    ? activeArticle.accentColor
    : '#ffffff';
  const ambientBleedStyle = {
    '--accent-glow': 'rgba(255, 255, 255, 0.08)',
    '--accent-secondary-glow': 'rgba(180, 195, 235, 0.12)'
  } as React.CSSProperties;

  return (
    <section
      aria-label="Event & Entertainment News"
      className="w-full px-3.5 sm:px-7 py-3.5 space-y-3.5"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-stone-400 tabular-nums">
            <Newspaper className="w-3.5 h-3.5 text-white shrink-0" />
            <span className="font-semibold text-white">Event Hub &amp; Google News Sync</span>
            <span aria-hidden="true">·</span>
            <span>Refreshes every 8 hours</span>
          </div>
          <h2 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-white tracking-tight">
            {title}
          </h2>
          <p className="text-xs text-stone-400">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/announcements')}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-extrabold tracking-tight transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Open News Hub</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>

      {/* Main Container */}
      <div className="relative" style={ambientBleedStyle}>
        <div className="p-1.5 sm:p-2.5 rounded-[22px] sm:rounded-[30px] hero-glass-shell hero-glow-boundary">
          <div className="relative rounded-[16px] sm:rounded-[20px] overflow-hidden hero-glass-viewport bg-[#07080e] border border-white/[0.16] min-h-[295px] sm:min-h-[340px]">
            {/* Photographic backdrop */}
            <div aria-hidden="true" className="absolute inset-0 z-0 overflow-hidden">
              {activeArticle?.imageUrl && !imgFailed ? (
                <img
                  key={activeArticle.id}
                  src={activeArticle.imageUrl}
                  alt={activeArticle.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover object-[center_22%] brightness-[1.04] contrast-[1.04]"
                />
              ) : (
                <div
                  className="w-full h-full"
                  style={{
                    background: `radial-gradient(ellipse 75% 75% at 70% 25%, ${accent}30 0%, #07080e 75%)`
                  }}
                />
              )}

              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(5,6,10,0.92) 0%, rgba(5,6,10,0.68) 42%, rgba(5,6,10,0.34) 68%, rgba(5,6,10,0.78) 100%)'
                }}
              />
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(5,6,10,0.14) 0%, rgba(5,6,10,0.28) 55%, rgba(5,6,10,0.9) 100%)'
                }}
              />
            </div>

            {/* Foreground Split */}
            {isLoading || !activeArticle ? (
              <div className="relative z-10 p-6 min-h-[295px] sm:min-h-[340px] flex items-center justify-center text-sm text-stone-400">
                Synchronizing Event Hub &amp; Google News headlines...
              </div>
            ) : (
              <div className="relative z-10 p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-end min-h-[295px] sm:min-h-[340px]">
                {/* Left: Active Article */}
                <div className="lg:col-span-7 flex flex-col justify-end space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums drop-shadow">
                    <span className="font-semibold" style={{ color: accent }}>
                      {activeArticle.publisher}
                    </span>
                    <span aria-hidden="true" className="text-white/35">·</span>
                    <span className="text-stone-100">{activeArticle.category}</span>
                    <span aria-hidden="true" className="text-white/35">·</span>
                    <span className="text-stone-200">{activeArticle.dateLabel}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setReaderArticle(activeArticle)}
                    className="text-left text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight text-balance leading-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)] cursor-pointer hover:text-zinc-200 transition-colors"
                  >
                    {activeArticle.title}
                  </button>

                  <p className="text-xs sm:text-sm text-stone-100/90 line-clamp-3 max-w-xl drop-shadow leading-relaxed">
                    {activeArticle.summary}
                  </p>

                  <div className="pt-2 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setReaderArticle(activeArticle)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>Read In App</span>
                    </button>

                    {activeArticle.eventId && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/?eventId=${encodeURIComponent(activeArticle.eventId!)}&focusEventHub=1#home-event-hub`)
                        }
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-black/55 hover:bg-black/75 border border-white/20 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <CalendarClock className="w-3.5 h-3.5 text-white shrink-0" />
                        <span>{activeArticle.eventTitle || 'Open Event Hub'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Right: Headlines Selector */}
                <div className="lg:col-span-5 rounded-2xl bg-black/50 backdrop-blur-xl border border-white/[0.16] p-3 sm:p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between px-0.5 text-xs">
                    <span className="font-semibold text-stone-200">Latest Synced Headlines</span>
                    <span className="text-stone-400 tabular-nums">{articles.length} stories</span>
                  </div>

                  <div className="flex flex-col gap-2">
                    {articles.map(item => {
                      const isSelected = activeArticle.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className={`text-left rounded-xl p-2.5 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'bg-white/[0.14] border-white/40'
                              : 'bg-black/40 hover:bg-black/60 border-white/[0.12]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2 text-[11px] text-stone-400 tabular-nums">
                              <span className="font-semibold text-white">{item.publisher}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.dateLabel}</span>
                            </div>
                            <div className="text-xs font-bold text-white line-clamp-1 leading-snug">
                              {item.title}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {readerArticle && (
        <NewsArticleReaderModal
          item={readerArticle}
          relatedItems={articles}
          onClose={() => setReaderArticle(null)}
          onSelectRelated={next => setReaderArticle(next)}
          onOpenTitleDetails={item => {
            const tmdbId = item.titleMatch?.tmdbId || item.tmdbId;
            const mediaType = item.titleMatch?.mediaType || item.mediaType || 'movie';
            if (tmdbId) {
              navigate(`/details/${mediaType}/tmdb-${mediaType}-${tmdbId}`);
            } else if (item.eventId) {
              navigate(`/?eventId=${encodeURIComponent(item.eventId)}&focusEventHub=1#home-event-hub`);
            }
          }}
          onOpenEventHub={eventId =>
            navigate(`/?eventId=${encodeURIComponent(eventId)}&focusEventHub=1#home-event-hub`)
          }
        />
      )}
    </section>
  );
};
