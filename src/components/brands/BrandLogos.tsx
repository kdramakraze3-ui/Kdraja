import React from 'react';

interface BrandLogoProps {
  brandId: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ brandId, className = 'h-10 w-auto' }) => {
  switch (brandId) {
    // ==========================================
    // STUDIOS
    // ==========================================
    case 'warner-bros':
      return (
        <svg viewBox="0 0 160 80" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="wbGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0066cc" />
              <stop offset="100%" stopColor="#002244" />
            </linearGradient>
            <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffd700" />
              <stop offset="100%" stopColor="#e5a100" />
            </linearGradient>
          </defs>
          <path
            d="M80 6 C50 6, 42 16, 42 36 C42 56, 58 72, 80 74 C102 72, 118 56, 118 36 C118 16, 110 6, 80 6 Z"
            fill="url(#wbGrad)"
            stroke="url(#goldGrad)"
            strokeWidth="3.5"
          />
          <text
            x="80"
            y="47"
            textAnchor="middle"
            fill="url(#goldGrad)"
            fontSize="30"
            fontWeight="900"
            fontFamily="Impact, sans-serif"
            fontStyle="italic"
            letterSpacing="-1"
          >
            WB
          </text>
        </svg>
      );

    case 'universal':
      return (
        <svg viewBox="0 0 200 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="100" cy="30" r="24" stroke="currentColor" strokeWidth="2.5" opacity="0.4" />
          <ellipse cx="100" cy="30" rx="24" ry="10" stroke="currentColor" strokeWidth="1.8" opacity="0.4" />
          <ellipse cx="100" cy="30" rx="14" ry="24" stroke="currentColor" strokeWidth="1.8" opacity="0.4" />
          <text
            x="100"
            y="37"
            textAnchor="middle"
            fill="currentColor"
            fontSize="18"
            fontWeight="900"
            letterSpacing="5"
            fontFamily="'Outfit', sans-serif"
          >
            UNIVERSAL
          </text>
        </svg>
      );

    case 'paramount':
      return (
        <svg viewBox="0 0 200 70" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          {/* Mountain Silhouette */}
          <path d="M100 12 L128 54 H72 Z" fill="currentColor" opacity="0.2" />
          <path d="M100 12 L112 36 L100 42 L88 36 Z" fill="currentColor" opacity="0.8" />
          {/* Arc of Stars */}
          {[-70, -50, -30, -10, 10, 30, 50, 70].map((deg, i) => {
            const rad = (deg * Math.PI) / 180;
            const cx = 100 + 44 * Math.sin(rad);
            const cy = 46 - 44 * Math.cos(rad);
            return <circle key={i} cx={cx} cy={cy} r="1.8" fill="#38bdf8" />;
          })}
          <text
            x="100"
            y="64"
            textAnchor="middle"
            fill="currentColor"
            fontSize="14"
            fontWeight="700"
            fontStyle="italic"
            fontFamily="'Playfair Display', Georgia, serif"
          >
            Paramount
          </text>
        </svg>
      );

    case 'sony-pictures':
      return (
        <svg viewBox="0 0 180 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="90"
            y="28"
            textAnchor="middle"
            fill="currentColor"
            fontSize="20"
            fontWeight="900"
            letterSpacing="6"
            fontFamily="'Outfit', sans-serif"
          >
            SONY
          </text>
          <text
            x="90"
            y="46"
            textAnchor="middle"
            fill="currentColor"
            fontSize="10"
            fontWeight="600"
            letterSpacing="4"
            opacity="0.8"
            fontFamily="'Plus Jakarta Sans', sans-serif"
          >
            PICTURES
          </text>
        </svg>
      );

    case '20th-century':
      return (
        <svg viewBox="0 0 180 70" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="90"
            y="26"
            textAnchor="middle"
            fill="#f59e0b"
            fontSize="24"
            fontWeight="900"
            fontFamily="'Outfit', sans-serif"
            letterSpacing="-0.5"
          >
            20th
          </text>
          <text
            x="90"
            y="42"
            textAnchor="middle"
            fill="currentColor"
            fontSize="11"
            fontWeight="800"
            letterSpacing="3"
            fontFamily="'Plus Jakarta Sans', sans-serif"
          >
            CENTURY
          </text>
          <text
            x="90"
            y="56"
            textAnchor="middle"
            fill="currentColor"
            fontSize="9"
            fontWeight="700"
            letterSpacing="5"
            opacity="0.8"
          >
            STUDIOS
          </text>
        </svg>
      );

    case 'disney':
      return (
        <svg viewBox="0 0 180 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="90"
            y="35"
            textAnchor="middle"
            fill="currentColor"
            fontSize="30"
            fontWeight="700"
            fontFamily="'Brush Script MT', 'Dancing Script', cursive, sans-serif"
            letterSpacing="1"
          >
            Disney
          </text>
          <text
            x="90"
            y="50"
            textAnchor="middle"
            fill="currentColor"
            fontSize="8"
            fontWeight="800"
            letterSpacing="4"
            opacity="0.8"
          >
            PICTURES
          </text>
        </svg>
      );

    case 'marvel':
      return (
        <div className="flex items-center justify-center">
          <div className="bg-[#e62429] px-3.5 py-1 text-white font-black tracking-tighter text-lg uppercase font-sans border border-red-500/30 shadow-md">
            MARVEL
          </div>
          <div className="bg-black/80 px-2 py-1 text-white/90 text-xs font-bold tracking-widest uppercase border border-white/10 ml-0.5">
            STUDIOS
          </div>
        </div>
      );

    case 'pixar':
      return (
        <svg viewBox="0 0 180 50" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="90"
            y="34"
            textAnchor="middle"
            fill="currentColor"
            fontSize="26"
            fontWeight="900"
            letterSpacing="8"
            fontFamily="'Times New Roman', Times, serif"
          >
            PIXAR
          </text>
          <text
            x="90"
            y="46"
            textAnchor="middle"
            fill="currentColor"
            fontSize="6.5"
            fontWeight="700"
            letterSpacing="4"
            opacity="0.7"
          >
            ANIMATION STUDIOS
          </text>
        </svg>
      );

    case 'lucasfilm':
    case 'star-wars':
    case 'starwars':
      return (
        <svg viewBox="0 0 160 70" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="80"
            y="30"
            textAnchor="middle"
            fill="currentColor"
            fontSize="24"
            fontWeight="900"
            fontFamily="Impact, Arial Black, sans-serif"
            letterSpacing="2"
          >
            STAR
          </text>
          <text
            x="80"
            y="56"
            textAnchor="middle"
            fill="currentColor"
            fontSize="24"
            fontWeight="900"
            fontFamily="Impact, Arial Black, sans-serif"
            letterSpacing="2"
          >
            WARS
          </text>
        </svg>
      );

    case 'national-geographic':
    case 'natgeo':
      return (
        <div className="flex items-center justify-center gap-2 text-white">
          <div className="w-3.5 h-7 border-[3.5px] border-[#ffcc00] shrink-0" />
          <div className="flex flex-col leading-[1.05] text-left">
            <span className="text-[10px] sm:text-[11px] font-black tracking-wider font-sans uppercase">NATIONAL</span>
            <span className="text-[10px] sm:text-[11px] font-black tracking-wider font-sans uppercase">GEOGRAPHIC</span>
          </div>
        </div>
      );

    case 'star':
      return (
        <div className="flex items-center justify-center">
          <span className="text-2xl font-black text-white tracking-widest font-sans uppercase">
            ST<span className="text-white">★</span>R
          </span>
        </div>
      );

    case 'dreamworks':
      return (
        <svg viewBox="0 0 190 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M45 28 C45 16 54 8 66 8 C57 12 52 20 52 28 C52 36 57 44 66 48 C54 48 45 40 45 28 Z" fill="#38bdf8" />
          <circle cx="58" cy="22" r="3" fill="#38bdf8" />
          <text
            x="115"
            y="32"
            textAnchor="middle"
            fill="currentColor"
            fontSize="17"
            fontWeight="800"
            letterSpacing="3"
            fontFamily="'Outfit', sans-serif"
          >
            DREAMWORKS
          </text>
          <text
            x="115"
            y="46"
            textAnchor="middle"
            fill="currentColor"
            fontSize="8"
            fontWeight="600"
            letterSpacing="4"
            opacity="0.8"
          >
            ANIMATION SKG
          </text>
        </svg>
      );

    case 'lionsgate':
      return (
        <svg viewBox="0 0 180 50" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="90"
            y="34"
            textAnchor="middle"
            fill="currentColor"
            fontSize="22"
            fontWeight="900"
            letterSpacing="6"
            fontFamily="'Arial Black', sans-serif"
          >
            LIONSGATE
          </text>
        </svg>
      );

    case 'a24':
      return (
        <div className="flex items-center justify-center">
          <span className="font-mono text-3xl font-black tracking-widest text-emerald-400">
            A24
          </span>
        </div>
      );

    case 'ghibli':
      return (
        <svg viewBox="0 0 180 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="50" cy="30" r="18" fill="#0ea5e9" opacity="0.2" />
          <path d="M42 22 C42 16 46 12 50 12 C54 12 58 16 58 22 C62 24 64 28 64 34 C64 42 56 46 50 46 C44 46 36 42 36 34 C36 28 38 24 42 22 Z" fill="#0ea5e9" />
          <text
            x="112"
            y="32"
            textAnchor="middle"
            fill="currentColor"
            fontSize="15"
            fontWeight="800"
            letterSpacing="2"
            fontFamily="'Outfit', sans-serif"
          >
            STUDIO GHIBLI
          </text>
          <text
            x="112"
            y="46"
            textAnchor="middle"
            fill="#38bdf8"
            fontSize="10"
            fontWeight="600"
            letterSpacing="4"
          >
            スタジオジブリ
          </text>
        </svg>
      );

    case 'dc':
    case 'dc-studios':
      return (
        <div className="w-11 h-11 rounded-full border-[2.5px] border-sky-400 flex items-center justify-center bg-blue-950/60 shadow">
          <span className="text-xl font-black tracking-tight text-white font-display">DC</span>
        </div>
      );

    case 'blumhouse':
    case 'blumhouse-productions':
      return (
        <div className="flex flex-col items-center leading-none">
          <span className="text-lg font-black tracking-[0.18em] text-red-500 font-display uppercase">BLUMHOUSE</span>
          <span className="text-[8px] font-bold tracking-[0.34em] text-zinc-400 uppercase mt-0.5">PRODUCTIONS</span>
        </div>
      );

    case 'focus-features':
    case 'focus':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-xl font-serif font-bold tracking-[0.18em] text-amber-300 uppercase">FOCUS</span>
          <span className="text-[9px] font-semibold tracking-[0.3em] text-zinc-300 uppercase">FEATURES</span>
        </div>
      );

    case 'searchlight':
    case 'searchlight-pictures':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-lg font-black tracking-[0.16em] text-yellow-300 font-display uppercase">SEARCHLIGHT</span>
          <span className="text-[8px] font-bold tracking-[0.34em] text-zinc-300 uppercase mt-0.5">PICTURES</span>
        </div>
      );

    // ==========================================
    // TV NETWORKS
    // ==========================================
    case 'hbo':
      return (
        <svg viewBox="0 0 140 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="32"
            y="42"
            textAnchor="middle"
            fill="currentColor"
            fontSize="38"
            fontWeight="900"
            letterSpacing="-2"
            fontFamily="'Arial Black', sans-serif"
          >
            H
          </text>
          <text
            x="64"
            y="42"
            textAnchor="middle"
            fill="currentColor"
            fontSize="38"
            fontWeight="900"
            letterSpacing="-2"
            fontFamily="'Arial Black', sans-serif"
          >
            B
          </text>
          <circle cx="106" cy="30" r="17" fill="currentColor" />
          <circle cx="106" cy="30" r="9" fill="#050b08" />
          <circle cx="106" cy="30" r="4.5" fill="currentColor" />
        </svg>
      );

    case 'showtime':
      return (
        <div className="flex items-center justify-center">
          <div className="w-11 h-11 rounded-full bg-red-600 flex items-center justify-center font-black text-white text-base tracking-tighter shadow-md">
            SHO
          </div>
          <span className="ml-2 font-black tracking-widest text-lg font-display text-white">
            SHOWTIME
          </span>
        </div>
      );

    case 'cbs':
      return (
        <svg viewBox="0 0 160 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          {/* Iconic CBS Eye */}
          <path d="M22 30 C30 20 46 20 54 30 C46 40 30 40 22 30 Z" stroke="currentColor" strokeWidth="4.5" fill="none" />
          <circle cx="38" cy="30" r="7" fill="currentColor" />
          <text
            x="105"
            y="39"
            textAnchor="middle"
            fill="currentColor"
            fontSize="30"
            fontWeight="900"
            letterSpacing="2"
            fontFamily="'Outfit', sans-serif"
          >
            CBS
          </text>
        </svg>
      );

    case 'abc':
      return (
        <div className="flex items-center justify-center gap-2">
          <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center font-bold text-lg tracking-tight font-sans">
            abc
          </div>
          <span className="font-extrabold text-xl tracking-wider font-display">NETWORK</span>
        </div>
      );

    case 'nbc':
      return (
        <div className="flex items-center justify-center gap-2">
          <div className="flex items-center">
            {['#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7'].map((c, i) => (
              <span
                key={i}
                className="w-2 h-7 rounded-full -ml-1 border border-black/60 shadow-sm"
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <span className="font-black text-2xl tracking-widest font-sans ml-2">NBC</span>
        </div>
      );

    case 'fox':
      return (
        <svg viewBox="0 0 140 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <text
            x="70"
            y="42"
            textAnchor="middle"
            fill="currentColor"
            fontSize="36"
            fontWeight="900"
            letterSpacing="4"
            fontFamily="'Arial Black', sans-serif"
          >
            FOX
          </text>
        </svg>
      );

    case 'fx':
      return (
        <div className="flex items-center justify-center">
          <span className="text-4xl font-black text-yellow-400 tracking-tighter font-sans drop-shadow-md">
            FX
          </span>
          <span className="text-xs font-bold text-white/80 tracking-widest uppercase ml-2 border-l border-white/20 pl-2">
            FEARLESS
          </span>
        </div>
      );

    case 'amc':
      return (
        <div className="flex items-center justify-center">
          <div className="border-2 border-white px-3 py-0.5 rounded-sm">
            <span className="text-2xl font-black tracking-widest text-white font-mono">
              amc
            </span>
          </div>
        </div>
      );

    case 'bbc':
      return (
        <div className="flex items-center justify-center gap-1.5">
          <div className="w-8 h-8 bg-white text-black font-black text-lg flex items-center justify-center font-sans">
            B
          </div>
          <div className="w-8 h-8 bg-white text-black font-black text-lg flex items-center justify-center font-sans">
            B
          </div>
          <div className="w-8 h-8 bg-white text-black font-black text-lg flex items-center justify-center font-sans">
            C
          </div>
        </div>
      );

    // ==========================================
    // OTT PLATFORMS
    // ==========================================
    case 'netflix':
      return (
        <svg viewBox="0 0 140 60" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M48 10 H58 V50 H48 Z" fill="#b81d24" />
          <path d="M82 10 H92 V50 H82 Z" fill="#b81d24" />
          <path d="M48 10 H58 L92 50 H82 Z" fill="#e50914" />
        </svg>
      );

    case 'prime-video':
      return (
        <div className="flex flex-col items-center justify-center">
          <span className="text-xl font-black tracking-tight text-white font-sans">
            prime video
          </span>
          {/* Curved Amazon smile arrow */}
          <svg viewBox="0 0 90 20" className="w-20 h-4 -mt-1 text-sky-400" fill="none">
            <path
              d="M10 5 C30 16 60 16 80 5"
              stroke="#00a8e1"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path d="M76 4 L81 6 L79 10" fill="#00a8e1" />
          </svg>
        </div>
      );

    case 'apple-tv':
      return (
        <div className="flex items-center justify-center gap-1.5 text-white">
          <svg className="w-6 h-6 fill-current" viewBox="0 0 170 170">
            <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.7-3.04-7.69-7.83-11.97-14.34-6.3-9.55-11.19-20.31-14.67-32.28-3.48-11.97-5.22-23.36-5.22-34.19 0-14.57 3.59-26.68 10.77-36.33 7.18-9.66 16.42-14.6 27.72-14.83 4.57 0 9.79 1.25 15.66 3.75 5.87 2.5 9.79 3.8 11.75 3.91 1.74-.11 5.82-1.46 12.24-4.07 6.42-2.6 11.8-3.8 16.14-3.59 13.49.87 23.93 5.76 31.33 14.67-11.75 7.18-17.51 16.97-17.29 29.37.22 9.79 4.14 18.06 11.75 24.8 4.13 3.7 8.7 6.42 13.71 8.16-2.18 6.53-4.79 13.06-7.84 19.59zM119.22 33.72c0-7.39 2.61-14.46 7.83-21.21 5.22-6.74 11.86-11.2 19.91-13.38.22 1.3.33 2.5.33 3.59 0 7.39-2.72 14.68-8.16 21.86-5.44 7.18-12.07 11.64-19.91 13.38v-4.24z" />
          </svg>
          <span className="text-xl font-bold tracking-tight font-sans">tv+</span>
        </div>
      );

    case 'disney-plus':
      return (
        <div className="flex items-center justify-center text-white">
          <span className="text-2xl font-bold tracking-tight font-serif italic text-blue-400">
            Disney
          </span>
          <span className="text-3xl font-extrabold text-blue-500 ml-0.5 leading-none">+</span>
        </div>
      );

    case 'hulu':
      return (
        <div className="flex items-center justify-center">
          <span className="text-3xl font-black text-[#1ce783] tracking-tighter font-sans drop-shadow-[0_0_12px_rgba(28,231,131,0.4)]">
            hulu
          </span>
        </div>
      );

    case 'max':
      return (
        <div className="flex items-center justify-center">
          <span className="text-3xl font-black tracking-wider text-white font-sans bg-gradient-to-r from-blue-400 via-indigo-300 to-purple-400 bg-clip-text text-transparent">
            MAX
          </span>
        </div>
      );

    case 'paramount-plus':
      return (
        <div className="flex items-center justify-center text-white">
          <span className="text-xl font-bold italic font-serif">Paramount</span>
          <span className="text-2xl font-black text-sky-400 ml-0.5">+</span>
        </div>
      );

    case 'peacock':
      return (
        <div className="flex items-center justify-center gap-2">
          <span className="text-2xl">🦚</span>
          <span className="text-xl font-black tracking-wide uppercase font-sans text-emerald-400">
            peacock
          </span>
        </div>
      );

    case 'crunchyroll':
      return (
        <div className="flex items-center justify-center gap-2">
          <div className="w-7 h-7 rounded-full bg-[#f47521] flex items-center justify-center shadow-lg shadow-orange-500/30">
            <div className="w-3.5 h-3.5 rounded-full bg-black/90 flex items-center justify-center">
              <div className="w-1.5 h-1.5 rounded-full bg-[#f47521]" />
            </div>
          </div>
          <span className="text-lg font-black tracking-tight text-white font-display">
            crunchyroll
          </span>
        </div>
      );

    case 'sonyliv':
      return (
        <div className="flex items-center justify-center gap-1.5">
          <span className="text-xs font-bold tracking-widest text-zinc-400">SONY</span>
          <span className="text-2xl font-black text-orange-500 tracking-tighter">LIV</span>
        </div>
      );

    case 'zee5':
      return (
        <div className="flex items-center justify-center">
          <div className="px-3 py-1 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-white font-black text-sm tracking-wider shadow-md">
            ZEE5
          </div>
        </div>
      );

    case 'jiohotstar':
      return (
        <div className="flex items-center justify-center gap-1">
          <span className="text-amber-400 text-xl font-black">★</span>
          <span className="text-lg font-extrabold text-white tracking-tight">JioHotstar</span>
        </div>
      );

    case 'amc-plus':
      return (
        <div className="flex items-center justify-center">
          <div className="border-2 border-emerald-400 px-3 py-0.5 rounded-sm flex items-baseline">
            <span className="text-2xl font-black tracking-widest text-white font-mono">amc</span>
            <span className="text-xl font-black text-emerald-400 ml-0.5">+</span>
          </div>
        </div>
      );

    case 'crave':
      return (
        <span className="text-3xl font-black tracking-tight text-sky-400 font-display drop-shadow-sm">
          Crave
        </span>
      );

    case 'criterion':
      return (
        <div className="flex items-center justify-center gap-2">
          <div className="w-8 h-8 rounded-full border-2 border-white flex items-center justify-center font-serif font-black text-lg text-white">
            C
          </div>
          <span className="text-xs font-extrabold tracking-[0.22em] text-zinc-200 uppercase">
            CRITERION
          </span>
        </div>
      );

    case 'curiosity-stream':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-base font-black tracking-tight text-amber-400 font-display">CURIOSITY</span>
          <span className="text-[10px] font-bold tracking-[0.26em] text-stone-300 uppercase">STREAM</span>
        </div>
      );

    case 'discovery-plus':
      return (
        <div className="flex items-center justify-center">
          <span className="text-xl font-extrabold tracking-tight text-white font-sans">discovery</span>
          <span className="text-2xl font-black text-sky-400 ml-0.5">+</span>
        </div>
      );

    case 'hayu':
      return (
        <span className="text-3xl font-black tracking-tight lowercase text-pink-400 font-display">
          hayu
        </span>
      );

    case 'magellan':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-lg font-black tracking-[0.14em] text-cyan-300 font-display">MAGELLAN</span>
          <span className="text-[9px] font-bold tracking-[0.3em] text-zinc-400 uppercase">TV</span>
        </div>
      );

    case 'mgm-plus':
      return (
        <div className="flex items-center justify-center gap-0.5">
          <span className="text-2xl font-black tracking-wider text-amber-400 font-serif">MGM</span>
          <span className="text-2xl font-black text-white">+</span>
        </div>
      );

    case 'mubi':
      return (
        <div className="flex items-center justify-center gap-1.5">
          <div className="grid grid-cols-2 gap-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-white" />
            <span className="w-1.5 h-1.5 rounded-full bg-white" />
            <span className="w-1.5 h-1.5 rounded-full bg-white" />
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
          </div>
          <span className="text-2xl font-black tracking-[0.18em] text-white font-display">MUBI</span>
        </div>
      );

    case 'pluto-tv':
      return (
        <div className="flex items-center justify-center gap-1.5">
          <span className="text-2xl font-black tracking-tight text-yellow-400 font-display">pluto</span>
          <span className="px-1.5 py-0.5 rounded bg-yellow-400 text-zinc-950 text-[10px] font-black tracking-wider">TV</span>
        </div>
      );

    case 'shudder':
      return (
        <span className="text-2xl font-black tracking-[0.2em] text-red-500 font-display uppercase">
          SHUDDER
        </span>
      );

    case 'starz':
      return (
        <span className="text-3xl font-black tracking-[0.16em] text-white font-display">
          STARZ
        </span>
      );

    case 'tubi-tv':
      return (
        <span className="text-3xl font-black tracking-tight lowercase text-orange-400 font-display">
          tubi
        </span>
      );

    // ==========================================
    // ANIME STUDIOS
    // ==========================================
    case 'mappa':
      return (
        <span className="text-2xl font-black tracking-[0.22em] text-white font-display">
          MAPPA
        </span>
      );

    case 'ufotable':
      return (
        <span className="text-2xl font-light tracking-[0.14em] text-white lowercase font-display">
          ufotable
        </span>
      );

    case 'madhouse':
      return (
        <div className="flex flex-col items-center leading-none">
          <span className="text-xl font-black tracking-[0.16em] text-white font-display">MADHOUSE</span>
        </div>
      );

    case 'kyoto-animation':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-lg font-extrabold tracking-tight text-white font-display">KYOTO</span>
          <span className="text-[10px] tracking-[0.28em] text-sky-300 font-semibold uppercase">ANIMATION</span>
        </div>
      );

    case 'wit-studio':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-xl font-black tracking-[0.18em] text-white font-display">WIT</span>
          <span className="text-[9px] tracking-[0.34em] text-zinc-300 font-semibold uppercase">STUDIO</span>
        </div>
      );

    case 'bones':
      return (
        <span className="text-2xl font-black tracking-[0.2em] text-white lowercase font-display">
          bones
        </span>
      );

    case 'a1-pictures':
      return (
        <div className="flex items-baseline gap-1">
          <span className="text-xl font-black tracking-tight text-cyan-300 font-display">A-1</span>
          <span className="text-xs font-bold tracking-[0.16em] text-white uppercase">Pictures</span>
        </div>
      );

    case 'cloverworks':
      return (
        <span className="text-lg font-extrabold tracking-tight text-white font-display">
          Clover<span className="text-emerald-400">Works</span>
        </span>
      );

    case 'toei-animation':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-xl font-black tracking-[0.14em] text-orange-400 font-display">TOEI</span>
          <span className="text-[9px] tracking-[0.28em] text-zinc-200 font-semibold uppercase">ANIMATION</span>
        </div>
      );

    case 'production-ig':
      return (
        <div className="flex items-baseline gap-1">
          <span className="text-xs font-semibold tracking-wider text-zinc-300 uppercase">Production</span>
          <span className="text-xl font-black tracking-tight text-white font-display">I.G</span>
        </div>
      );

    case 'studio-pierrot':
      return (
        <span className="text-xl font-extrabold tracking-[0.16em] text-white font-display">
          PIERROT
        </span>
      );

    case 'trigger':
      return (
        <span className="text-xl font-black italic tracking-[0.16em] text-white font-display">
          TRIGGER
        </span>
      );

    case 'science-saru':
      return (
        <div className="flex items-baseline gap-1.5">
          <span className="text-xs font-bold tracking-widest text-zinc-300 uppercase">Science</span>
          <span className="text-xl font-black tracking-wider text-amber-300 font-display">SARU</span>
        </div>
      );

    // ==========================================
    // K-DRAMA STUDIOS
    // ==========================================
    case 'studio-dragon':
      return (
        <div className="flex flex-col items-center leading-tight">
          <span className="text-[10px] tracking-[0.3em] text-amber-300 font-semibold uppercase">STUDIO</span>
          <span className="text-xl font-black tracking-[0.12em] text-white font-display">DRAGON</span>
        </div>
      );

    case 'sll-jtbc':
      return (
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-black tracking-wider text-white font-display">SLL</span>
          <span className="text-xs font-bold tracking-widest text-sky-400">JTBC</span>
        </div>
      );

    case 'tvn':
      return (
        <span className="text-3xl font-black tracking-tighter text-red-500 font-display">
          tvN
        </span>
      );

    case 'cj-enm':
      return (
        <div className="flex items-baseline gap-1.5">
          <span className="text-2xl font-black tracking-tight text-orange-400 font-display">CJ</span>
          <span className="text-base font-extrabold tracking-[0.16em] text-white">ENM</span>
        </div>
      );

    case 'sbs':
      return (
        <span className="text-2xl font-black tracking-[0.2em] text-sky-400 font-display">
          SBS
        </span>
      );

    case 'mbc':
      return (
        <span className="text-2xl font-black tracking-[0.18em] text-white font-display">
          MBC
        </span>
      );

    case 'kbs':
      return (
        <span className="text-2xl font-black tracking-[0.2em] text-teal-300 font-display">
          KBS
        </span>
      );

    default:
      return (
        <div className="flex items-center justify-center">
          <span className="font-bold tracking-wider text-sm uppercase text-zinc-200">
            {brandId.replace(/-/g, ' ')}
          </span>
        </div>
      );
  }
};
