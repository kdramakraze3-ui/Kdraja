import React, { useState, useEffect } from 'react';
import { X, Play, Pause, FastForward, CheckCircle, RotateCcw, Clock, Smartphone, Tv, ExternalLink } from 'lucide-react';
import { ContinueWatchingItem, TrackingRecord, AddonStreamItem } from '../../types/index.js';
import { api } from '../../services/api.js';
import { MediaImage } from '../common/MediaImage.js';
import { launchNuvioAction, NuvioTargetMedia } from '../../utils/nuvioCompanion.js';
import { StreamVideoPlayer } from './StreamVideoPlayer.js';

interface ResumePlayerModalProps {
  item: ContinueWatchingItem | null;
  onClose: () => void;
  onProgressUpdated: (tracking: TrackingRecord) => void;
}

export const ResumePlayerModal: React.FC<ResumePlayerModalProps> = ({
  item,
  onClose,
  onProgressUpdated
}) => {
  const [progress, setProgress] = useState<number>(item?.progressPercent || 0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [streams, setStreams] = useState<AddonStreamItem[]>([]);
  const [activeStream, setActiveStream] = useState<AddonStreamItem | null>(null);
  const [isPlayingInApp, setIsPlayingInApp] = useState<boolean>(false);

  const lastSavedRef = React.useRef<number>(0);

  useEffect(() => {
    setStreams([]);
    setActiveStream(null);
    setIsPlayingInApp(false);
    if (!item) return;

    const isExternalId = /^(tt\d+|tvdb-|tvmaze-|anilist-)/i.test(item.mediaId);
    const numericId = !isExternalId ? (parseInt(item.mediaId.replace(/\D/g, ''), 10) || undefined) : undefined;
    let cancelled = false;

    api.resolveAddonStreams(
      item.mediaType,
      item.mediaId,
      item.currentSeason,
      item.currentEpisode,
      item.title,
      numericId
    ).then(res => {
      if (!cancelled && Array.isArray(res) && res.length > 0) {
        setStreams(res);
        const preferred = res.find(s => s.id === 'server-embedsu') || res.find(s => s.isBrowserPlayable && s.embedUrl) || res[0];
        setActiveStream(preferred);
        setIsPlayingInApp(true);
      }
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [item?.mediaId, item?.currentSeason, item?.currentEpisode, item?.title, item?.mediaType]);

  useEffect(() => {
    if (item?.progressPercent !== undefined) {
      setProgress(item.progressPercent);
    }
  }, [item?.progressPercent]);

  if (!item) return null;

  const isTv = item.mediaType === 'tv';
  const durationTotalSeconds = item.totalDurationSeconds || (isTv ? 3000 : 7200);
  const durationTotalMinutes = Math.max(1, Math.round(durationTotalSeconds / 60));
  const currentMinutes = Math.round((progress / 100) * durationTotalMinutes);

  const handleScrub = (val: number) => {
    setProgress(val);
  };

  const handleDirectLaunchNuvio = async () => {
    handleSaveProgress(progress);
    const isExternalId = /^(tt\d+|tvdb-|tvmaze-|anilist-)/i.test(item.mediaId);
    const target: NuvioTargetMedia = {
      title: item.title,
      mediaType: item.mediaType,
      tmdbId: !isExternalId ? (parseInt(item.mediaId.replace(/\D/g, ''), 10) || undefined) : undefined,
      imdbId: /^tt\d+/i.test(item.mediaId) ? item.mediaId : undefined,
      seasonNumber: item.currentSeason,
      episodeNumber: item.currentEpisode,
      episodeTitle: item.currentEpisodeTitle,
      posterUrl: item.posterUrl,
      backdropUrl: item.backdropUrl || item.stillUrl,
      progressPercent: progress,
      positionSeconds: currentMinutes * 60,
      action: 'resume'
    };
    launchNuvioAction(target, 'resume', 'direct');
    onClose();
  };

  const persistSilentProgress = async (
    newPercent: number,
    posSeconds?: number,
    durSeconds?: number,
    completedEpisode?: boolean
  ) => {
    try {
      const res = await api.updateProgress({
        mediaId: item.mediaId,
        mediaType: item.mediaType,
        title: item.title,
        posterUrl: item.posterUrl,
        backdropUrl: item.backdropUrl,
        stillUrl: item.stillUrl,
        progressPercent: newPercent,
        playbackSeconds: posSeconds !== undefined ? Math.round(posSeconds) : Math.round((newPercent / 100) * durationTotalSeconds),
        totalDurationSeconds: durSeconds && durSeconds > 0 ? Math.round(durSeconds) : durationTotalSeconds,
        season: item.currentSeason,
        episode: item.currentEpisode,
        completedEpisode
      });
      if (res.tracking) {
        onProgressUpdated(res.tracking);
      }
    } catch {}
  };

  const handleSaveProgress = async (newPercent: number, nextEp?: boolean) => {
    setIsUpdating(true);
    try {
      let targetSeason = item.currentSeason;
      let targetEpisode = item.currentEpisode;

      if (nextEp && item.nextEpisode) {
        targetSeason = item.nextEpisode.seasonNumber;
        targetEpisode = item.nextEpisode.episodeNumber;
      }

      const res = await api.updateProgress({
        mediaId: item.mediaId,
        mediaType: item.mediaType,
        title: item.title,
        posterUrl: item.posterUrl,
        backdropUrl: item.backdropUrl,
        stillUrl: item.stillUrl,
        progressPercent: newPercent,
        playbackSeconds: Math.round((newPercent / 100) * durationTotalSeconds),
        totalDurationSeconds: durationTotalSeconds,
        season: targetSeason,
        episode: targetEpisode
      });

      if (res.tracking) {
        onProgressUpdated(res.tracking);
      }
      onClose();
    } catch (e) {
      console.error('[ResumeModal] Failed saving progress:', e);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#131510] border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col relative"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-30 w-8 h-8 rounded-full bg-black/60 hover:bg-black text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Video Player Window */}
        <div className="relative aspect-video w-full bg-black flex items-center justify-center overflow-hidden">
          {isPlayingInApp && activeStream ? (
            <StreamVideoPlayer
              stream={activeStream}
              mediaTitle={item.title}
              episodeCode={isTv ? `S${item.currentSeason || 1}E${item.currentEpisode || 1}` : undefined}
              availableStreams={streams}
              onSelectStream={setActiveStream}
              onClose={() => setIsPlayingInApp(false)}
              onLaunchNuvio={handleDirectLaunchNuvio}
              onProgressUpdate={(pos, dur, pct) => {
                setProgress(pct);
                const now = Date.now();
                if (now - lastSavedRef.current >= 10000) {
                  lastSavedRef.current = now;
                  persistSilentProgress(pct, pos, dur);
                }
              }}
              onEnded={() => {
                persistSilentProgress(100, durationTotalSeconds, durationTotalSeconds, isTv).then(() => onClose());
              }}
            />
          ) : (
            <div
              onClick={() => setIsPlayingInApp(true)}
              className="w-full h-full relative cursor-pointer group/poster"
            >
              <MediaImage
                src={item.backdropUrl || item.posterUrl}
                alt={item.title}
                aspectRatio="backdrop"
                mediaType={item.mediaType}
                title={item.title}
                className="w-full h-full object-cover opacity-60 group-hover/poster:scale-102 transition-transform duration-300"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-[#131510] via-black/30 to-black/40" />

              {/* Central Play Action Options */}
              <div
                onClick={e => e.stopPropagation()}
                className="relative z-20 flex flex-wrap items-center justify-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => setIsPlayingInApp(true)}
                  className="group/btn flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-emerald-400 to-amber-300 text-black hover:scale-105 active:scale-95 shadow-2xl shadow-amber-950/60 transition-all cursor-pointer font-extrabold text-sm"
                  title="Play directly in-app across high-speed multi-providers"
                >
                  <Play className="w-5 h-5 fill-current text-black ml-0.5" />
                  <div className="flex flex-col text-left">
                    <span className="leading-tight">Watch In-App</span>
                    <span className="text-[10px] font-mono font-medium text-black/80">
                      Resume at {currentMinutes}:00 ({progress}%)
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleDirectLaunchNuvio}
                  className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-black/80 hover:bg-black text-zinc-300 hover:text-white border border-white/20 hover:border-emerald-400 text-xs font-bold transition-all shadow-xl active:scale-95 cursor-pointer backdrop-blur-md"
                  title="Launch directly inside installed Nuvio APK"
                >
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  <span>Nuvio App</span>
                </button>
              </div>

              {/* Episode banner if TV */}
              {isTv && item.currentSeason && item.currentEpisode && (
                <div className="absolute top-4 left-4 z-20 px-3 py-1 rounded-lg bg-black/80 backdrop-blur-md border border-white/10 text-xs font-mono font-bold text-amber-400">
                  S{String(item.currentSeason).padStart(2, '0')}E{String(item.currentEpisode).padStart(2, '0')}: {item.currentEpisodeTitle || `Episode ${item.currentEpisode}`}
                </div>
              )}

              {/* Bottom Player Scrubbing Bar */}
              <div className="absolute bottom-3 left-4 right-4 z-20 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300">
                  <span>{currentMinutes}:00</span>
                  <span className="text-zinc-500">{durationTotalMinutes}:00</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={progress}
                  onChange={e => handleScrub(parseInt(e.target.value, 10))}
                  className="w-full accent-amber-400 cursor-pointer h-1.5 bg-white/20 rounded-lg"
                />
              </div>
            </div>
          )}
        </div>

        {/* Multi-Provider Server Bar */}
        {streams.length > 0 && (
          <div className="px-4 py-2 bg-black/70 border-b border-white/10 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[10px] uppercase font-bold text-zinc-400 font-mono shrink-0 mr-1 flex items-center gap-1">
              <Tv className="w-3 h-3 text-amber-400" />
              Providers:
            </span>
            {streams.filter(s => s.isBrowserPlayable && s.embedUrl).slice(0, 8).map(s => {
              const isSelected = activeStream?.id === s.id;
              const cleanName = s.serverName?.replace(/\[.*?\]/g, '').trim() || s.addonName || 'Server';
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setActiveStream(s);
                    setIsPlayingInApp(true);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                    isSelected && isPlayingInApp
                      ? 'bg-amber-400 text-black shadow'
                      : 'bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/5'
                  }`}
                >
                  {cleanName}
                </button>
              );
            })}
          </div>
        )}

        {/* Modal Controls & Info */}
        <div className="p-6 flex flex-col gap-4">
          <div className="flex flex-col">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold font-display text-white">{item.title}</h2>
              {streams.length > 0 && (
                <span className="text-xs font-mono text-amber-400 font-bold">
                  {streams.length} Multi-Providers Ready
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Resume instantly in installed Nuvio APK or switch between high-speed in-app streaming servers.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDirectLaunchNuvio}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 hover:from-amber-300 hover:to-emerald-300 text-black text-xs font-extrabold transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
                title="Trigger Play / Resume in Nuvio APK"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Resume in Nuvio ({currentMinutes}:00)</span>
              </button>

              <button
                onClick={() => handleSaveProgress(progress)}
                disabled={isUpdating}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition-colors flex items-center gap-1.5"
              >
                <span>Save ({progress}%)</span>
              </button>

              <button
                onClick={() => handleSaveProgress(100)}
                disabled={isUpdating}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition-colors flex items-center gap-1.5"
              >
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Finished</span>
              </button>
            </div>

            {isTv && item.nextEpisode && (
              <button
                onClick={() => handleSaveProgress(5, true)}
                disabled={isUpdating}
                className="px-4 py-2 rounded-xl bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>Next: S{item.nextEpisode.seasonNumber}E{item.nextEpisode.episodeNumber}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
