import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BrandStub, BrandCategory } from '../../types/brands.js';
import { BrandTile } from './BrandTile.js';
import { Link } from '../../router/index.js';

interface BrandTileRowProps {
  id?: string;
  title: string;
  subtitle?: string;
  category: BrandCategory;
  brands: BrandStub[];
  onSelectBrand: (brand: BrandStub) => void;
  actionLabel?: string;
  actionRoute?: string;
  className?: string;
}

export const BrandTileRow: React.FC<BrandTileRowProps> = ({
  id,
  title,
  subtitle,
  brands,
  onSelectBrand,
  actionLabel,
  actionRoute,
  className = ''
}) => {
  const rowRef = useRef<HTMLDivElement>(null);

  const handleScroll = (direction: 'left' | 'right') => {
    if (rowRef.current) {
      const scrollAmount = direction === 'left' ? -520 : 520;
      rowRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  return (
    <section id={id} className={`py-5 px-4 sm:px-8 group/row relative z-0 isolate ${className}`}>
      {/* Clean Editorial Header */}
      <div className="flex items-end justify-between gap-4 mb-3.5">
        <div>
          <h2 className="text-lg sm:text-xl font-bold font-display text-white tracking-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-stone-400 mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {actionLabel && actionRoute && (
            <Link
              to={actionRoute}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors"
            >
              <span>{actionLabel}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          )}
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleScroll('left')}
              className="w-8 h-8 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-surface)] text-stone-300 hover:text-amber-300 border border-white/[0.1] hover:border-amber-400/40 flex items-center justify-center transition-colors cursor-pointer"
              aria-label={`Scroll ${title} left`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleScroll('right')}
              className="w-8 h-8 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-surface)] text-stone-300 hover:text-amber-300 border border-white/[0.1] hover:border-amber-400/40 flex items-center justify-center transition-colors cursor-pointer"
              aria-label={`Scroll ${title} right`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Carousel */}
      <div
        ref={rowRef}
        className="flex items-center gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth py-2 -my-2 px-0.5"
      >
        {brands.map(brand => (
          <BrandTile
            key={brand.id}
            brand={brand}
            onClick={onSelectBrand}
          />
        ))}
      </div>
    </section>
  );
};
