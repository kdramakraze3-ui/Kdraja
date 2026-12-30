import React from 'react';
import { Play, RefreshCw, Trophy, X, Sparkles } from 'lucide-react';
import { NormalizedMediaStub } from '../../types/index.js';
import { MediaImage } from '../common/MediaImage.js';

interface RouletteWinnerRevealModalProps {
  winner: NormalizedMediaStub | null;
  isOpen: boolean;
  onClose: () => void;
  onWatch: () => void;
  onSpinAgain: () => void;
}

export const RouletteWinnerRevealModal: React.FC<RouletteWinnerRevealModalProps> = ({
  winner,
  isOpen,
  onClose,
  onWatch,
  onSpinAgain
}) => {
  if (!isOpen || !winner) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      {/* Ambient Glow */}
      <div className="absolute w-[500px] h-[500px] bg-amber-500/20 rounded-full blur-[140px] pointer-events-none" />

      {/* Pull-down / Pop-out Card Deck Reveal Container */}
      <div className="relative w-full max-w-lg bg-gradient-to-b from-[#181a26] via-[#11131d] to-[#0a0b10] border-2 border-amber-400/60 rounded-3xl p-6 sm:p-8 shadow-[0_25px_80px_rgba(0,0,0,0.95),0_0_50px_rgba(245,184,0,0.4)] space-y-6 animate-card-pop relative overflow-hidden">
        {/* Top Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-stone-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer z-20"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Badge */}
        <div className="flex items-center justify-center gap-2">
          <div className="w-8 h-8 rounded-full bg-amber-400/25 border border-amber-400/60 flex items-center justify-center text-amber-300 shadow-md">
            <Trophy className="w-4 h-4 animate-bounce" />
          </div>
          <span className="text-xs font-mono font-black tracking-[0.2em] uppercase text-amber-300">
            Destiny's Masterwork Pick
          </span>
        </div>

        {/* Main Pulled Card */}
        <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-black/50 border border-amber-400/30 shadow-inner">
          <div className="w-36 h-52 sm:w-40 sm:h-56 rounded-xl overflow-hidden border-2 border-amber-400/60 shadow-[0_15px_40px_rgba(245,184,0,0.4)] shrink-0 bg-zinc-900">
            <MediaImage
              src={winner.posterUrl || winner.backdropUrl}
              fallbackSrc={winner.backdropUrl}
              alt={winner.title}
              aspectRatio="poster"
              mediaType={winner.mediaType === 'tv' ? 'tv' : 'movie'}
              mediaId={winner.id}
              title={winner.title}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0 space-y-3 text-center sm:text-left">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/25 text-amber-300 text-[10px] font-mono font-bold uppercase">
              <Sparkles className="w-3 h-3" />
              <span>Rolled &amp; Pulled</span>
            </div>

            <h2 className="text-xl sm:text-2xl font-black font-display bg-gradient-to-r from-white via-amber-100 to-amber-300 bg-clip-text text-transparent leading-tight">
              {winner.title}
            </h2>

            <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-mono text-amber-400 font-semibold">
              <span>{winner.year || '2026'}</span>
              <span>•</span>
              <span className="capitalize">{winner.mediaType === 'tv' ? 'Series' : 'Movie'}</span>
              {winner.voteAverage ? (
                <>
                  <span>•</span>
                  <span className="text-emerald-400 font-bold">★ {winner.voteAverage.toFixed(1)}</span>
                </>
              ) : null}
            </div>

            <p className="text-xs text-stone-300 line-clamp-3 leading-relaxed">
              {winner.overview || 'A magnificent cinematic masterwork pulled straight from the trending roulette deck for your viewing pleasure.'}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onWatch}
            className="w-full sm:flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-black text-xs uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(245,184,0,0.5)] active:scale-[0.98]"
          >
            <Play className="w-4 h-4 fill-current text-zinc-950" />
            <span>Watch Now</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onSpinAgain();
            }}
            className="w-full sm:flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98]"
          >
            <RefreshCw className="w-4 h-4 text-amber-400" />
            <span>Spin Again (20s)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
