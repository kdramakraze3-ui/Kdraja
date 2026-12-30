import React, { useEffect, useState, useRef } from 'react';
import { DynamicEventStatus } from '../../types/index.js';

interface EventCountdownProps {
  releaseDate: string | null;
  releaseTimestampUtc?: string | null;
  status: DynamicEventStatus;
  accentColor: string;
  region?: string;
  compact?: boolean;
  onExpired?: () => void;
}

interface TimeBreakdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

function computeRemaining(targetIso: string | null, targetTimestampUtc?: string | null): TimeBreakdown {
  if (!targetIso && !targetTimestampUtc) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const isoTarget = targetTimestampUtc || `${targetIso}T00:00:00Z`;
  const targetMs = Date.parse(isoTarget);
  if (isNaN(targetMs)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, expired: false };
}

export const EventCountdown: React.FC<EventCountdownProps> = ({
  releaseDate,
  releaseTimestampUtc,
  status,
  accentColor,
  region,
  compact = false,
  onExpired
}) => {
  const [remaining, setRemaining] = useState<TimeBreakdown>(() =>
    computeRemaining(releaseDate, releaseTimestampUtc)
  );
  const firedExpiredRef = useRef(false);

  useEffect(() => {
    firedExpiredRef.current = false;
    setRemaining(computeRemaining(releaseDate, releaseTimestampUtc));

    if (status !== 'upcoming' || (!releaseDate && !releaseTimestampUtc)) return;

    const intervalMs = remaining.days < 1 ? 1000 : 15000;
    const timer = setInterval(() => {
      const next = computeRemaining(releaseDate, releaseTimestampUtc);
      setRemaining(next);
      if (next.expired && !firedExpiredRef.current) {
        firedExpiredRef.current = true;
        onExpired?.();
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [releaseDate, releaseTimestampUtc, status, remaining.days < 1, onExpired]);

  if (status === 'live') {
    return (
      <div className={`flex items-center gap-2 font-mono text-xs font-semibold ${compact ? '' : 'py-1'}`}>
        <span style={{ color: accentColor }}>Trending #1 Live</span>
      </div>
    );
  }

  if (status === 'released' || remaining.expired) {
    return (
      <div className="flex items-center gap-2 font-mono text-xs font-semibold text-stone-300">
        <span style={{ color: accentColor }}>Released</span>
        {releaseDate && (
          <>
            <span className="text-stone-600">·</span>
            <span className="tabular-nums text-stone-400">{releaseDate}</span>
          </>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <div className="flex items-baseline gap-1.5 font-mono tabular-nums text-xs font-bold" style={{ color: accentColor }}>
        <span>{remaining.days}d</span>
        <span className="text-stone-400">{String(remaining.hours).padStart(2, '0')}h</span>
        <span className="text-stone-400">{String(remaining.minutes).padStart(2, '0')}m</span>
      </div>
    );
  }

  const formattedDate = releaseDate
    ? new Date(`${releaseDate}T12:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      })
    : 'TBA';

  const units: Array<{ value: string; label: string }> = [
    { value: String(remaining.days), label: remaining.days === 1 ? 'Day' : 'Days' },
    { value: String(remaining.hours).padStart(2, '0'), label: 'Hrs' },
    { value: String(remaining.minutes).padStart(2, '0'), label: 'Min' }
  ];

  if (remaining.days < 1) {
    units.push({ value: String(remaining.seconds).padStart(2, '0'), label: 'Sec' });
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline flex-wrap gap-6 sm:gap-8">
        {units.map(u => (
          <div key={u.label} className="flex items-baseline gap-1.5">
            <span
              className="text-4xl sm:text-5xl font-extrabold font-display tracking-tight tabular-nums leading-none drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]"
              style={{ color: accentColor }}
            >
              {u.value}
            </span>
            <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-stone-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {u.label}
            </span>
          </div>
        ))}
      </div>
      <div className="text-xs font-mono text-stone-200 tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
        {region && region !== 'GLOBAL' ? `${region} Premiere` : 'Release Date'} · {formattedDate}
      </div>
    </div>
  );
};
