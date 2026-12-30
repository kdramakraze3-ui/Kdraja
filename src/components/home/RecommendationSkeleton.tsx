import React from 'react';
import { Sparkles } from 'lucide-react';

interface RecommendationSkeletonProps {
  title?: string;
  subtitle?: string;
}

export const RecommendationSkeleton: React.FC<RecommendationSkeletonProps> = ({
  title = 'Recommended for You',
  subtitle = 'Curating personalized selections…'
}) => {
  return (
    <section className="py-6 px-4 sm:px-8 overflow-hidden select-none animate-pulse">
      <div className="flex items-end justify-between gap-4 mb-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400 animate-spin" style={{ animationDuration: '3s' }} />
            <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
              {title}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-stone-400 font-medium">
            {subtitle}
          </p>
        </div>
        <div className="h-5 w-24 bg-white/5 rounded-md" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
        {[0, 1, 2, 3, 4, 5].map(idx => (
          <div
            key={idx}
            className="flex flex-col gap-2 rounded-xl bg-stone-900/60 p-2 border border-white/[0.06]"
          >
            <div className="aspect-[2/3] w-full rounded-lg bg-gradient-to-br from-stone-800/80 to-stone-900/90 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.04] to-transparent -translate-x-full animate-[shimmer_1.8s_infinite]" />
              <div className="absolute top-2 left-2 h-4 w-12 rounded bg-white/10" />
            </div>
            <div className="h-3.5 w-3/4 bg-white/10 rounded" />
            <div className="h-2.5 w-1/2 bg-white/5 rounded" />
          </div>
        ))}
      </div>
    </section>
  );
};
