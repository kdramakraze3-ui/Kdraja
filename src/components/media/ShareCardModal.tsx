import React, { useState } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  Download,
  Sparkles,
  Star,
  Film,
  Tv
} from 'lucide-react';
import { MediaImage } from '../common/MediaImage.js';
import { PosterGlowFrame } from '../common/PosterGlowFrame.js';

interface ShareCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  mediaType: 'movie' | 'tv';
  year?: number;
  posterUrl: string;
  backdropUrl?: string;
  overview?: string;
  voteAverage?: number;
  userRating?: number;
  genres?: string[];
  quote?: string;
  quoteCharacter?: string;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  isOpen,
  onClose,
  title,
  mediaType,
  year,
  posterUrl,
  backdropUrl,
  overview,
  voteAverage = 0,
  userRating,
  genres = [],
  quote,
  quoteCharacter
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const score = userRating ? userRating : voteAverage;
  const quotePart = quote
    ? ` "${quote}"${quoteCharacter ? ` — ${quoteCharacter}` : ''}`
    : '';
  const shareText = `Watching "${title}" (${year || ''}) on Pineapple Stream Companion!${quotePart} Rated ${score.toFixed(1)}/10. #Pineapple #Streaming #${mediaType === 'tv' ? 'TVSeries' : 'Cinema'}`;

  const handleCopyText = () => {
    navigator.clipboard.writeText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareTwitter = () => {
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg bg-[#09130d] border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 px-6 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-bold font-display text-white">Aesthetic Share Card</h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* The Card Render (Exportable/Shareable Design) */}
        <div className="p-6 flex flex-col items-center">
          <div
            id="pineapple-share-card"
            className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-gradient-to-br from-zinc-900 to-black flex flex-col justify-between p-5 text-white"
          >
            {/* Ambient Backdrop */}
            {backdropUrl && (
              <div className="absolute inset-0 z-0">
                <MediaImage
                  src={backdropUrl}
                  alt={title}
                  aspectRatio="backdrop"
                  mediaType={mediaType}
                  title={title}
                  className="w-full h-full object-cover opacity-35 filter blur-[1px]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-black/30" />
              </div>
            )}

            {/* Top Bar on Card */}
            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">🍍</span>
                <span className="font-display font-extrabold tracking-wide text-xs uppercase text-amber-400">
                  Pineapple Stream
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/10 backdrop-blur-md border border-white/15 uppercase">
                {mediaType}
              </span>
            </div>

            {/* Middle Main Content */}
            <div className="relative z-10 flex items-center gap-4 my-auto">
              <PosterGlowFrame
                src={posterUrl}
                fallbackSrc={backdropUrl}
                className="w-20 sm:w-24 aspect-[2/3] rounded-xl overflow-hidden shrink-0"
              >
                <MediaImage
                  src={posterUrl}
                  alt={title}
                  aspectRatio="poster"
                  mediaType={mediaType}
                  title={title}
                  className="w-full h-full object-cover"
                />
              </PosterGlowFrame>

              <div className="min-w-0 flex-1">
                <h3 className="text-lg sm:text-xl font-black font-display text-white leading-tight drop-shadow-md truncate">
                  {title}
                </h3>
                <div className="flex items-center gap-2 mt-1 text-xs text-zinc-300">
                  {year && <span className="font-mono">{year}</span>}
                  {genres.length > 0 && (
                    <>
                      <span>•</span>
                      <span className="truncate max-w-[160px]">{genres.slice(0, 2).join(', ')}</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 mt-3">
                  <div className="px-2.5 py-1 rounded-lg bg-amber-400 text-black font-black text-xs font-display flex items-center gap-1 shadow-lg">
                    <Star className="w-3 h-3 fill-black" />
                    <span>{score.toFixed(1)}</span>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/20">
                    Verified Companion
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Footer Quote */}
            <div className="relative z-10 flex items-center justify-between gap-3 pt-2 border-t border-white/10 text-[10px] text-zinc-300">
              <span className="italic truncate max-w-[300px]">
                {quote
                  ? `“${quote}”${quoteCharacter ? ` — ${quoteCharacter}` : ''}`
                  : `"${overview ? overview.slice(0, 80) + '...' : 'Tracked on personal media hub'}"`}
              </span>
              <span className="font-mono font-semibold text-amber-400/90 shrink-0">
                Pineapple
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="p-4 px-6 border-t border-white/5 bg-black/40 flex flex-col sm:flex-row items-center gap-3">
          <button
            type="button"
            onClick={handleCopyText}
            className="w-full sm:flex-1 py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-semibold text-xs flex items-center justify-center gap-2 border border-white/10 transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied Share Snippet!' : 'Copy Share Snippet'}
          </button>

          <button
            type="button"
            onClick={handleShareTwitter}
            className="w-full sm:flex-1 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-lg"
          >
            <Share2 className="w-4 h-4" />
            Share to X (Twitter)
          </button>
        </div>
      </div>
    </div>
  );
};
