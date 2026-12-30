import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ExternalLink,
  Copy,
  Check,
  Smartphone,
  Tv,
  Download,
  Info,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  FileCode,
  ShieldCheck,
  HelpCircle,
  Film
} from 'lucide-react';
import {
  NuvioTargetMedia,
  NuvioLaunchState,
  buildNuvioHandoff,
  copyToClipboard,
  safeDispatchAndroidIntent,
  isAndroidPlatform,
  getNuvioIntegrationContractReport
} from '../../utils/nuvioCompanion.js';
import { MediaImage } from '../common/MediaImage.js';
import { registerAndroidBackHandler } from '../../services/androidNative.js';

interface NuvioCompanionModalProps {
  isOpen: boolean;
  onClose: () => void;
  media: NuvioTargetMedia | null;
  onMarkWatching?: () => void;
  onMarkWatched?: () => void;
  isWatching?: boolean;
  isWatched?: boolean;
  initialAction?: 'play' | 'resume' | 'open';
}

export const NuvioCompanionModal: React.FC<NuvioCompanionModalProps> = ({
  isOpen,
  onClose,
  media,
  onMarkWatching,
  onMarkWatched,
  isWatching,
  isWatched,
  initialAction
}) => {
  const [copied, setCopied] = useState(false);
  const [launchType, setLaunchType] = useState<string | null>(null);
  const [launchStatus, setLaunchStatus] = useState<NuvioLaunchState>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showTechContract, setShowTechContract] = useState(false);
  const isAndroid = isAndroidPlatform();
  const dispatchCancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isOpen || !media) return;
    return registerAndroidBackHandler(() => {
      onClose();
      return true;
    });
  }, [isOpen, media, onClose]);

  useEffect(() => {
    return () => {
      if (dispatchCancelRef.current) {
        dispatchCancelRef.current();
      }
    };
  }, []);

  if (!isOpen || !media) return null;

  const handoff = buildNuvioHandoff(media);
  const contractReport = getNuvioIntegrationContractReport();

  const canResume = (handoff.positionSeconds > 0 || handoff.progressPercent > 0) && handoff.progressPercent < 98;
  const isEpisode = media.seasonNumber !== undefined && media.episodeNumber !== undefined;

  // Handle clipboard copy
  const handleCopy = async () => {
    const ok = await copyToClipboard(handoff.searchQuery);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const triggerTracking = () => {
    if (onMarkWatching && !isWatching && !isWatched) {
      try {
        onMarkWatching();
      } catch (e) {
        console.warn('[NuvioModal] onMarkWatching warning:', e);
      }
    }
  };

  // Primary Launch: Explicit Deep Link Scheme URI (nuvio://play?id=...)
  const handleLaunchDirect = (resume = false) => {
    if (dispatchCancelRef.current) {
      dispatchCancelRef.current();
    }

    setLaunchType(resume ? 'direct_resume' : 'direct_play');
    setLaunchStatus('dispatching');
    copyToClipboard(handoff.searchQuery);
    triggerTracking();

    const targetUri = resume ? handoff.directResumeSchemeUri : handoff.directPlaySchemeUri;

    const { cancel } = safeDispatchAndroidIntent(targetUri, {
      onDispatchedUnverified: () => {
        setLaunchStatus('dispatched_unverified');
        setStatusMessage(
          `Dispatched explicit play deep link (nuvio://play?id=${handoff.contentId}) to Nuvio Mobile. Bypassing metadata resolution screen and launching directly into stream selector.`
        );
      },
      onNotInstalledDetected: () => {
        setLaunchStatus('not_installed');
        setStatusMessage(
          'Could not detect an installed app handling the nuvio:// URI scheme. If Nuvio is installed, try the Intent button below or copy the title.'
        );
      },
      onValidationFailed: (reason) => {
        setLaunchStatus('invalid_deep_link');
        setStatusMessage(`Deep link validation failed: ${reason}`);
      },
      onDispatchError: (err) => {
        setLaunchStatus('dispatch_failed');
        setStatusMessage(`Android dispatch failed: ${err}`);
      }
    });

    dispatchCancelRef.current = cancel;
  };

  // Safe Launch for Mobile Package Intent (com.nuvio.app) with explicit URI
  const handleLaunchMobilePackage = (action: 'play' | 'resume' | 'open' = 'play') => {
    if (dispatchCancelRef.current) {
      dispatchCancelRef.current();
    }

    setLaunchType(`mobile_pkg_${action}`);
    setLaunchStatus('dispatching');
    copyToClipboard(handoff.searchQuery);
    triggerTracking();

    if (!isAndroid) {
      setLaunchStatus('non_android');
      setStatusMessage(
        'Android Intent handoff is designed for Android devices with Nuvio installed. Your media query has been copied to clipboard.'
      );
      return;
    }

    let intentUri = handoff.mobileIntentUri;
    if (action === 'resume') {
      intentUri = handoff.mobileResumeIntentUri;
    } else if (action === 'play') {
      intentUri = handoff.mobilePlayIntentUri;
    }

    const { cancel } = safeDispatchAndroidIntent(intentUri, {
      onDispatchedUnverified: () => {
        setLaunchStatus('dispatched_unverified');
        setStatusMessage(
          `Dispatched explicit Intent (nuvio://play?id=${handoff.contentId}) to Nuvio Mobile (com.nuvio.app). Launching stream selector...`
        );
      },
      onNotInstalledDetected: () => {
        setLaunchStatus('not_installed');
        setStatusMessage(
          'Nuvio Mobile app was not detected on this device. Install the APK or launch via web companion.'
        );
      },
      onValidationFailed: (reason) => {
        setLaunchStatus('invalid_deep_link');
        setStatusMessage(`Deep link validation failed: ${reason}`);
      },
      onDispatchError: (err) => {
        setLaunchStatus('dispatch_failed');
        setStatusMessage(`Dispatch failed: ${err}`);
      }
    });

    dispatchCancelRef.current = cancel;
  };

  // Safe Launch for Android TV / FireStick Package (com.nuvio.tv)
  const handleLaunchTV = (action: 'play' | 'resume' | 'open' = 'play') => {
    if (dispatchCancelRef.current) {
      dispatchCancelRef.current();
    }

    setLaunchType(`tv_pkg_${action}`);
    setLaunchStatus('dispatching');
    copyToClipboard(handoff.searchQuery);
    triggerTracking();

    if (!isAndroid) {
      setLaunchStatus('non_android');
      setStatusMessage(
        'Android TV Leanback intent is designed for Android TV / Fire TV devices. Item copied to clipboard.'
      );
      return;
    }

    let intentUri = handoff.tvIntentUri;
    if (action === 'resume') {
      intentUri = handoff.tvResumeIntentUri;
    } else if (action === 'play') {
      intentUri = handoff.tvPlayIntentUri;
    }

    const { cancel } = safeDispatchAndroidIntent(intentUri, {
      onDispatchedUnverified: () => {
        setLaunchStatus('dispatched_unverified');
        setStatusMessage(
          `Dispatched Leanback Intent to Nuvio TV for "${handoff.title}".`
        );
      },
      onNotInstalledDetected: () => {
        setLaunchStatus('not_installed');
        setStatusMessage(
          'Nuvio TV app was not detected on this device. Ensure com.nuvio.tv is installed.'
        );
      },
      onValidationFailed: (reason) => {
        setLaunchStatus('invalid_deep_link');
        setStatusMessage(`Deep link validation failed: ${reason}`);
      },
      onDispatchError: (err) => {
        setLaunchStatus('dispatch_failed');
        setStatusMessage(`Dispatch failed: ${err}`);
      }
    });

    dispatchCancelRef.current = cancel;
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-xl bg-[#131510] border border-white/10 rounded-2xl shadow-2xl overflow-hidden my-auto flex flex-col"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-30 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-zinc-300 hover:text-white flex items-center justify-center transition-colors border border-white/10 cursor-pointer"
          title="Return to Pineapple Plus"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Top Hero Banner with Media Details */}
        <div className="relative aspect-[16/7] w-full overflow-hidden bg-black/80">
          <MediaImage
            src={handoff.backdropUrl || handoff.posterUrl}
            alt={handoff.title}
            aspectRatio="backdrop"
            mediaType={handoff.mediaType === 'episode' ? 'episode' : handoff.mediaType}
            title={handoff.title}
            className="w-full h-full object-cover opacity-60"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#131510] via-[#131510]/50 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#131510] via-transparent to-transparent" />

          {/* Title & Badge Overlay */}
          <div className="absolute bottom-4 left-5 right-12 flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 font-mono">
                <Sparkles className="w-3 h-3 text-emerald-400" />
                Nuvio Companion Handoff
              </span>
              <span className="text-[11px] font-mono text-zinc-400 uppercase">
                {handoff.contentType}
              </span>
              {handoff.year && (
                <span className="text-[11px] font-mono text-zinc-400">
                  · {handoff.year}
                </span>
              )}
              {canResume && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-400 text-black flex items-center gap-1">
                  <RotateCcw className="w-3 h-3" />
                  Resume at {handoff.formattedPosition} ({handoff.progressPercent}%)
                </span>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl font-black font-display text-white tracking-tight line-clamp-1">
              {handoff.title}
            </h2>

            {isEpisode && (
              <p className="text-xs font-mono font-bold text-amber-400 flex items-center gap-1.5">
                <span>
                  Season {handoff.seasonNumber}, Episode {handoff.episodeNumber}
                </span>
                {handoff.episodeTitle && (
                  <span className="text-zinc-300 font-sans font-normal truncate">
                    — "{handoff.episodeTitle}"
                  </span>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Body Content */}
        <div className="p-5 sm:p-6 flex flex-col gap-4">
          {/* Preserved Search Query Card with 1-Click Copy */}
          <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between gap-3">
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 flex items-center gap-1">
                <span>Content Identified for Nuvio</span>
                {handoff.hasDirectContentHandoff ? (
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 font-mono">
                    Direct Deep-Link Ready
                  </span>
                ) : (
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 font-mono">
                    Title Search Fallback
                  </span>
                )}
              </span>
              <span className="text-sm font-mono font-bold text-amber-300 truncate">
                {handoff.searchQuery}
              </span>
              <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400 mt-0.5 flex-wrap">
                <span>ID: {handoff.contentId}</span>
                {handoff.tvdbId && (
                  <span className="text-emerald-400 font-bold px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20">
                    TheTVDB Decided: #{handoff.tvdbId}
                  </span>
                )}
                {handoff.tmdbId && <span>· TMDB: {handoff.tmdbId}</span>}
                {handoff.imdbId && <span>· IMDb: {handoff.imdbId}</span>}
              </div>
            </div>

            <button
              onClick={handleCopy}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all shrink-0 cursor-pointer ${
                copied
                  ? 'bg-emerald-500 text-black border-emerald-400'
                  : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10 hover:text-white'
              }`}
              title="Copy title to clipboard"
            >
              {copied ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>

          {/* Stream Selector Deep Link Explanation Banner */}
          <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-400/20 text-xs text-amber-200 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex flex-col gap-1">
              <span className="font-bold text-amber-300">Explicit Stream Selector Deep Link</span>
              <span className="text-[11px] text-amber-200/85 leading-relaxed">
                Dispatches an explicit deep-link URI (<code>nuvio://play?id=...</code>) directly to <strong>com.nuvio.app</strong>.
                This bypasses the metadata resolution screen and launches directly into Nuvio's native stream selector.
              </span>
            </div>
          </div>

          {/* CORE ACTIONS: Open in Nuvio Buttons */}
          <div className="flex flex-col gap-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center justify-between">
              <span>Handoff to Nuvio</span>
              <span className="text-[11px] font-normal text-amber-400 font-mono">
                {canResume ? 'Resume available' : 'Direct stream selector'}
              </span>
            </div>

            {/* If resume is available: Primary Resume button */}
            {canResume && (
              <a
                href={handoff.directResumeSchemeUri}
                onClick={e => {
                  e.preventDefault();
                  handleLaunchDirect(true);
                }}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 hover:from-amber-300 hover:to-emerald-300 text-black font-extrabold text-sm sm:text-base flex items-center justify-between transition-all shadow-xl shadow-amber-950/40 active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-black/15 flex items-center justify-center">
                    <RotateCcw className="w-5 h-5 text-black stroke-[2.5]" />
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="flex items-center gap-1.5">
                      <span>Resume in Nuvio Stream Selector</span>
                      <span className="text-[11px] px-1.5 py-0.2 rounded bg-black/20 text-black font-mono font-bold">
                        {handoff.formattedPosition} ({handoff.progressPercent}%)
                      </span>
                    </span>
                    <span className="text-[11px] font-normal text-black/75">
                      Opens stream selector with position timestamp ({handoff.formattedPosition})
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-5 h-5" />
              </a>
            )}

            {/* Primary / Direct Open in Nuvio button */}
            <a
              href={handoff.directPlaySchemeUri}
              onClick={e => {
                e.preventDefault();
                handleLaunchDirect(false);
              }}
              className={`w-full py-3.5 px-4 rounded-xl font-extrabold text-sm sm:text-base flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer ${
                canResume
                  ? 'bg-white/10 hover:bg-white/15 text-white border border-white/15'
                  : 'bg-gradient-to-r from-amber-400 to-emerald-400 hover:from-amber-300 hover:to-emerald-300 text-black shadow-xl shadow-amber-950/40'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${canResume ? 'bg-white/10 text-amber-400' : 'bg-black/15 text-black'}`}>
                  <Play className="w-5 h-5 fill-current" />
                </div>
                <div className="flex flex-col text-left">
                  <span>
                    {isEpisode
                      ? `Launch S${handoff.seasonNumber}E${handoff.episodeNumber} in Stream Selector`
                      : 'Launch Stream Selector in Nuvio'}
                  </span>
                  <span className={`text-[11px] font-normal ${canResume ? 'text-zinc-400' : 'text-black/75'}`}>
                    Direct deep link (nuvio://play?id={handoff.contentId}) bypassing metadata screen
                  </span>
                </div>
              </div>
              <ArrowRight className="w-5 h-5" />
            </a>

            {/* Secondary Options: Alternative Package Intent & TV Triggers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {/* Android Intent (package=com.nuvio.app) */}
              <button
                onClick={() => handleLaunchMobilePackage(canResume ? 'resume' : 'play')}
                className="py-2.5 px-3.5 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 text-zinc-300 hover:text-white text-xs font-semibold flex items-center justify-between transition-all cursor-pointer"
                title="Dispatch Android Intent specifically targeting com.nuvio.app"
              >
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-zinc-400" />
                  <span>Target com.nuvio.app</span>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
              </button>

              {/* Android TV Play / Resume Trigger */}
              <button
                onClick={() => handleLaunchTV(canResume ? 'resume' : 'play')}
                className="py-2.5 px-3.5 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 text-zinc-300 hover:text-white text-xs font-semibold flex items-center justify-between transition-all cursor-pointer"
                title="Trigger playback on Android TV / FireStick"
              >
                <div className="flex items-center gap-2">
                  <Tv className="w-4 h-4 text-amber-400" />
                  <span>{canResume ? 'Resume on Nuvio TV' : 'Launch Nuvio TV'}</span>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
              </button>
            </div>

            {/* Additional Links */}
            <div className="flex items-center justify-between px-1 text-[11px] text-zinc-500 pt-1">
              <span>Fallbacks:</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowTechContract(!showTechContract)}
                  className="hover:text-amber-300 underline underline-offset-2 transition-colors cursor-pointer flex items-center gap-1 text-zinc-400"
                >
                  <FileCode className="w-3 h-3" />
                  <span>Integration Details</span>
                  {showTechContract ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <span>·</span>
                <a
                  href={handoff.webCompanionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-amber-300 underline underline-offset-2 transition-colors"
                >
                  Web Portal ↗
                </a>
              </div>
            </div>
          </div>

          {/* Collapsible Technical Integration Architecture Contract */}
          {showTechContract && (
            <div className="p-3.5 rounded-xl bg-black/60 border border-white/10 text-xs flex flex-col gap-2.5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-bold text-zinc-200 flex items-center gap-1.5 font-mono text-[11px]">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                  Nuvio Mobile Integration Architecture
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  package: {contractReport.installedPackage}
                </span>
              </div>

              <div className="space-y-1.5 text-[11px] text-zinc-300">
                <p>
                  <strong className="text-white">Direct Stream Selector Handoff:</strong>{' '}
                  Pineapple Plus passes an explicit Android deep-link URI (<code>nuvio://play?id=...</code>) directly to Nuvio Mobile (<code>com.nuvio.app</code>).
                  This bypasses the metadata resolution screen and launches directly into the stream selector.
                </p>
                <p>
                  <strong className="text-white">Metadata Resolution Safety:</strong>{' '}
                  By passing the numeric TMDB ID as the primary identifier (with optional IMDb ID in query parameters), Nuvio resolves stream scrapers cleanly without triggering the "No addon provides meta for this content" error.
                </p>
                <div className="p-2 rounded bg-zinc-900/80 border border-white/5 font-mono text-[10px] text-zinc-400 space-y-0.5">
                  <span className="text-amber-400 block font-semibold">Active Deep Link Contract:</span>
                  <div>Direct URI: {handoff.directPlaySchemeUri}</div>
                  <div>Content ID: {handoff.contentId} ({handoff.contentType})</div>
                  {isEpisode && <div>Season: {handoff.seasonNumber} · Episode: {handoff.episodeNumber}</div>}
                  <div>Flags: 0x10000000 (FLAG_ACTIVITY_NEW_TASK)</div>
                </div>
              </div>
            </div>
          )}

          {/* Dynamic Feedback Banner */}
          {launchStatus === 'dispatching' && (
            <div className="p-3 rounded-xl bg-blue-950/40 border border-blue-400/20 text-xs text-blue-200 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
              <span>Validating deep link and dispatching handoff to Nuvio...</span>
            </div>
          )}

          {launchStatus === 'dispatched_unverified' && (
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-200 flex flex-col gap-2">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Handoff Dispatched to Nuvio Mobile</span>
              </div>
              <p className="text-[11px] text-emerald-200/90 leading-relaxed">
                {statusMessage || 'Explicit play deep link dispatched to Nuvio Mobile. Launching stream selector...'}
              </p>

              {/* User Verification Feedback Options */}
              <div className="pt-2 border-t border-emerald-500/20 flex flex-col gap-1.5">
                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                  Verify What Opened in Nuvio:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => {
                      setLaunchStatus('verified_screen');
                      setStatusMessage(`Verified: Stream selector opened for "${handoff.title}".`);
                    }}
                    className="px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    Opened Stream Selector
                  </button>
                  <button
                    onClick={() => {
                      setLaunchStatus('wrong_screen');
                      setStatusMessage('Nuvio opened a different screen. Use the 1-click copied title to search directly in Nuvio.');
                    }}
                    className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-[11px] transition-colors cursor-pointer"
                  >
                    Opened Wrong Screen
                  </button>
                  {isEpisode && (
                    <button
                      onClick={() => {
                        setLaunchStatus('wrong_episode');
                        setStatusMessage(`Wrong episode opened. Pineapple dispatched S${handoff.seasonNumber}E${handoff.episodeNumber} (ID: ${handoff.contentId}). Paste the copied query in Nuvio search.`);
                      }}
                      className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-[11px] transition-colors cursor-pointer"
                    >
                      Wrong Episode
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {launchStatus === 'verified_screen' && (
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-0.5">
                <span className="font-bold text-emerald-300">Screen Verified</span>
                <span className="text-[11px] text-emerald-200/90 leading-relaxed">
                  {statusMessage || 'Nuvio opened to the target title. Tap the native Play button in Nuvio to start your installed add-on scrapers.'}
                </span>
              </div>
            </div>
          )}

          {launchStatus === 'wrong_screen' && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-bold text-amber-300">Wrong Screen Opened in Nuvio</span>
                  <span className="text-[11px] text-amber-200/90 leading-relaxed">
                    {statusMessage}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1 border-t border-amber-500/20">
                <button
                  onClick={handleCopy}
                  className="px-2.5 py-1 rounded-md bg-amber-400 text-black font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy "{handoff.searchQuery}"</span>
                </button>
                <button
                  onClick={() => handleLaunchMobilePackage('play')}
                  className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  Retry via Intent URI
                </button>
              </div>
            </div>
          )}

          {launchStatus === 'wrong_episode' && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-bold text-amber-300">Episode Selection Mismatch</span>
                  <span className="text-[11px] text-amber-200/90 leading-relaxed">
                    {statusMessage}
                  </span>
                </div>
              </div>
              <button
                onClick={handleCopy}
                className="self-start px-2.5 py-1 rounded-md bg-amber-400 text-black font-bold text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Copy "{handoff.searchQuery}" to Clipboard</span>
              </button>
            </div>
          )}

          {launchStatus === 'invalid_deep_link' && (
            <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <span className="font-bold text-red-300">Deep Link Validation Failed</span>
                <span className="text-[11px] text-red-200/90 leading-relaxed">{statusMessage}</span>
              </div>
            </div>
          )}

          {launchStatus === 'dispatch_failed' && (
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{statusMessage || 'Failed to dispatch handoff.'}</span>
            </div>
          )}

          {launchStatus === 'not_installed' && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {statusMessage || 'Nuvio app was not detected on this device.'}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-1 pt-2 border-t border-amber-500/20">
                <a
                  href={handoff.apkDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 rounded-lg bg-amber-400 text-black font-bold text-[11px] flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Nuvio APK</span>
                </a>
                <a
                  href={handoff.githubReleasesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-400 hover:text-white text-[11px] underline"
                >
                  GitHub Releases ↗
                </a>
              </div>
            </div>
          )}

          {launchStatus === 'non_android' && (
            <div className="p-3 rounded-xl bg-zinc-900 border border-white/10 text-xs text-zinc-300 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
