import React from 'react';
import { TrendingPalette } from '../../types/index.js';
import { usePosterColorGlow } from '../../hooks/usePosterColorGlow.js';

interface PosterGlowFrameProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string;
  fallbackSrc?: string;
  existingPalette?: TrendingPalette | null;
  children: React.ReactNode;
}

export const PosterGlowFrame: React.FC<PosterGlowFrameProps> = ({
  src,
  fallbackSrc,
  existingPalette,
  className = '',
  style,
  children,
  ...rest
}) => {
  const { glowRef, glowStyle } = usePosterColorGlow<HTMLDivElement>({
    src,
    fallbackSrc,
    existingPalette
  });

  return (
    <div
      ref={glowRef}
      style={{ ...glowStyle, ...style }}
      className={`border poster-glow-boundary ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};
