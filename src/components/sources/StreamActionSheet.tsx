import React, { useEffect } from 'react';
import {
  X,
  Play,
  ExternalLink,
  Copy,
  Check,
  Wand2,
  Download,
  Smartphone
} from 'lucide-react';
import { AddonStreamItem } from '../../types/index.js';
import { classifyStream, formatStreamSummary } from '../../utils/streamSourceSelection.js';
import { unwrapExternalStreamUrl } from '../../utils/externalPlayers.js';

interface StreamActionSheetProps {
  stream: AddonStreamItem | null;
  copied: boolean;
  onClose: () => void;
  onPlay: (stream: AddonStreamItem, options?: { inNewTab?: boolean; transmux?: boolean }) => void;
  onOpenVlc: (stream: AddonStreamItem) => void;
  onOpenNuvio: () => void;
  onCopyUrl: (stream: AddonStreamItem) => void;
}

export const StreamActionSheet: React.FC<StreamActionSheetProps> = ({
  stream,
  copied,
  onClose,
  onPlay,
  onOpenVlc,
  onOpenNuvio,
  onCopyUrl
}) => {
  useEffect(() => {
    if (!stream) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [stream, onClose]);

  if (!stream) return null;

  const info = classifyStream(stream);
  const summary = formatStreamSummary(stream);
  const rawTarget = stream.directUrl || stream.url || stream.embedUrl || '';
  const cleanTargetUrl = unwrapExternalStreamUrl(rawTarget) || rawTarget;
  const canOpenVlc =
    Boolean(stream.directUrl || stream.url) &&
    !info.isMagnet &&
    !info.isDownloadMirror &&
    !info.isNuvioCompanion &&
    stream.format !== 'iframe';
  const canTransmux =
    Boolean(stream.directUrl || stream.url) &&
    !info.isMagnet &&
    !info.isDownloadMirror &&
    !info.isNuvioCompanion &&
    stream.format !== 'iframe';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Stream actions for ${summary.primaryTitle}`}
        onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#11131a] border-t sm:border border-white/[0.12] shadow-2xl overflow-hidden pb-safe"
      >
        {/* Mobile bottom sheet drag handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-white/20" aria-hidden="true" />
        </div>

        {/* Sheet Header */}
        <div className="px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--accent-pineapple)]">
              <span className="font-bold">{summary.qualityDisplay}</span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="text-zinc-300">{summary.modeLabel}</span>
              {summary.cacheLabel && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="text-emerald-400">{summary.cacheLabel}</span>
                </>
              )}
            </div>
            <h2 className="text-base font-bold text-white truncate">{summary.primaryTitle}</h2>
            {summary.specs.length > 0 && (
              <p className="text-xs text-zinc-400 truncate">{summary.specs.join(' · ')}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stream actions"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Actions List */}
        <div className="p-4 flex flex-col gap-2">
          {info.isDownloadMirror ? (
            <a
              href={stream.url || stream.embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="w-full min-h-[48px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold flex items-center gap-3 transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Open External Mirror</span>
            </a>
          ) : info.isNuvioCompanion ? (
            <button
              type="button"
              onClick={() => {
                onOpenNuvio();
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold flex items-center gap-3 cursor-pointer transition-colors"
            >
              <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Open in Nuvio Companion</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onPlay(stream, info.isMkv && !info.isMagnet ? { transmux: true } : undefined);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--accent-pineapple)] hover:bg-[var(--accent-pineapple-bright)] text-zinc-950 text-sm font-bold flex items-center gap-3 cursor-pointer transition-colors"
            >
              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
              <span>Play in Built-in Player</span>
            </button>
          )}

          {canTransmux && (
            <button
              type="button"
              onClick={() => {
                onPlay(stream, { transmux: true });
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-100 text-sm font-semibold flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-3">
                <Wand2 className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                <span>Play with FFmpeg Transmux</span>
              </span>
              <span className="text-[11px] font-mono text-zinc-400">MKV / AC3 Fix</span>
            </button>
          )}

          {canOpenVlc && (
            <button
              type="button"
              onClick={() => {
                onOpenVlc(stream);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-orange-200 text-sm font-semibold flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-3">
                <ExternalLink className="w-4 h-4 text-orange-300 shrink-0" aria-hidden="true" />
                <span>Open in VLC Player</span>
              </span>
              <span className="text-[11px] font-mono text-orange-300/80">HDR / 4K</span>
            </button>
          )}

          {stream.isBrowserPlayable && (stream.url || stream.embedUrl) && (
            <button
              type="button"
              onClick={() => {
                onPlay(stream, { inNewTab: true });
                onClose();
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-100 text-sm font-semibold flex items-center gap-3 cursor-pointer transition-colors"
            >
              <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
              <span>Open Player in New Tab</span>
            </button>
          )}

          {cleanTargetUrl && (
            <button
              type="button"
              onClick={() => onCopyUrl(stream)}
              className="w-full min-h-[48px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-100 text-sm font-semibold flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-3">
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                )}
                <span>{copied ? 'Stream URL Copied' : info.isMagnet ? 'Copy Magnet Link' : 'Copy Stream URL'}</span>
              </span>
            </button>
          )}

          {summary.secondaryFilename && (
            <div className="mt-1 px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.06] text-[11px] font-mono text-zinc-400 break-all">
              {summary.secondaryFilename}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
