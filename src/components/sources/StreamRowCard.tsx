import React from 'react';
import { MoreVertical, AlertTriangle } from 'lucide-react';
import { AddonStreamItem } from '../../types/index.js';
import {
  NuvioSpecTag,
  classifyStream,
  extractNuvioSpecTags,
  formatStreamSummary
} from '../../utils/streamSourceSelection.js';

interface StreamRowCardProps {
  stream: AddonStreamItem;
  onPlay: (stream: AddonStreamItem, options?: { inNewTab?: boolean; transmux?: boolean }) => void;
  onOpenNuvio: () => void;
  onOpenActions: (stream: AddonStreamItem) => void;
}

function getTagClassName(tone: NuvioSpecTag['tone']): string {
  switch (tone) {
    case 'resolution':
      return 'bg-sky-500 text-white';
    case 'source':
      return 'bg-amber-400 text-zinc-950';
    case 'hdr':
      return 'bg-violet-500 text-white';
    case 'audio':
      return 'bg-rose-500 text-white';
    case 'codec':
      return 'bg-emerald-500 text-zinc-950';
    case 'cached':
      return 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
    case 'size':
      return 'bg-[#171920] text-zinc-100 border border-white/[0.16]';
    default:
      return 'bg-[#171920] text-zinc-300 border border-white/[0.12]';
  }
}

export const StreamRowCard: React.FC<StreamRowCardProps> = ({
  stream,
  onPlay,
  onOpenNuvio,
  onOpenActions
}) => {
  const info = classifyStream(stream);
  const summary = formatStreamSummary(stream);
  const tags = extractNuvioSpecTags(stream);
  const isBlocked = !info.isHealthy;

  const handlePrimaryClick = () => {
    if (info.isDownloadMirror) {
      const href = stream.url || stream.embedUrl;
      if (href) {
        const a = document.createElement('a');
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      }
      return;
    }
    if (info.isNuvioCompanion) {
      onOpenNuvio();
      return;
    }
    if (info.isMkv && !info.isMagnet) {
      onPlay(stream, { transmux: true });
      return;
    }
    onPlay(stream);
  };

  const conciseSublineParts: string[] = [];
  const pushSubPart = (part?: string) => {
    const clean = (part || '').trim();
    if (!clean) return;
    if (conciseSublineParts.some(existing => existing.toLowerCase() === clean.toLowerCase())) return;
    conciseSublineParts.push(clean);
  };
  if (summary.hostLabel && summary.hostLabel.toLowerCase() !== summary.primaryTitle.toLowerCase()) {
    pushSubPart(summary.hostLabel);
  }
  if (summary.addonOrigin && summary.addonOrigin.toLowerCase() !== summary.primaryTitle.toLowerCase()) {
    pushSubPart(summary.addonOrigin);
  }
  if (stream.languageLabel) {
    pushSubPart(stream.languageLabel);
  } else if (stream.audioLanguages && stream.audioLanguages.length > 0) {
    pushSubPart(stream.audioLanguages.slice(0, 3).join(', '));
  }
  if (conciseSublineParts.length === 0) {
    pushSubPart(summary.modeLabel);
  }

  return (
    <article
      className={`relative min-w-0 overflow-hidden rounded-2xl border transition-colors bg-[#111318] hover:bg-[#171a22] ${
        isBlocked
          ? 'border-white/[0.05] opacity-70'
          : 'border-white/[0.08] hover:border-white/[0.16]'
      }`}
    >
      {/* Full-card clickable button to play immediately (non-nested sibling to options trigger) */}
      <button
        type="button"
        onClick={handlePrimaryClick}
        aria-label={`Play ${summary.primaryTitle} ${summary.qualityDisplay} ${summary.modeLabel}`}
        className="w-full min-w-0 p-4 pr-12 text-left flex flex-col gap-2 cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        {/* Title Row */}
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span className="text-[15px] font-bold text-white leading-snug break-words">
            {summary.primaryTitle}
          </span>
          {isBlocked && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Restricted Host</span>
            </span>
          )}
        </div>

        {/* Concise Readable Release Description */}
        {summary.secondaryFilename && (
          <p className="text-[13px] text-zinc-300/90 leading-relaxed break-words line-clamp-2 sm:line-clamp-3">
            {summary.secondaryFilename}
          </p>
        )}

        {/* Muted Host / Provider / Language Subline */}
        <p className="text-xs text-zinc-400 leading-snug truncate">
          {conciseSublineParts.join(' · ')}
        </p>

        {/* Bottom Nuvio-Style Spec Tags */}
        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 min-w-0 max-w-full">
            {tags.map((tag, idx) => (
              <span
                key={`${tag.label}-${idx}`}
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold tabular-nums leading-tight whitespace-nowrap ${getTagClassName(
                  tag.tone
                )}`}
              >
                {tag.label}
              </span>
            ))}
          </div>
        )}
      </button>

      {/* Quiet Top-Right Secondary Actions Trigger */}
      <button
        type="button"
        onClick={() => onOpenActions(stream)}
        aria-label={`More options for ${summary.primaryTitle} (${summary.qualityDisplay})`}
        title="Open in VLC, FFmpeg Transmux, or Copy Link"
        className="absolute top-2.5 right-2.5 min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer transition-colors"
      >
        <MoreVertical className="w-4 h-4" aria-hidden="true" />
      </button>
    </article>
  );
};
