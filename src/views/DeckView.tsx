import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Layers, Sparkles, ArrowLeft, RefreshCw, Film, Tv, PlusCircle, Play, Info, Maximize2 } from 'lucide-react';
import { NormalizedMediaStub } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { useRouter } from '../router/index.js';

const JIFF_BEAL_AUDIO_SRC = '/assets/aistudio/jeff_beal_monk_theme_14d4fdba.mp3';

// Bingecat Trending Catalogs (custom Pictorium artwork)
const BINGECAT_TRENDING_MOVIE_CATALOG_ID = 'aicat_streamservice_10648454';
const BINGECAT_TRENDING_SERIES_CATALOG_ID = 'aicat_streamservice_10648455';

const INITIAL_DECK_LIMIT = 20;
const BATCH_SIZE = 20;

type DeckStage = 
  | 'spread'            // 1. Initial resting state: elegant dealer ribbon fan across table
  | 'gathering'         // 2. Smooth glide into neat center deck (4.5s)
  | 'shuffling_split'   // 3a. Cut/Split into two neat packets, left & right (2.3s)
  | 'shuffling_riffle'  // 3b. Centerpiece: progressive riffle interleaving (9.7s)
  | 'shuffling_bridge'  // 3c. Bridge arch cascade (3.0s)
  | 'shuffling_square'  // 3d. Push together & square deck flush (2.0s)
  | 'revealing'         // 4. Slide selected card out to the right (3.5s)
  | 'winner_settled';   // 5. Clean, organized ending at 25s: neat deck on left, winning card clear on right

