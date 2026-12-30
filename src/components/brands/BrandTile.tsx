import React from 'react';
import { BrandStub } from '../../types/brands.js';
import { BrandLogo } from './BrandLogos.js';

interface BrandTileProps {
  brand: BrandStub;
  onClick: (brand: BrandStub) => void;
  className?: string;
}

export const BrandTile: React.FC<BrandTileProps> = ({ brand, onClick, className = '' }) => {
  return (
    <button
      type="button"
      data-nav-item="true"
      onClick={() => onClick(brand)}
      title={`Explore ${brand.name}`}
      className={`group relative flex-none w-[152px] sm:w-[190px] md:w-[218px] lg:w-[230px] aspect-[16/9] rounded-xl overflow-hidden cursor-pointer transition-all duration-300 transform-gpu hover:scale-105 shadow-xl shadow-black/70 bg-gradient-to-b from-[#252836] via-[#1a1d29] to-[#0c0e16] border-2 border-white/[0.12] hover:border-white hover:shadow-[0_0_28px_rgba(0,114,245,0.55)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white focus-visible:scale-105 focus-visible:border-white ${className}`}
    >
      {/* Background Brand Ambient Gradient */}
      <div className={`absolute inset-0 bg-gradient-to-br ${brand.gradient} opacity-25 group-hover:opacity-60 transition-opacity duration-300`} />
      
      {/* Glossy radial highlight */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-white/10 via-transparent to-transparent opacity-50 group-hover:opacity-90 transition-opacity" />

      {/* Centered Logo / Wordmark with Disney+ 3D Pop */}
      <div className="relative z-10 w-full h-full flex items-center justify-center p-3 sm:p-4 text-white transition-transform duration-300 group-hover:scale-110">
        <BrandLogo brandId={brand.id} className="h-8 sm:h-10 md:h-11 w-auto max-w-[85%] object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]" />
      </div>

      {/* Diagonal Shine Sweep on Hover */}
      <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden rounded-xl">
        <div className="w-1/2 h-full bg-gradient-to-r from-transparent via-white/15 to-transparent skew-x-12 -translate-x-[180%] group-hover:translate-x-[300%] transition-transform duration-1000 ease-out" />
      </div>
    </button>
  );
};
