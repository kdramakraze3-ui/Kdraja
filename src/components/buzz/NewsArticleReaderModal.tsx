import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  Copy,
  Eye,
  Film,
  Flame,
  MessageSquare,
  Play,
  ThumbsUp,
  Tv,
  Type,
  User,
  X
} from 'lucide-react';
import { api } from '../../services/api.js';
import {
  NewsHubArticleContent,
  NewsHubItem
} from '../../types/index.js';

interface NewsArticleReaderModalProps {
  item: NewsHubItem;
  relatedItems?: NewsHubItem[];
  onClose: () => void;
  onSelectRelated?: (item: NewsHubItem) => void;
  onOpenTitleDetails?: (item: NewsHubItem) => void;
  onOpenEventHub?: (eventId: string) => void;
}

type FontScale = 'sm' | 'md' | 'lg';

function formatRelativeTime(isoString?: string): string {
  if (!isoString) return 'recently';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return 'recently';
  const diffMs = Date.now() - ts;
  if (diffMs < 60 * 1000) return 'just now';
  const mins = Math.floor(diffMs / (60 * 1000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function isSafeYouTubeEmbed(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.youtube.com' || parsed.hostname === 'www.youtube-nocookie.com') &&
      parsed.pathname.startsWith('/embed/')
    );
  } catch {
    return false;
  }
}

export const NewsArticleReaderModal: React.FC<NewsArticleReaderModalProps> = ({
  item,
  relatedItems = [],
  onClose,
  onSelectRelated,
  onOpenTitleDetails,
  onOpenEventHub
}) => {
  const [article, setArticle] = useState<NewsHubArticleContent | null>(null);
  const [isLoadingBody, setIsLoadingBody] = useState<boolean>(true);
  const [fontScale, setFontScale] = useState<FontScale>('md');
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [heroFailed, setHeroFailed] = useState<boolean>(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Lock body scroll and support Escape to close
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Fetch full in-app article body whenever active item changes
  useEffect(() => {
    let active = true;
    setArticle(null);
    setIsLoadingBody(true);
    setHeroFailed(false);
    setScrollProgress(0);
    setCopiedLink(false);

    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }

    api
      .getNewsHubArticle(item.id)
      .then(data => {
        if (active) setArticle(data);
      })
      .catch(() => {
        if (active) setArticle(null);
      })
      .finally(() => {
        if (active) setIsLoadingBody(false);
      });

    return () => {
      active = false;
    };
  }, [item.id]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) {
      setScrollProgress(100);
      return;
    }
    setScrollProgress(Math.min(100, Math.max(0, Math.round((el.scrollTop / maxScroll) * 100))));
  };

  const handleCopyLink = async () => {
    const urlToCopy = article?.canonicalUrl || item.articleUrl;
    if (!urlToCopy) return;
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const cycleFontScale = () => {
    setFontScale(prev => (prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm'));
  };

  const bodyTextClass =
    fontScale === 'sm'
      ? 'text-[14px] leading-[1.72]'
      : fontScale === 'lg'
      ? 'text-[17.5px] leading-[1.82]'
      : 'text-[15.5px] leading-[1.78]';

  const displayImage = article?.imageUrl || item.imageUrl;
  const displayAuthor = article?.author || item.author;
  const displayReadTime = article?.readTime || item.readTime;
  const safeVideoUrl = isSafeYouTubeEmbed(article?.videoEmbedUrl || item.videoEmbedUrl)
    ? (article?.videoEmbedUrl || item.videoEmbedUrl)
    : undefined;

  const blocks = useMemo(() => {
    if (article?.blocks && article.blocks.length > 0) return article.blocks;
    if (item?.rssBlocks && item.rssBlocks.length > 0) return item.rssBlocks;
    return [{ type: 'paragraph' as const, text: item?.summary || item?.title || 'Story details loaded.' }];
  }, [article, item?.rssBlocks, item?.summary, item?.title]);

  const filteredRelated = useMemo(() => {
    if (!relatedItems.length || !item) return [];
    return relatedItems.filter(r => r.id !== item.id).slice(0, 3);
  }, [relatedItems, item]);

  const modeLabel =
    article?.extractionMode === 'reddit'
      ? 'In-App Discussion'
      : article?.extractionMode === 'full'
      ? 'Full Article'
      : article?.extractionMode === 'rss'
      ? 'Full Feed Story'
      : item?.audioUrl
      ? 'In-App Podcast'
      : safeVideoUrl
      ? 'In-App Video'
      : 'Story Brief';

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item?.title || 'Article reader'}
      className="fixed inset-0 z-[100] bg-black/88 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 md:p-6 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[92vh] max-w-3xl bg-[#090b10] sm:border sm:border-white/15 sm:rounded-2xl overflow-hidden shadow-2xl flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Sticky Reader Top Bar */}
        <div className="relative shrink-0 bg-[#0d1018] border-b border-white/10">
          <div className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-xs text-stone-400 tabular-nums">
              {safeVideoUrl ? (
                <Play className="w-3.5 h-3.5 text-[#f5b800] shrink-0 fill-current" />
              ) : (
                <BookOpen className="w-3.5 h-3.5 text-[#f5b800] shrink-0" />
              )}
              <span
                className="font-bold uppercase tracking-wider truncate"
                style={{ color: item.accentColor || '#f5b800' }}
              >
                {item.publisher}
              </span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline truncate text-stone-300">{modeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">{displayReadTime}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={cycleFontScale}
                title="Adjust reading text size"
                aria-label="Adjust reading text size"
                className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-stone-200 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Type className="w-3.5 h-3.5 text-[#f5b800]" />
                <span className="uppercase">{fontScale}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                title="Copy story reference link"
                aria-label="Copy story reference link"
                className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-stone-200 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="hidden sm:inline text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-stone-300" />
                    <span className="hidden sm:inline">Copy Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close reader"
                className="w-8 h-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.18] flex items-center justify-center text-stone-200 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Reading Progress Bar */}
          <div className="h-[2px] w-full bg-white/[0.06]">
            <div
              className="h-full bg-[#f5b800] transition-[width] duration-150 ease-out"
              style={{ width: `${scrollProgress}%` }}
            />
          </div>
        </div>

        {/* Scrollable Editorial Article Content */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto overscroll-contain"
        >
          {/* Embedded Video OR Hero Cover */}
          {safeVideoUrl ? (
            <div className="aspect-video w-full bg-black border-b border-white/10">
              <iframe
                src={safeVideoUrl}
                title={item.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          ) : displayImage && !heroFailed ? (
            <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full overflow-hidden bg-black border-b border-white/10">
              <img
                src={displayImage}
                alt={item.title}
                referrerPolicy="no-referrer"
                onError={() => setHeroFailed(true)}
                className="w-full h-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#090b10] via-transparent to-black/20 pointer-events-none"
              />
            </div>
          ) : null}

          <div className="px-5 sm:px-8 py-6 sm:py-8 space-y-6 max-w-2xl mx-auto">
            {item?.audioUrl && (
              <div className="p-4 rounded-xl bg-sky-950/30 border border-sky-400/30 space-y-2">
                <div className="flex items-center justify-between text-xs text-sky-300 font-semibold">
                  <span>In-App Podcast Episode</span>
                  {item.videoDuration && <span className="font-mono text-stone-300">{item.videoDuration}</span>}
                </div>
                <audio controls preload="none" src={item.audioUrl} className="w-full h-10" />
              </div>
            )}
            {/* Article Meta Header */}
            <header className="space-y-3.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-400 tabular-nums">
                <span className="font-semibold text-stone-200">{item.category}</span>
                <span aria-hidden="true">·</span>
                <span>{item.dateLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeTime(item.publishedAt)}</span>
                {item.engagement?.views && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-stone-300">
                      <Eye className="w-3.5 h-3.5 text-stone-500" />
                      {item.engagement.views}
                    </span>
                  </>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-white leading-tight text-balance">
                {item.title}
              </h1>

              {article?.subtitle && (
                <p className="text-sm sm:text-base text-stone-300 leading-relaxed font-medium">
                  {article.subtitle}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-stone-400 border-b border-white/10 pb-4">
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#f5b800]" />
                  <span className="text-stone-200 font-semibold">
                    {displayAuthor || item.publisher}
                  </span>
                </span>
                <span className="text-stone-500">via {item.publisher}</span>
                {item.communitySource && (
                  <span className="text-purple-300 font-mono">{item.communitySource}</span>
                )}
              </div>
            </header>

            {/* Community Speculation Notice */}
            {item.isSpeculation && (
              <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/30 text-xs text-purple-200 leading-relaxed">
                <strong className="text-purple-100">Community Discussion Notice:</strong> This thread features fan theories and predictions from{' '}
                {item.communitySource || 'community discussions'} rather than confirmed studio canon.
              </div>
            )}

            {/* Connected Pineapple+ Title Card */}
            {item.titleMatch && onOpenTitleDetails && (
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {item.titleMatch.mediaType === 'tv' ? (
                    <Tv className="w-4 h-4 text-sky-400 shrink-0" />
                  ) : (
                    <Film className="w-4 h-4 text-[#f5b800] shrink-0" />
                  )}
                  <div className="text-xs min-w-0">
                    <div className="text-stone-400">Connected in Pineapple+</div>
                    <div className="font-bold text-sm text-white truncate">
                      {item.titleMatch.title}
                      {item.titleMatch.year ? ` (${item.titleMatch.year})` : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTitleDetails(item);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f5b800] hover:bg-amber-300 text-zinc-950 text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  <span>Open Title</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Loading State for Full Body */}
            {isLoadingBody && (
              <div className="space-y-3 py-1">
                <div className="flex items-center gap-2 text-xs text-amber-300/90 font-medium">
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-amber-400/25 border-t-amber-400 animate-spin" />
                  <span>Loading full article in reader mode...</span>
                </div>
                <p className={`text-stone-300 ${bodyTextClass}`}>{item.summary}</p>
                <div className="space-y-2.5 pt-2 animate-pulse">
                  <div className="h-3.5 bg-white/[0.06] rounded w-full" />
                  <div className="h-3.5 bg-white/[0.06] rounded w-11/12" />
                  <div className="h-3.5 bg-white/[0.06] rounded w-4/5" />
                </div>
              </div>
            )}

            {/* Full Structured Editorial Body */}
            {!isLoadingBody && (
              <div className="space-y-4">
                {blocks.map((block, idx) => {
                  if (block.type === 'heading' && block.text) {
                    return (
                      <h2
                        key={idx}
                        className="text-lg sm:text-xl font-bold font-display text-white pt-3 tracking-tight leading-snug"
                      >
                        {block.text}
                      </h2>
                    );
                  }
                  if (block.type === 'quote' && block.text) {
                    return (
                      <blockquote
                        key={idx}
                        className="border-l-2 border-[#f5b800] pl-4 py-1 my-2 text-stone-200 italic bg-white/[0.025] rounded-r-xl pr-4"
                      >
                        <p className={bodyTextClass}>{block.text}</p>
                      </blockquote>
                    );
                  }
                  if (block.type === 'list' && block.items && block.items.length > 0) {
                    return (
                      <ul
                        key={idx}
                        className={`list-disc pl-5 space-y-2 text-stone-200 ${bodyTextClass}`}
                      >
                        {block.items.map((li, liIdx) => (
                          <li key={liIdx}>{li}</li>
                        ))}
                      </ul>
                    );
                  }
                  if (block.text) {
                    return (
                      <p key={idx} className={`text-stone-200/95 ${bodyTextClass}`}>
                        {block.text}
                      </p>
                    );
                  }
                  return null;
                })}
              </div>
            )}

            {/* Reddit / Community Comments Section */}
            {!isLoadingBody && article?.comments && article.comments.length > 0 && (
              <section className="pt-6 border-t border-white/10 space-y-4">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-purple-400" />
                  <h2 className="text-base font-bold font-display text-white uppercase tracking-tight">
                    Top Community Discussion
                  </h2>
                  <span className="text-xs text-stone-400 tabular-nums">
                    · {article.comments.length} replies
                  </span>
                </div>

                <div className="space-y-3">
                  {article.comments.map((comment, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-white/[0.03] border border-white/10 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-stone-400 tabular-nums">
                        <span className="font-semibold text-purple-300">{comment.author}</span>
                        <div className="flex items-center gap-3">
                          {typeof comment.score === 'number' && (
                            <span className="inline-flex items-center gap-1 text-stone-300">
                              <ThumbsUp className="w-3 h-3 text-purple-400" />
                              {comment.score}
                            </span>
                          )}
                          {comment.createdAt && <span>{formatRelativeTime(comment.createdAt)}</span>}
                        </div>
                      </div>
                      <p className="text-xs sm:text-sm text-stone-200 leading-relaxed whitespace-pre-line">
                        {comment.body}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* In-App Event Hub Action */}
            {item.eventId && onOpenEventHub && (
              <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-stone-400">
                  Tracked in Event Hub:{' '}
                  <strong className="text-white">{item.eventTitle || 'Live Event'}</strong>
                  {item.eventCountdown ? ` · ${item.eventCountdown}` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEventHub(item.eventId!);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Open in Event Hub</span>
                </button>
              </div>
            )}

            {/* Continue Reading Related Stories In-App */}
            {filteredRelated.length > 0 && onSelectRelated && (
              <section className="pt-6 border-t border-white/10 space-y-3.5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
                  <Flame className="w-3.5 h-3.5 text-[#f5b800]" />
                  <span>More in News Hub</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {filteredRelated.map(rel => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onSelectRelated(rel)}
                      className="text-left rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 hover:border-amber-400/40 p-3.5 space-y-1.5 transition-colors cursor-pointer flex flex-col justify-between"
                    >
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold" style={{ color: rel.accentColor }}>
                          {rel.publisher}
                        </div>
                        <div className="text-xs font-bold text-white line-clamp-2 leading-snug">
                          {rel.title}
                        </div>
                      </div>
                      <div className="text-[11px] text-stone-400 pt-1">
                        {formatRelativeTime(rel.publishedAt)}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
