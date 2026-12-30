import React from 'react';
import { Film, Clapperboard, Sparkles } from 'lucide-react';

interface ProfileAvatarProps {
  avatar?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  avatar = 'pineapple',
  name,
  size = 'md',
  className = ''
}) => {
  const sizeMap = {
    sm: 'w-7 h-7 text-xs',
    md: 'w-9 h-9 text-sm',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-24 h-24 text-2xl'
  };

  const iconSizeMap = {
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-7 h-7',
    xl: 'w-12 h-12'
  };

  const isPineapple = avatar === 'pineapple' || name.toLowerCase().includes('pineapple');
  const isCinema = avatar === 'film-reel' || name.toLowerCase().includes('cinema');
  const isDirector = avatar === 'director' || name.toLowerCase().includes('director');

  if (isPineapple) {
    return (
      <div
        className={`relative rounded-xl overflow-hidden flex items-center justify-center font-bold tracking-wider text-black bg-gradient-to-br from-amber-300 via-amber-400 to-emerald-600 shadow-md shadow-amber-950/40 border border-amber-300/30 shrink-0 ${sizeMap[size]} ${className}`}
        title={name}
      >
        {/* Stylized geometric pineapple emblem */}
        <svg
          viewBox="0 0 24 24"
          className={`${iconSizeMap[size]} fill-none stroke-current stroke-2`}
        >
          {/* Pineapple crown leaves */}
          <path d="M12 2C10.5 4 10.5 6 12 7C13.5 6 13.5 4 12 2Z" fill="currentColor" opacity="0.9" />
          <path d="M9 3C8 4.5 9 6.5 10.5 7.5" strokeLinecap="round" />
          <path d="M15 3C16 4.5 15 6.5 13.5 7.5" strokeLinecap="round" />
          {/* Pineapple body */}
          <rect x="7" y="7" width="10" height="14" rx="5" fill="currentColor" opacity="0.3" stroke="currentColor" />
          {/* Diamond texture cuts */}
          <path d="M8 11L16 17" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M16 11L8 17" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (isCinema) {
    return (
      <div
        className={`rounded-xl overflow-hidden flex items-center justify-center text-white bg-gradient-to-br from-teal-700 via-emerald-800 to-slate-900 border border-emerald-400/30 shrink-0 ${sizeMap[size]} ${className}`}
        title={name}
      >
        <Film className={iconSizeMap[size]} />
      </div>
    );
  }

  if (isDirector) {
    return (
      <div
        className={`rounded-xl overflow-hidden flex items-center justify-center text-amber-300 bg-gradient-to-br from-zinc-800 via-stone-900 to-black border border-amber-500/30 shrink-0 ${sizeMap[size]} ${className}`}
        title={name}
      >
        <Clapperboard className={iconSizeMap[size]} />
      </div>
    );
  }

  // Fallback initial avatar
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase())
    .join('') || 'U';

  return (
    <div
      className={`rounded-xl overflow-hidden flex items-center justify-center font-bold text-white bg-gradient-to-br from-emerald-800 to-zinc-900 border border-white/10 shrink-0 ${sizeMap[size]} ${className}`}
      title={name}
    >
      <span>{initials}</span>
    </div>
  );
};