export const DeckView: React.FC = () => {
  const { navigate, goBack } = useRouter();
  const [items, setItems] = useState<NormalizedMediaStub[]>([]);
  const [contentTypeFilter, setContentTypeFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const extraPoolRef = useRef<NormalizedMediaStub[]>([]);
  const currentSkipRef = useRef<number>(20);

  // Interaction Sequence: Ribbon Fan -> Gather -> Riffle Shuffle -> Clean Reveal & Presentation -> Idle (25s)
  const [stage, setStage] = useState<DeckStage>('spread');
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [previousWinnerId, setPreviousWinnerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const sessionIdRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    const audio = new Audio(JIFF_BEAL_AUDIO_SRC);
    audio.preload = 'auto';
    audio.loop = true;
    audio.volume = 0.9;
    audioRef.current = audio;

    async function loadBingecatTrendingDeck() {
      try {
        const [movieRes, seriesRes] = await Promise.all([
          api.getXperienceCatalogItems('movie', BINGECAT_TRENDING_MOVIE_CATALOG_ID, { skip: 0 }).catch(() => ({ items: [] })),
          api.getXperienceCatalogItems('series', BINGECAT_TRENDING_SERIES_CATALOG_ID, { skip: 0 }).catch(() => ({ items: [] }))
        ]);

        if (!active) return;
        const bcMovies = (movieRes?.items || []).filter(
          (m: NormalizedMediaStub) => (m.posterUrl || m.backdropUrl) && m.title
        );
        const bcSeries = (seriesRes?.items || []).filter(
          (m: NormalizedMediaStub) => (m.posterUrl || m.backdropUrl) && m.title
        );

        // Take 10 movies and 10 series for initial 20-card deck
        const initialDeck: NormalizedMediaStub[] = [];
        for (let i = 0; i < 10; i++) {
          if (bcMovies[i]) initialDeck.push(bcMovies[i]);
          if (bcSeries[i]) initialDeck.push(bcSeries[i]);
        }

        // Keep remaining items from page 0 (movies 10..19, series 10..19) ready in extraPool
        const staged: NormalizedMediaStub[] = [];
        const maxLen = Math.max(bcMovies.length, bcSeries.length);
        for (let i = 10; i < maxLen; i++) {
          if (bcMovies[i]) staged.push(bcMovies[i]);
          if (bcSeries[i]) staged.push(bcSeries[i]);
        }
        extraPoolRef.current = staged;

        const unique = Array.from(new Map(initialDeck.map(item => [item.id, item])).values());
        if (unique.length > 0) {
          setItems(unique.slice(0, INITIAL_DECK_LIMIT));
        }
        setLoading(false);
      } catch {
        if (active) setLoading(false);
      }
    }

    loadBingecatTrendingDeck();

    return () => {
      active = false;
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      clearAllTimers();
    };
  }, []);

  const loadMoreSources = async () => {
    if (isLoadingMore || (stage !== 'spread' && stage !== 'winner_settled')) return;
    setIsLoadingMore(true);
    try {
      // If extraPool has items, pop 20 immediately so Add +20 works on every click
      if (extraPoolRef.current.length >= BATCH_SIZE) {
        const toAdd = extraPoolRef.current.slice(0, BATCH_SIZE);
        extraPoolRef.current = extraPoolRef.current.slice(BATCH_SIZE);
        setItems(prev => {
          const map = new Map(prev.map(i => [i.id, i]));
          toAdd.forEach(i => map.set(i.id, i));
          return Array.from(map.values());
        });

        // Background fetch next 20 movies and 20 series to keep extraPool replenished
        const fetchSkip = currentSkipRef.current;
        currentSkipRef.current += 20;
        const [moreMovies, moreSeries] = await Promise.all([
          api.getXperienceCatalogItems('movie', BINGECAT_TRENDING_MOVIE_CATALOG_ID, { skip: fetchSkip }).catch(() => ({ items: [] })),
          api.getXperienceCatalogItems('series', BINGECAT_TRENDING_SERIES_CATALOG_ID, { skip: fetchSkip }).catch(() => ({ items: [] }))
        ]);
        const validMovies = (moreMovies?.items || []).filter(
          (m: NormalizedMediaStub) => (m.posterUrl || m.backdropUrl) && m.title
        );
        const validSeries = (moreSeries?.items || []).filter(
          (m: NormalizedMediaStub) => (m.posterUrl || m.backdropUrl) && m.title
        );
        const incoming: NormalizedMediaStub[] = [];
        const maxLen = Math.max(validMovies.length, validSeries.length);
        for (let i = 0; i < maxLen; i++) {
          if (validMovies[i]) incoming.push(validMovies[i]);
          if (validSeries[i]) incoming.push(validSeries[i]);
        }
        extraPoolRef.current = [...extraPoolRef.current, ...incoming];
      } else {
        const fetchSkip = currentSkipRef.current;
        currentSkipRef.current += 20;

        const [moreMovies, moreSeries] = await Promise.all([
          api.getXperienceCatalogItems('movie', BINGECAT_TRENDING_MOVIE_CATALOG_ID, { skip: fetchSkip }).catch(() => ({ items: [] })),
          api.getXperienceCatalogItems('series', BINGECAT_TRENDING_SERIES_CATALOG_ID, { skip: fetchSkip }).catch(() => ({ items: [] }))
        ]);

        const validMovies = (moreMovies?.items || []).filter(
          (m: NormalizedMediaStub) => (m.posterUrl || m.backdropUrl) && m.title
        );
        const validSeries = (moreSeries?.items || []).filter(
          (m: NormalizedMediaStub) => (m.posterUrl || m.backdropUrl) && m.title
        );

        const combined = [...extraPoolRef.current];
        const maxLen = Math.max(validMovies.length, validSeries.length);
        for (let i = 0; i < maxLen; i++) {
          if (validMovies[i]) combined.push(validMovies[i]);
          if (validSeries[i]) combined.push(validSeries[i]);
        }

        const toAdd = combined.slice(0, BATCH_SIZE);
        extraPoolRef.current = combined.slice(BATCH_SIZE);

        setItems(prev => {
          const map = new Map(prev.map(i => [i.id, i]));
          toAdd.forEach(i => map.set(i.id, i));
          return Array.from(map.values());
        });
      }
    } catch {} finally {
      setIsLoadingMore(false);
    }
  };

  const clearAllTimers = () => {
    timersRef.current.forEach(t => window.clearTimeout(t));
    timersRef.current = [];
  };

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      if (contentTypeFilter === 'movie' && item.mediaType !== 'movie') return false;
      if (contentTypeFilter === 'tv' && item.mediaType !== 'tv') return false;
      return true;
    });
  }, [items, contentTypeFilter]);

  const handleFilterChange = (newType: 'all' | 'movie' | 'tv') => {
    sessionIdRef.current += 1;
    clearAllTimers();

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }

    setContentTypeFilter(newType);
    setStage('spread');
    setWinnerId(null);
    setPreviousWinnerId(null);
  };

  const handleSpreadOut = () => {
    sessionIdRef.current += 1;
    clearAllTimers();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setStage('spread');
  };

  // Sweet 25-Second Physical Magician Riffle Shuffle Sequence
  const runRealisticRiffleShuffle = () => {
    if (filteredItems.length === 0) return;
    
    sessionIdRef.current += 1;
    const currentSessionId = sessionIdRef.current;

    clearAllTimers();
    setWinnerId(null);

    const audio = audioRef.current;
    if (audio) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }

    // Fair random selection excluding consecutive duplicate if >= 2 eligible titles
    const eligiblePool = filteredItems.length > 1 && previousWinnerId 
      ? filteredItems.filter(i => i.id !== previousWinnerId) 
      : filteredItems;

    const winningIdx = Math.floor(Math.random() * eligiblePool.length);
    const chosen = eligiblePool[winningIdx];

    // STEP 1: GATHER CARDS INTO NEAT CENTER DECK (0.0s -> 4.5s)
    setStage('gathering');

    // STEP 2: SPLIT DECK INTO TWO PACKETS LEFT & RIGHT (4.5s -> 6.8s)
    timersRef.current.push(
      window.setTimeout(() => {
        if (sessionIdRef.current !== currentSessionId) return;
        setStage('shuffling_split');
      }, 4500)
    );

    // STEP 3: PROGRESSIVE RIFFLE INTERLEAVING (CENTERPIECE) (6.8s -> 16.5s)
    timersRef.current.push(
      window.setTimeout(() => {
        if (sessionIdRef.current !== currentSessionId) return;
        setStage('shuffling_riffle');
      }, 6800)
    );

    // STEP 4: BRIDGE ARCH CASCADE (16.5s -> 19.5s)
    timersRef.current.push(
      window.setTimeout(() => {
        if (sessionIdRef.current !== currentSessionId) return;
        setStage('shuffling_bridge');
      }, 16500)
    );

    // STEP 5: PUSH PACKETS TOGETHER & SQUARE DECK (19.5s -> 21.5s)
    timersRef.current.push(
      window.setTimeout(() => {
        if (sessionIdRef.current !== currentSessionId) return;
        setStage('shuffling_square');
      }, 19500)
    );

    // STEP 6: DRAW SELECTED CARD SIDEWAYS (21.5s -> 25.0s)
    timersRef.current.push(
      window.setTimeout(() => {
        if (sessionIdRef.current !== currentSessionId) return;
        setStage('revealing');
        setWinnerId(chosen.id);
        setPreviousWinnerId(chosen.id);
      }, 21500)
    );

    // STEP 7: CLEAN SETTLED ENDING (AT EXACTLY 25.0s)
    // Neat deck on left, winning card clearly showcased on right!
    timersRef.current.push(
      window.setTimeout(() => {
        if (sessionIdRef.current !== currentSessionId) return;
        if (audio) {
          audio.pause();
          audio.currentTime = 0;
        }
        setStage('winner_settled');
      }, 25000)
    );
  };

  const handleShuffleClick = () => {
    if (stage !== 'spread' && stage !== 'winner_settled') return;
    runRealisticRiffleShuffle();
  };

  const handleCardClick = (item: NormalizedMediaStub) => {
    const mediaType = item.mediaType === 'tv' ? 'tv' : 'movie';
    navigate(`/details/${mediaType}/${encodeURIComponent(item.id)}`);
  };

  if (loading) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center gap-4 text-stone-400">
        <div className="w-12 h-12 rounded-full border-4 border-amber-400/20 border-t-amber-400 animate-spin" />
        <span className="text-sm font-mono tracking-wider uppercase text-amber-300">Loading Bingecat Trending Posters...</span>
      </div>
    );
  }

  if (filteredItems.length === 0) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center gap-4 text-center px-4">
        <Layers className="w-16 h-16 text-amber-400 animate-bounce" />
        <h2 className="text-xl font-bold text-white">No Eligible Titles Available for Filter</h2>
        <button
          type="button"
          onClick={() => handleFilterChange('all')}
          className="px-5 py-2.5 rounded-xl bg-amber-400 text-zinc-950 font-bold text-xs uppercase tracking-wider cursor-pointer"
        >
          Reset Filters
        </button>
      </div>
    );
  }

  const isAnimating = stage !== 'spread' && stage !== 'winner_settled';

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#05060a] bg-[radial-gradient(circle_at_50%_35%,rgba(245,184,0,0.08)_0%,rgba(5,6,10,1)_70%)] text-zinc-100 flex flex-col justify-between p-4 sm:p-6 relative overflow-hidden select-none">
      {/* Top Bar with Navigation, Filters, Add 20, and Shuffle Control */}
      <div className="w-full max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => goBack('/')}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-stone-200 hover:text-white flex items-center gap-2 text-xs font-bold transition-colors cursor-pointer shadow-md"
          >
            <ArrowLeft className="w-4 h-4 text-amber-400" />
            <span>Back</span>
          </button>

          {/* Active Filter Scope */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#11131a] border border-white/10 shadow-md">
            <button
              type="button"
              onClick={() => handleFilterChange('all')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                contentTypeFilter === 'all'
                  ? 'bg-amber-400 text-zinc-950 shadow'
                  : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <span>All ({items.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleFilterChange('movie')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                contentTypeFilter === 'movie'
                  ? 'bg-amber-400 text-zinc-950 shadow'
                  : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Movies</span>
            </button>
            <button
              type="button"
              onClick={() => handleFilterChange('tv')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                contentTypeFilter === 'tv'
                  ? 'bg-amber-400 text-zinc-950 shadow'
                  : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Series</span>
            </button>
          </div>
        </div>

        {/* Action Controls: Add 20, Spread Deck & Shuffle Button (25s) */}
        <div className="flex items-center gap-2.5">
          {/* Add 20 more posters to deck */}
          <button
            type="button"
            onClick={loadMoreSources}
            disabled={isLoadingMore || isAnimating}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 text-amber-300 hover:text-amber-200 flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer shadow-md disabled:opacity-40"
            title="Load 20 more Bingecat trending posters"
          >
            <PlusCircle className={`w-4 h-4 text-amber-400 ${isLoadingMore ? 'animate-spin' : ''}`} />
            <span>{isLoadingMore ? 'Adding +20...' : 'Add +20 to Deck'}</span>
          </button>

          {/* Spread Ribbon Button (only in winner_settled) */}
          {stage === 'winner_settled' && (
            <button
              type="button"
              onClick={handleSpreadOut}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-stone-200 hover:text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-md"
              title="Fan out all posters into a neat ribbon spread across the table"
            >
              <Maximize2 className="w-3.5 h-3.5 text-amber-400" />
              <span>Spread Deck</span>
            </button>
          )}

          {/* Shuffle Button - Sweet 25s */}
          <button
            type="button"
            onClick={handleShuffleClick}
            disabled={isAnimating}
            className="min-h-[40px] px-5 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-black text-xs uppercase tracking-wider transition-transform cursor-pointer disabled:opacity-60 shadow-[0_4px_20px_rgba(245,184,0,0.45)] active:scale-95 inline-flex items-center justify-center gap-2"
          >
            {isAnimating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-zinc-950" />
                <span>
                  {stage === 'gathering' && 'Gathering Deck (4s)...'}
                  {stage === 'shuffling_split' && 'Splitting Packets...'}
                  {stage === 'shuffling_riffle' && 'Riffle Interleaving (10s)...'}
                  {stage === 'shuffling_bridge' && 'Bridge Cascade (3s)...'}
                  {stage === 'shuffling_square' && 'Squaring Deck (2s)...'}
                  {stage === 'revealing' && 'Drawing Card (3s)...'}
                </span>
              </>
            ) : winnerId ? (
              <>
                <RefreshCw className="w-4 h-4 text-zinc-950" />
                <span>Shuffle Again (25s)</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-zinc-950" />
                <span>Shuffle (25s)</span>
              </>
            )}
          </button>

          <div className="hidden sm:flex items-center gap-2.5 pl-1">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-300 p-0.5 shadow-md flex items-center justify-center">
              <div className="w-full h-full rounded-[10px] bg-zinc-950 flex items-center justify-center text-amber-300">
                <Layers className="w-4 h-4" />
              </div>
            </div>
            <span className="text-sm font-black font-display tracking-tight bg-gradient-to-r from-white via-amber-100 to-amber-300 bg-clip-text text-transparent">
              Poster Deck
            </span>
          </div>
        </div>
      </div>

      {/* Full-Screen Stage Area with authentic card-table 3D perspective */}
      <div 
        className="flex-1 w-full max-w-7xl mx-auto relative flex items-center justify-center min-h-[520px] my-2 z-10"
        style={{ perspective: '1600px', transformStyle: 'preserve-3d' }}
      >
        {filteredItems.map((item, idx) => {
          const total = filteredItems.length;
          const mid = Math.ceil(total / 2);
          const isLeft = idx < mid;
          const rank = isLeft ? idx : idx - mid; // 0 to mid-1 (bottom to top within packet)
          const interleavedOrder = isLeft ? rank * 2 : rank * 2 + 1; // 0, 1, 2, 3 ... interleaved layer
          const isSelectedWinner = winnerId === item.id;
          const isInteractive = stage === 'spread' || stage === 'winner_settled' || (stage === 'revealing' && isSelectedWinner);

          // 1. Orderly Dealer Ribbon Spread (Uniform mathematical arc across table - NO messy collisions)
          const progress = total > 1 ? (idx - (total - 1) / 2) / ((total - 1) / 2) : 0; // -1.0 to +1.0
          const spreadX = progress * 38; // -38vw to +38vw evenly spaced
          const spreadY = Math.abs(progress) * 8 - 4; // gentle upward curve at ends
          const spreadRot = progress * 12; // -12deg to +12deg natural fan
          const ribbonSpreadTransform = `translate3d(${spreadX}vw, ${spreadY}vh, ${idx * 2}px) rotateZ(${spreadRot}deg) scale(0.92)`;

          // 2. Gathered Neat Deck (Single aligned stack at center)
          const gatheredDeckTransform = `translate3d(0px, 0px, ${idx * 2}px) rotateZ(0deg) scale(0.95)`;

          // 3a. Two Packets Split Apart with Inward Corner Tilts
          const splitTransform = isLeft
            ? `translate3d(-110px, -5px, ${rank * 2}px) rotateZ(-8deg) rotateY(12deg) scale(0.95)`
            : `translate3d(110px, -5px, ${rank * 2}px) rotateZ(8deg) rotateY(-12deg) scale(0.95)`;

          // 3b. Centerpiece: Progressive Riffle Interleaving Position
          const riffleInterleavedTransform = isLeft
            ? `translate3d(-38px, 0px, ${interleavedOrder * 2.5}px) rotateZ(-1.5deg) rotateY(3deg) scale(0.96)`
            : `translate3d(38px, 0px, ${interleavedOrder * 2.5 + 1}px) rotateZ(1.5deg) rotateY(-3deg) scale(0.96)`;

          // 3c. Bridge Arch & Cascade
          const bridgeTransform = isLeft
            ? `translate3d(-18px, -14px, ${interleavedOrder * 2.5 + 30}px) rotateZ(-3deg) rotateY(6deg) scale(0.96)`
            : `translate3d(18px, -14px, ${interleavedOrder * 2.5 + 30}px) rotateZ(3deg) rotateY(-6deg) scale(0.96)`;

          // 3d. Pushed Together & Squared Deck
          const squaredTransform = `translate3d(0px, 0px, ${interleavedOrder * 1.5}px) rotateZ(0deg) rotateY(0deg) scale(0.95)`;

          // 4. Clean Settled Reveal (THE CLEAN ENDING)
          // Winner cleanly displayed on right; remaining deck squarely stacked on left. ZERO clutter!
          const settledDeckTransform = `translate3d(-135px, 0px, ${interleavedOrder * 1.5}px) rotateZ(0deg) scale(0.94)`;
          const settledWinnerTransform = 'translate3d(145px, 0px, 160px) rotateZ(0deg) rotateY(0deg) scale(1.05)';

          let currentTransform = ribbonSpreadTransform;
          let transitionValue = 'transform 1000ms cubic-bezier(0.16, 1, 0.3, 1)';
          let delayValue = '0ms';
          let cardZIndex = isSelectedWinner ? 999 : idx;

          if (stage === 'spread') {
            currentTransform = ribbonSpreadTransform;
            transitionValue = 'transform 1400ms cubic-bezier(0.16, 1, 0.3, 1)';
          } else if (stage === 'gathering') {
            // Gathering smoothly into neat center deck (4.5s)
            currentTransform = gatheredDeckTransform;
            transitionValue = 'transform 4500ms cubic-bezier(0.25, 1, 0.5, 1)';
            delayValue = `${(idx % 8) * 45}ms`;
          } else if (stage === 'shuffling_split') {
            // Split into two neat packets left & right (2.3s)
            currentTransform = splitTransform;
            transitionValue = 'transform 2000ms cubic-bezier(0.34, 1.25, 0.64, 1)';
            cardZIndex = rank;
          } else if (stage === 'shuffling_riffle') {
            // Progressive card-by-card riffle interleave (9.7s) - sweet physical cascade
            currentTransform = riffleInterleavedTransform;
            transitionValue = 'transform 450ms cubic-bezier(0.2, 0.9, 0.4, 1)';
            const cardDropDelay = isLeft ? rank * 420 : rank * 420 + 210;
            delayValue = `${cardDropDelay}ms`;
            cardZIndex = interleavedOrder;
          } else if (stage === 'shuffling_bridge') {
            // Bridge arch cascade (3.0s)
            currentTransform = bridgeTransform;
            transitionValue = 'transform 2600ms cubic-bezier(0.25, 1, 0.5, 1)';
            cardZIndex = interleavedOrder;
          } else if (stage === 'shuffling_square') {
            // Pushed together & squared deck (2.0s)
            currentTransform = squaredTransform;
            transitionValue = 'transform 1800ms cubic-bezier(0.25, 1, 0.5, 1)';
            cardZIndex = interleavedOrder;
          } else if (stage === 'revealing' || stage === 'winner_settled') {
            // Clean Reveal: Winner on right (3.5s), squared neat deck on left (ZERO mess!)
            if (isSelectedWinner) {
              currentTransform = settledWinnerTransform;
              transitionValue = 'transform 2800ms cubic-bezier(0.16, 1, 0.3, 1)';
              cardZIndex = 999;
            } else {
              currentTransform = settledDeckTransform;
              transitionValue = 'transform 2000ms cubic-bezier(0.25, 1, 0.5, 1)';
              cardZIndex = interleavedOrder;
            }
          }

          return (
            <div
              key={item.id}
              onClick={() => handleCardClick(item)}
              style={{
                transform: currentTransform,
                transition: transitionValue,
                transitionDelay: delayValue,
                willChange: 'transform',
                backfaceVisibility: 'hidden',
                zIndex: cardZIndex
              }}
              className={`group absolute w-32 h-48 sm:w-40 sm:h-58 rounded-2xl overflow-hidden border-2 shadow-[0_12px_24px_rgba(0,0,0,0.8)] bg-zinc-950 transition-all ${
                isInteractive
                  ? 'cursor-pointer hover:scale-105 active:scale-95'
                  : 'pointer-events-none'
              } ${
                isSelectedWinner && (stage === 'revealing' || stage === 'winner_settled')
                  ? 'border-amber-400 ring-4 ring-amber-400/80 shadow-[0_0_50px_rgba(245,184,0,0.95)]'
                  : 'border-amber-400/40 hover:border-amber-400/90'
              }`}
            >
              <MediaImage
                src={item.posterUrl || item.backdropUrl}
                fallbackSrc={item.backdropUrl}
                alt={item.title}
                aspectRatio="poster"
                mediaType={item.mediaType === 'tv' ? 'tv' : 'movie'}
                mediaId={item.id}
                title={item.title}
                className="w-full h-full object-cover pointer-events-none"
              />

              {/* Distinction badge on selected winner card in settled reveal */}
              {isSelectedWinner && (stage === 'revealing' || stage === 'winner_settled') && (
                <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-amber-400 text-zinc-950 font-black text-[9px] uppercase tracking-wider shadow flex items-center gap-1 z-20 animate-pulse">
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Selected Winner</span>
                </div>
              )}

              {/* Hover Interactive Action Overlay */}
              {isInteractive && (
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-3 z-10">
                  <div className="w-10 h-10 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                    Watch Now
                  </span>
                </div>
              )}

              {/* Poster Title Caption */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-2.5 pointer-events-none">
                <span className="text-[11px] font-bold text-white truncate">{item.title}</span>
                {isSelectedWinner && (stage === 'revealing' || stage === 'winner_settled') && (
                  <span className="text-[9px] font-semibold text-amber-300 tracking-tight flex items-center gap-1">
                    <Info className="w-2.5 h-2.5" /> Tap to view details &amp; play
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default DeckView;
