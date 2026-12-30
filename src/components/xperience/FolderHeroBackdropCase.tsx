import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  markDynamicCoverError,
  markDynamicCoverLoaded,
  revalidateDynamicCovers,
  useDynamicCover
} from '../../hooks/useDynamicCover.js';
import {
  buildHeroBoundaryVars,
  usePosterColorGlow
} from '../../hooks/usePosterColorGlow.js';
import { STANDARD_NORMAL_PALETTE } from '../../utils/trendingTheme.js';
import { useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';

interface FolderHeroBackdropCaseProps {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  primaryBackdropUrl?: string | null;
  secondaryBackdropUrl?: string | null;
  tertiaryBackdropUrl?: string | null;
  logoUrl?: string | null;
  visible?: boolean;
}

export const FolderHeroBackdropCase: React.FC<FolderHeroBackdropCaseProps> = ({
  title,
  eyebrow,
  subtitle,
  primaryBackdropUrl,
  secondaryBackdropUrl,
  tertiaryBackdropUrl,
  logoUrl,
  visible = true
}) => {
  const cleanPrimary = (primaryBackdropUrl || '').trim();
  const cleanSecondary =
    secondaryBackdropUrl && secondaryBackdropUrl.trim() !== cleanPrimary
      ? secondaryBackdropUrl.trim()
      : '';
  const cleanTertiary =
    tertiaryBackdropUrl &&
    tertiaryBackdropUrl.trim() !== cleanPrimary &&
    tertiaryBackdropUrl.trim() !== cleanSecondary
      ? tertiaryBackdropUrl.trim()
      : '';
  const cleanLogo = (logoUrl || '').trim();

  const primary = useDynamicCover(cleanPrimary);
  const secondary = useDynamicCover(cleanSecondary);
  const tertiary = useDynamicCover(cleanTertiary);
  const logo = useDynamicCover(cleanLogo);

  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [secondaryFailed, setSecondaryFailed] = useState(false);
  const [tertiaryFailed, setTertiaryFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setPrimaryFailed(false);
  }, [primary.src]);

  useEffect(() => {
    setSecondaryFailed(false);
  }, [secondary.src]);

  useEffect(() => {
    setTertiaryFailed(false);
  }, [tertiary.src]);

  useEffect(() => {
    setLogoFailed(false);
  }, [logo.src]);

  useEffect(() => {
    if (!visible) return;
    const urls = [cleanPrimary, cleanSecondary, cleanTertiary, cleanLogo].filter(Boolean);
    if (urls.length > 0) {
      revalidateDynamicCovers(urls, { minIntervalMs: 0 }).catch(() => {});
    }
  }, [visible, cleanPrimary, cleanSecondary, cleanTertiary, cleanLogo]);

  const fallbackCinematicBackdrop = 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=1920&auto=format&fit=crop';
  const activeSrc =
    primary.src && !primaryFailed
      ? primary.src
      : secondary.src && !secondaryFailed
      ? secondary.src
      : tertiary.src && !tertiaryFailed
      ? tertiary.src
      : fallbackCinematicBackdrop;

  const activeOriginalUrl =
    primary.src && !primaryFailed
      ? primary.originalUrl
      : secondary.src && !secondaryFailed
      ? secondary.originalUrl
      : tertiary.src && !tertiaryFailed
      ? tertiary.originalUrl
      : fallbackCinematicBackdrop;

  const { glowRef, palette } = usePosterColorGlow<HTMLDivElement>({
    src: activeSrc,
    fallbackSrc: secondary.src || tertiary.src || fallbackCinematicBackdrop
  });

  const caseGlowStyle = useMemo(
    () => buildHeroBoundaryVars(palette || STANDARD_NORMAL_PALETTE),
    [palette]
  );

  const isStagnant =
    primaryFailed ||
    secondaryFailed ||
    tertiaryFailed ||
    primary.status === 'error';

  const handleStagnantRetry = useCallback(
    (_nonce: string, meta?: { isForceAll?: boolean }) => {
      setPrimaryFailed(false);
      setSecondaryFailed(false);
      setTertiaryFailed(false);
      setLogoFailed(false);
      if (!meta?.isForceAll) {
        const urls = [cleanPrimary, cleanSecondary, cleanTertiary, cleanLogo].filter(Boolean);
        if (urls.length > 0) {
          void revalidateDynamicCovers(urls, { force: true });
        }
      }
    },
    [cleanPrimary, cleanSecondary, cleanTertiary, cleanLogo]
  );

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${cleanPrimary}|${cleanSecondary}|${cleanLogo}`
  );

  if (!visible) return null;

  const handleLoad = () => {
    if (activeOriginalUrl) {
      markDynamicCoverLoaded(activeOriginalUrl);
    }
  };

  const handleError = () => {
    if (activeOriginalUrl) {
      markDynamicCoverError(activeOriginalUrl);
    }
    if (primary.src && !primaryFailed) {
      setPrimaryFailed(true);
    } else if (secondary.src && !secondaryFailed) {
      setSecondaryFailed(true);
    } else if (tertiary.src && !tertiaryFailed) {
      setTertiaryFailed(true);
    }
  };

  const showLogo = Boolean(logo.src && !logoFailed);

  return (
    <div className="relative w-full px-3 sm:px-6 pt-2 sm:pt-3 pb-1">
      {/* Outer Ambient Glow Aura */}
      <div
        aria-hidden="true"
        style={caseGlowStyle}
        className="pointer-events-none absolute inset-x-8 -top-1 -bottom-2 rounded-[34px] hero-bleed-glow blur-2xl opacity-75 -z-10"
      />

      {/* Frosted Glass Enclosed Glowing Case */}
      <div
        ref={glowRef}
        style={caseGlowStyle}
        className="relative overflow-hidden rounded-[24px] sm:rounded-[32px] p-2 sm:p-3 hero-glass-shell hero-glow-boundary"
      >
        {/* Ambient diffused backdrop bleed through the frosted glass frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45 blur-2xl scale-110"
          style={{
            backgroundImage: `url("${activeSrc}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center'
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.08] via-black/20 to-black/45"
        />

        {/* Enclosed Widescreen TV Backdrop Viewport (Natural 16:9 / 16:8 proportions, never squished) */}
        <div className="relative w-full aspect-[16/9] sm:aspect-[16/8.2] min-h-[220px] sm:min-h-[340px] md:min-h-[420px] lg:min-h-[500px] xl:min-h-[560px] max-h-[68vh] rounded-[16px] sm:rounded-[22px] overflow-hidden hero-glass-viewport border border-white/[0.18] bg-[#08090f]">
          <img
            src={activeSrc}
            alt={title}
            data-poster-managed="true"
            data-poster-stagnant={isStagnant ? 'true' : undefined}
            referrerPolicy="no-referrer"
            onLoad={handleLoad}
            onError={handleError}
            className="w-full h-full object-cover object-center brightness-[1.04] contrast-[1.03]"
          />

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#050507]/85 via-[#050507]/15 to-transparent pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#050507]/75 via-[#050507]/20 to-transparent pointer-events-none"
          />

          <div className="absolute inset-x-5 sm:inset-x-8 bottom-4 sm:bottom-7 flex items-end justify-between gap-4 pointer-events-none">
            <div className="min-w-0 space-y-2">
              {eyebrow && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl hero-frosted-chip text-[11px] sm:text-xs font-mono uppercase tracking-[0.14em] text-amber-300">
                  {eyebrow}
                </div>
              )}
              {showLogo ? (
                <img
                  src={logo.src}
                  alt={title}
                  data-poster-managed="true"
                  referrerPolicy="no-referrer"
                  onLoad={() => {
                    if (logo.originalUrl) markDynamicCoverLoaded(logo.originalUrl);
                  }}
                  onError={() => {
                    if (logo.originalUrl) markDynamicCoverError(logo.originalUrl);
                    setLogoFailed(true);
                  }}
                  className="max-h-12 sm:max-h-16 md:max-h-20 lg:max-h-24 w-auto max-w-[260px] sm:max-w-[360px] lg:max-w-[440px] object-contain object-left drop-shadow-[0_4px_16px_rgba(0,0,0,0.92)]"
                />
              ) : (
                <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black font-display text-white tracking-tight truncate drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-xs sm:text-sm lg:text-base text-stone-200/90 truncate max-w-3xl drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
