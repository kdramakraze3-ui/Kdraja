import React, { useEffect, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, ExternalLink, Image as ImageIcon } from 'lucide-react';
import { MediaImageItem } from '../../types/index.js';

interface ImageLightboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  images: MediaImageItem[];
  currentIndex: number;
  onIndexChange: (idx: number) => void;
  title: string;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  isOpen,
  onClose,
  images,
  currentIndex,
  onIndexChange,
  title
}) => {
  const currentImage = images[currentIndex];

  const handleNext = useCallback(() => {
    if (images.length === 0) return;
    onIndexChange((currentIndex + 1) % images.length);
  }, [currentIndex, images.length, onIndexChange]);

  const handlePrev = useCallback(() => {
    if (images.length === 0) return;
    onIndexChange((currentIndex - 1 + images.length) % images.length);
  }, [currentIndex, images.length, onIndexChange]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, handleNext, handlePrev]);

  if (!isOpen || !currentImage) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col justify-between p-3 sm:p-6 animate-in fade-in duration-200 select-none"
    >
      {/* Top Bar */}
      <div
        onClick={e => e.stopPropagation()}
        className="flex items-center justify-between text-white py-2 px-4 z-20"
      >
        <div className="flex items-center gap-3">
          <ImageIcon className="w-5 h-5 text-amber-400" />
          <div className="flex flex-col">
            <h3 className="text-sm font-bold text-white truncate max-w-sm sm:max-w-md">
              {title}
            </h3>
            <span className="text-[11px] text-zinc-400 font-mono">
              Production Still {currentIndex + 1} of {images.length} • {currentImage.width}x{currentImage.height}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <a
            href={currentImage.fullUrl || currentImage.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-zinc-200 transition-colors"
          >
            <span>Original</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Stage */}
      <div
        onClick={e => e.stopPropagation()}
        className="relative flex-1 flex items-center justify-center min-h-0 my-auto py-2"
      >
        {/* Previous Button */}
        {images.length > 1 && (
          <button
            onClick={handlePrev}
            aria-label="Previous image"
            className="absolute left-2 sm:left-4 z-30 w-12 h-12 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/10 flex items-center justify-center transition-all cursor-pointer hover:scale-105"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>
        )}

        <img
          src={currentImage.fullUrl || currentImage.url}
          alt={`Production still ${currentIndex + 1}`}
          className="max-h-[82vh] max-w-full object-contain rounded-xl shadow-2xl border border-white/5 animate-in zoom-in-95 duration-200"
        />

        {/* Next Button */}
        {images.length > 1 && (
          <button
            onClick={handleNext}
            aria-label="Next image"
            className="absolute right-2 sm:right-4 z-30 w-12 h-12 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/10 flex items-center justify-center transition-all cursor-pointer hover:scale-105"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        )}
      </div>

      {/* Bottom Thumbnails Strip */}
      {images.length > 1 && (
        <div
          onClick={e => e.stopPropagation()}
          className="flex items-center justify-center gap-2 overflow-x-auto py-2 px-4 no-scrollbar z-20"
        >
          {images.map((img, i) => (
            <button
              key={`${img.filePath || img.url || 'lightbox-thumb'}-${i}`}
              onClick={() => onIndexChange(i)}
              className={`relative flex-none w-16 sm:w-20 aspect-video rounded-md overflow-hidden border transition-all cursor-pointer ${
                i === currentIndex
                  ? 'border-amber-400 ring-2 ring-amber-400/50 scale-105'
                  : 'border-white/10 opacity-60 hover:opacity-100'
              }`}
            >
              <img src={img.url} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
