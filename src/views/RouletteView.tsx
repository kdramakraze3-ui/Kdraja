import React, { useState, useEffect, useRef } from 'react';
import { Dices, Play, Sparkles, RefreshCw, Trophy, ArrowLeft, Clock, Layers } from 'lucide-react';
import { NormalizedMediaStub } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { useRouter } from '../router/index.js';
import { RouletteWinnerRevealModal } from '../components/common/RouletteWinnerRevealModal.js';

const JIFF_BEAL_AUDIO_SRC = '/assets/aistudio/jeff_beal_monk_theme_14d4fdba.mp3';

export const RouletteView: React.FC = () => {
  const { navigate, goBack } = useRouter();
  const [items, setItems] = useState<NormalizedMediaStub[]>([]);
  const [isSpinning, setIsSpinning] = useState(false);
  const [isFanned, setIsFanned] = useState(false);
  const [winner, setWinner] = useState<NormalizedMediaStub | null>(null);
  const [winnerKey, setWinnerKey] = useState(0);
  const [showRevealModal, setShowRevealModal] = useState(false);
  const [rotationDegrees, setRotationDegrees] = useState(0);
  const [loading, setLoading] = useState(true);
  const [secondsRemaining, setSecondsRemaining] = useState(20);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const spinTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    const audio = new Audio(JIFF_BEAL_AUDIO_SRC);
    audio.preload = 'auto';
    audio.loop = true;
    audio.volume = 0.9;
    audioRef.current = audio;

    Promise.all([
      api.getTrending('all', 'week', 1).catch(() => []),
      api.getXperienceCatalogItems('movie', 'trending', { skip: 0 }).catch(() => ({ items: [] }))
    ]).then(([trendingRes, xpRes]) => {
      const xpItems = xpRes?.items || [];
      const combined = [...xpItems, ...(trendingRes || [])].filter(
        (m: NormalizedMediaStub) => (m.posterUrl || m.backdropUrl) && m.title
      );
      const unique = Array.from(new Map(combined.map(item => [item.id, item])).values());
      if (unique.length > 0) {
        const pool = unique.slice(0, 12);
        setItems(pool);
        setWinner(pool[0]);
      }
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });

    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      if (countdownIntervalRef.current) window.clearInterval(countdownIntervalRef.current);
    };
  }, []);

  const handleSpin = () => {
    if (isSpinning || items.length === 0) return;
    setIsSpinning(true);
    setIsFanned(false);
    setWinner(null);
    setWinnerKey(prev => prev + 1);
    setShowRevealModal(false);
    setSecondsRemaining(20);

    const audio = audioRef.current;
    if (audio) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }

    const totalSlices = items.length;
    const sliceAngle = 360 / totalSlices;

    const winningIdx = Math.floor(Math.random() * totalSlices);
    const extraSpins = 360 * (12 + Math.floor(Math.random() * 4));
    const targetSliceAngle = winningIdx * sliceAngle;
    const totalRotation = rotationDegrees + extraSpins + (360 - (rotationDegrees % 360)) + (360 - targetSliceAngle) + (sliceAngle / 2);

    setRotationDegrees(totalRotation);

    const durationMs = 20000;

    if (countdownIntervalRef.current) window.clearInterval(countdownIntervalRef.current);
    const startTimestamp = Date.now();
    countdownIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startTimestamp;
      const rem = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
      setSecondsRemaining(rem);
    }, 1000);

    spinTimerRef.current = window.setTimeout(() => {
      if (countdownIntervalRef.current) window.clearInterval(countdownIntervalRef.current);
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      setWinner(items[winningIdx]);
      setWinnerKey(prev => prev + 1);
      setIsSpinning(false);
      setShowRevealModal(true);
    }, durationMs);
  };

  const handleWatchWinner = () => {
    if (!winner) return;
    navigate(`/details/${winner.mediaType || 'movie'}/${encodeURIComponent(winner.id)}`);
  };

  if (loading) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center gap-4 text-stone-400">
        <div className="w-12 h-12 rounded-full border-4 border-amber-400/20 border-t-amber-400 animate-spin" />
        <span className="text-sm font-mono tracking-wider uppercase text-amber-300">Loading 3D Deck &amp; Roulette...</span>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center gap-4 text-center px-4">
        <Dices className="w-16 h-16 text-amber-400 animate-bounce" />
        <h2 className="text-xl font-bold text-white">No Trending Titles Available</h2>
        <button
          type="button"
          onClick={() => goBack('/')}
          className="px-5 py-2.5 rounded-xl bg-amber-400 text-zinc-950 font-bold text-xs uppercase tracking-wider"
        >
          Return Home
        </button>
      </div>
    );
  }

  const currentActiveItem = winner || items[0];
  const sliceAngle = 360 / items.length;

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#05060a] text-zinc-100 flex flex-col items-center justify-between p-4 sm:p-8 relative overflow-hidden">
      {/* Background Cinematic Glows & Particles */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-gradient-to-tr from-amber-500/15 via-yellow-500/10 to-purple-600/10 rounded-full blur-[180px] pointer-events-none animate-pulse" />
      <div className="absolute bottom-10 right-10 w-[600px] h-[600px] bg-sky-500/10 rounded-full blur-[150px] pointer-events-none" />

      {/* Winner Modal Overlay with Pull-Down Card Pop-out Reveal Animation */}
      <RouletteWinnerRevealModal
        winner={winner}
        isOpen={showRevealModal}
        onClose={() => setShowRevealModal(false)}
        onWatch={handleWatchWinner}
        onSpinAgain={() => {
          setShowRevealModal(false);
          handleSpin();
        }}
      />

      {/* Top Bar */}
      <div className="w-full max-w-7xl flex items-center justify-between gap-4 z-20">
        <button
          type="button"
          onClick={() => goBack('/')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-stone-200 hover:text-white flex items-center gap-2 text-xs font-bold transition-colors cursor-pointer shadow-lg"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-300 p-0.5 shadow-[0_0_20px_rgba(245,184,0,0.5)] flex items-center justify-center">
            <div className="w-full h-full rounded-[14px] bg-zinc-950 flex items-center justify-center text-amber-300">
              <Dices className="w-5 h-5 animate-pulse" />
            </div>
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black font-display tracking-tight bg-gradient-to-r from-white via-amber-100 to-amber-300 bg-clip-text text-transparent">
              3D Deck &amp; Cinematic Roulette
            </h1>
            <p className="text-[11px] font-mono text-amber-400/90 font-semibold">Pull-out deck fan &amp; wheel</p>
          </div>
        </div>

        <div className="hidden sm:block w-24" />
      </div>

      {/* Center Stage: 3D Deck Fan / Spinning Wheel & Winner Showcase */}
      <div className="flex-1 w-full max-w-7xl flex flex-col lg:flex-row items-center justify-center gap-12 py-6 z-10">
        {/* Left Intro / Quick Actions */}
        <div className="max-w-sm space-y-5 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-mono font-bold uppercase tracking-widest shadow-inner">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            <span>3D Pull-Out Deck</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-black font-display text-white tracking-tight leading-tight">
            Fan the Deck. <span className="text-amber-400">Spin Fate.</span>
          </h2>
          <p className="text-xs sm:text-sm text-stone-300 leading-relaxed font-medium">
            Explore posters as a stacked 3D deck, fan them outward across the table, or start the 20-second cinematic roulette wheel.
          </p>

          <div className="flex flex-wrap gap-2 justify-center lg:justify-start">
            <button
              type="button"
              onClick={() => setIsFanned(prev => !prev)}
              disabled={isSpinning}
              className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer inline-flex items-center gap-2 shadow-md active:scale-95"
            >
              <Layers className="w-4 h-4 text-amber-400" />
              <span>{isFanned ? 'Stack Deck' : 'Fan Out Deck (3D)'}</span>
            </button>
          </div>

          {isSpinning && (
            <div className="flex items-center justify-center lg:justify-start gap-2.5 py-2.5 px-4 rounded-2xl bg-amber-400/20 border border-amber-400/50 text-amber-200 font-mono text-xs font-bold shadow-[0_0_20px_rgba(245,184,0,0.3)] animate-pulse">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>Spinning &amp; loading pick: {secondsRemaining}s remaining</span>
            </div>
          )}

          <div className="pt-2 flex flex-col gap-3">
            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning}
              className="w-full min-h-[50px] px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-black text-xs uppercase tracking-wider transition-transform cursor-pointer disabled:opacity-50 shadow-[0_10px_30px_rgba(245,184,0,0.5)] active:scale-95"
            >
              {isSpinning ? `Spinning (${secondsRemaining}s)...` : 'Start 20s Roulette Spin'}
            </button>
          </div>
        </div>

        {/* Center Stage: 3D Stacked Deck / Fan or Spinning Wheel */}
        <div className="relative w-[380px] h-[380px] sm:w-[480px] sm:h-[480px] flex items-center justify-center shrink-0 [perspective:1200px]">
          {isFanned && !isSpinning ? (
            /* 3D Fanned Deck View across table */
            <div className="absolute inset-0 flex items-center justify-center [transform-style:preserve-3d]">
              {items.map((item, idx) => {
                const total = items.length;
                const angle = ((idx - total / 2) / total) * 65; // spread fan angle
                const xOffset = (idx - total / 2) * 26;
                const zOffset = Math.sin((idx / total) * Math.PI) * 80;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setWinner(item);
                      setShowRevealModal(true);
                    }}
                    style={{
                      transform: `translateX(${xOffset}px) translateY(${Math.abs(angle) * 0.8}px) translateZ(${zOffset}px) rotateZ(${angle}deg)`,
                      transition: 'all 500ms cubic-bezier(0.16, 1, 0.3, 1)',
                      zIndex: idx
                    }}
                    className="absolute w-32 h-48 sm:w-36 sm:h-52 rounded-xl overflow-hidden border-2 border-amber-400/70 shadow-[0_20px_50px_rgba(0,0,0,0.9)] bg-zinc-950 cursor-pointer group hover:scale-110 hover:z-50 hover:border-white transition-all"
                  >
                    <MediaImage
                      src={item.posterUrl || item.backdropUrl}
                      fallbackSrc={item.backdropUrl}
                      alt={item.title}
                      aspectRatio="poster"
                      mediaType={item.mediaType === 'tv' ? 'tv' : 'movie'}
                      mediaId={item.id}
                      title={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2">
                      <span className="text-[10px] font-bold text-white truncate">{item.title}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Spinning Wheel View (or stacked deck preview when idle) */
            <div className="relative w-full h-full flex items-center justify-center">
              {/* Top Golden Arrow Pointer Indicator */}
              <div className="absolute -top-5 left-1/2 -translate-x-1/2 z-35 w-10 h-14 flex flex-col items-center filter drop-shadow-[0_6px_20px_rgba(245,184,0,0.9)]">
                <div className="w-0 h-0 border-l-[16px] border-l-transparent border-r-[16px] border-r-transparent border-t-[26px] border-t-amber-400" />
                <div className="w-2.5 h-5 bg-gradient-to-b from-amber-300 to-amber-500 -mt-1 rounded-full shadow-md" />
              </div>

              {/* Outer Neon Gold Glowing Bezel */}
              <div className="absolute inset-0 rounded-full border-[12px] border-[#131520] bg-gradient-to-br from-zinc-900 via-zinc-950 to-black shadow-[0_0_100px_rgba(0,0,0,0.98),inset_0_0_50px_rgba(245,184,0,0.35),0_0_30px_rgba(245,184,0,0.25)] flex items-center justify-center overflow-hidden">
                {/* Rotating Wheel */}
                <div
                  className="absolute inset-2 rounded-full overflow-hidden transition-all duration-[20000ms]"
                  style={{
                    transform: `rotate(${rotationDegrees}deg)`,
                    transitionTimingFunction: 'cubic-bezier(0.05, 0.95, 0.05, 1)'
                  }}
                >
                  <svg className="w-full h-full" viewBox="0 0 400 400">
                    <defs>
                      <radialGradient id="hubGrad" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#1e2235" />
                        <stop offset="100%" stopColor="#090a10" />
                      </radialGradient>
                      {items.map((item, idx) => {
                        const angle = idx * sliceAngle;
                        const nextAngle = (idx + 1) * sliceAngle;
                        const rad = (angle - 90) * (Math.PI / 180);
                        const nextRad = (nextAngle - 90) * (Math.PI / 180);
                        const x1 = 200 + 190 * Math.cos(rad);
                        const y1 = 200 + 190 * Math.sin(rad);
                        const x2 = 200 + 190 * Math.cos(nextRad);
                        const y2 = 200 + 190 * Math.sin(nextRad);
                        const largeArc = sliceAngle > 180 ? 1 : 0;
                        const pathData = `M 200 200 L ${x1} ${y1} A 190 190 0 ${largeArc} 1 ${x2} ${y2} Z`;
                        return (
                          <clipPath key={`clip-${idx}`} id={`slice-clip-${idx}`}>
                            <path d={pathData} />
                          </clipPath>
                        );
                      })}
                    </defs>
                    <circle cx="200" cy="200" r="190" fill="url(#hubGrad)" stroke="#f5b800" strokeWidth="5" opacity="0.95" />

                    {items.map((item, idx) => {
                      const angle = idx * sliceAngle;
                      const nextAngle = (idx + 1) * sliceAngle;
                      const rad = (angle - 90) * (Math.PI / 180);
                      const nextRad = (nextAngle - 90) * (Math.PI / 180);

                      const x1 = 200 + 190 * Math.cos(rad);
                      const y1 = 200 + 190 * Math.sin(rad);
                      const x2 = 200 + 190 * Math.cos(nextRad);
                      const y2 = 200 + 190 * Math.sin(nextRad);

                      const largeArc = sliceAngle > 180 ? 1 : 0;
                      const pathData = `M 200 200 L ${x1} ${y1} A 190 190 0 ${largeArc} 1 ${x2} ${y2} Z`;

                      const strokeColor = winner?.id === item.id && !isSpinning ? '#fcf003' : 'rgba(245,184,0,0.45)';

                      const midAngle = angle + sliceAngle / 2;
                      const midRad = (midAngle - 90) * (Math.PI / 180);
                      const textX = 200 + 135 * Math.cos(midRad);
                      const textY = 200 + 135 * Math.sin(midRad);

                      return (
                        <g key={item.id}>
                          {/* Full Sector Custom Poster Image Fill using SVG clipPath */}
                          {(item.posterUrl || item.backdropUrl) && (
                            <g clipPath={`url(#slice-clip-${idx})`}>
                              <image
                                href={item.posterUrl || item.backdropUrl}
                                x="0"
                                y="0"
                                width="400"
                                height="400"
                                preserveAspectRatio="xMidYMid slice"
                                className="opacity-95"
                              />
                              <path d={pathData} fill="rgba(0,0,0,0.3)" />
                            </g>
                          )}
                          <path
                            d={pathData}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth={winner?.id === item.id && !isSpinning ? '5' : '2.5'}
                          />
                          <text
                            x={textX}
                            y={textY}
                            fill="#ffffff"
                            fontSize="9.5"
                            fontWeight="black"
                            fontFamily="sans-serif"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            transform={`rotate(${midAngle + 90}, ${textX}, ${textY})`}
                            className="pointer-events-none select-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.98)]"
                          >
                            {item.title.length > 12 ? item.title.slice(0, 10) + '…' : item.title}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Center Hub Button */}
                <div className="absolute z-30 w-32 h-32 rounded-full bg-gradient-to-tr from-amber-500 via-yellow-400 to-amber-300 p-1.5 shadow-[0_0_50px_rgba(245,184,0,0.85)] flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleSpin}
                    disabled={isSpinning}
                    className="w-full h-full rounded-full bg-zinc-950 hover:bg-zinc-900 text-amber-300 hover:text-amber-200 flex flex-col items-center justify-center gap-1 font-display font-black tracking-wider uppercase text-xs cursor-pointer disabled:opacity-80 transition-transform active:scale-95 shadow-inner border border-amber-400/40"
                  >
                    <Sparkles className={`w-7 h-7 text-amber-400 ${isSpinning ? 'animate-spin' : ''}`} />
                    <span className="text-sm font-black">{isSpinning ? `${secondsRemaining}s` : 'SPIN'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Winner / Active Selection Showcase Card with Pop-out Animation */}
        <div key={winnerKey} className="flex-1 max-w-sm w-full bg-[#11131d]/95 border-2 border-amber-400/40 rounded-3xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.9)] space-y-5 backdrop-blur-2xl relative overflow-hidden animate-card-pop">
          <div className="absolute top-0 right-0 w-56 h-56 bg-amber-400/15 rounded-full blur-3xl pointer-events-none" />

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Trophy className={`w-5 h-5 ${winner && !isSpinning ? 'text-amber-400 animate-bounce' : 'text-stone-500'}`} />
              <span className="text-xs font-mono font-bold tracking-widest uppercase text-amber-300/90">
                {isSpinning ? `Spinning & loading pick (${secondsRemaining}s)...` : winner ? 'Your Pick' : 'Ready to Spin'}
              </span>
            </div>
            {winner && !isSpinning && (
              <button
                type="button"
                onClick={() => setShowRevealModal(true)}
                className="px-3 py-1 rounded-full bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-zinc-950 text-[11px] font-mono font-black shadow-md tracking-wider cursor-pointer transition-transform active:scale-95"
              >
                POP OUT ↗
              </button>
            )}
          </div>

          <div className="flex items-start gap-4">
            <div className="w-28 h-40 rounded-2xl overflow-hidden border-2 border-amber-400/50 shadow-[0_10px_30px_rgba(245,184,0,0.3)] shrink-0 bg-zinc-950">
              <MediaImage
                src={currentActiveItem?.posterUrl || currentActiveItem?.backdropUrl}
                fallbackSrc={currentActiveItem?.backdropUrl}
                alt={currentActiveItem?.title}
                aspectRatio="poster"
                mediaType={currentActiveItem?.mediaType === 'tv' ? 'tv' : 'movie'}
                mediaId={currentActiveItem?.id}
                title={currentActiveItem?.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <h2 className="text-lg font-black font-display bg-gradient-to-r from-white via-amber-100 to-amber-300 bg-clip-text text-transparent line-clamp-2">
                {currentActiveItem?.title}
              </h2>
              <div className="flex items-center gap-2 text-xs font-mono text-amber-400 font-semibold">
                <span>{currentActiveItem?.year || '2026'}</span>
                <span>•</span>
                <span className="capitalize">{currentActiveItem?.mediaType === 'tv' ? 'Series' : 'Movie'}</span>
                {currentActiveItem?.voteAverage ? (
                  <>
                    <span>•</span>
                    <span className="text-emerald-400 font-bold">★ {currentActiveItem.voteAverage.toFixed(1)}</span>
                  </>
                ) : null}
              </div>
              <p className="text-xs text-stone-300 line-clamp-3 leading-relaxed">
                {isSpinning
                  ? 'The roulette wheel is spinning and loading your suspenseful masterwork pick...'
                  : currentActiveItem?.overview || 'A thrilling trending masterwork selected by the cinematic roulette wheel.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-2">
            {winner && !isSpinning && (
              <button
                type="button"
                onClick={handleWatchWinner}
                className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-black text-xs uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-2 shadow-[0_8px_25px_rgba(245,184,0,0.45)] active:scale-[0.98]"
              >
                <Play className="w-4 h-4 fill-current text-zinc-950" />
                <span>Watch Now</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning}
              className="w-full min-h-[42px] px-4 py-2.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSpinning ? 'animate-spin text-amber-400' : ''}`} />
              <span>{isSpinning ? `Spinning (${secondsRemaining}s)...` : 'Spin Again (20s)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RouletteView;
