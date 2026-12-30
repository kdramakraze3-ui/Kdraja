import React, { useState, useEffect } from 'react';
import { X, Zap, Sparkles, Layers, Flame } from 'lucide-react';
import { api } from '../../services/api.js';

interface IdeaExploderModalProps {
  mediaId: string | number;
  mediaType: 'movie' | 'tv';
  title: string;
  isOpen: boolean;
  onClose: () => void;
}

interface IdeaExploderData {
  explosiveSynopsis: string;
  thematicPillars: Array<{ title: string; explanation: string }>;
  explosiveQuotes: Array<{ quote: string; speaker: string; explanation: string }>;
}

export function IdeaExploderModal({ mediaId, mediaType, title, isOpen, onClose }: IdeaExploderModalProps) {
  const [data, setData] = useState<IdeaExploderData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !mediaId) return;
    let isMounted = true;
    setLoading(true);
    setError(null);

    api.getIdeaExploder(mediaType, mediaId)
      .then(res => {
        if (!isMounted) return;
        if (res && res.explosiveSynopsis) {
          setData(res);
        } else {
          setError('Failed to generate explosive idea breakdown.');
        }
      })
      .catch(err => {
        if (!isMounted) return;
        setError(err?.message || 'Network error while exploding idea.');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, mediaId, mediaType]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xl animate-fade-in">
      <div 
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#131510] border border-amber-400/30 rounded-2xl shadow-2xl shadow-amber-950/50 flex flex-col no-scrollbar"
        onClick={e => e.stopPropagation()}
      >
        {/* Header Ambient Glow */}
        <div className="absolute top-0 left-0 right-0 h-40 bg-gradient-to-b from-amber-500/15 via-emerald-500/5 to-transparent pointer-events-none rounded-t-2xl" />

        {/* Modal Top Bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#131510]/95 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shadow-lg shadow-amber-950">
              <Zap className="w-5 h-5 fill-amber-400/20" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-md border border-amber-400/20">
                  AI Idea Exploder
                </span>
                <span className="text-xs text-zinc-400 font-mono">Visionary Breakdown</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold font-display text-white mt-0.5">
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content Body */}
        <div className="p-6 sm:p-8 space-y-8 relative z-10">
          {loading && (
            <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-amber-400/20 border-t-amber-400 animate-spin" />
                <div className="absolute inset-3 rounded-full bg-amber-400/10 flex items-center justify-center text-amber-400">
                  <Sparkles className="w-6 h-6 animate-pulse" />
                </div>
              </div>
              <div>
                <h3 className="text-base font-bold text-white font-display">Unpacking Core Narrative & Philosophy...</h3>
                <p className="text-xs text-zinc-400 mt-1">Synthesizing mind-expanding synopsis and thematic pillars.</p>
              </div>
            </div>
          )}

          {error && !loading && (
            <div className="p-6 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-center space-y-3">
              <p className="text-sm font-medium">{error}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  api.getIdeaExploder(mediaType, mediaId).then(res => {
                    if (res) setData(res);
                    else setError('Retry failed.');
                  }).catch(e => setError(e?.message)).finally(() => setLoading(false));
                }}
                className="px-4 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-bold transition-colors cursor-pointer"
              >
                Retry Generation
              </button>
            </div>
          )}

          {!loading && !error && data && (
            <>
              {/* Explosive Synopsis Section */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-amber-400">
                  <Flame className="w-4 h-4" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 font-mono">
                    Explosive Core Premise & Vision
                  </h3>
                </div>
                <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-[#1b1e16] to-[#151811] border border-amber-400/20 shadow-xl shadow-amber-950/30 relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-4 text-amber-400/10 pointer-events-none">
                    <Sparkles className="w-24 h-24" />
                  </div>
                  <p className="text-base sm:text-lg text-zinc-100 leading-relaxed font-medium italic relative z-10">
                    &ldquo;{data.explosiveSynopsis}&rdquo;
                  </p>
                </div>
              </div>

              {/* Thematic Pillars */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-emerald-400">
                  <Layers className="w-4 h-4" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 font-mono">
                    Thematic Mind-Bombs & Pillars
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {data.thematicPillars.map((pillar, idx) => (
                    <div 
                      key={idx}
                      className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-emerald-500/40 transition-all flex flex-col justify-between group"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest bg-emerald-500/10 px-2 py-0.5 rounded">
                            Pillar 0{idx + 1}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-white group-hover:text-emerald-300 transition-colors">
                          {pillar.title}
                        </h4>
                        <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                          {pillar.explanation}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#131510]/95 flex items-center justify-between text-xs text-zinc-500">
          <span>Pineapple Cinema AI Entertainment Intelligence</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
