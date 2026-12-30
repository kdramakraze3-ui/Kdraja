import React from 'react';
import {
  SlidersHorizontal,
  LayoutList,
  Eye,
  Edit3,
  Check,
  X,
  RotateCcw
} from 'lucide-react';

interface CustomizationToolbarProps {
  scopeLabel: string;
  isEditMode: boolean;
  isPreviewMode: boolean;
  hasUnsavedChanges: boolean;
  onEnterEditMode: () => void;
  onTogglePreview: () => void;
  onOpenHeroManager: () => void;
  onOpenRowManager: () => void;
  onSaveChanges: () => void;
  onCancelChanges: () => void;
  onRestoreDefaults: () => void;
}

export const CustomizationToolbar: React.FC<CustomizationToolbarProps> = ({
  scopeLabel,
  isEditMode,
  isPreviewMode,
  hasUnsavedChanges,
  onEnterEditMode,
  onTogglePreview,
  onOpenHeroManager,
  onOpenRowManager,
  onSaveChanges,
  onCancelChanges,
  onRestoreDefaults
}) => {
  if (!isEditMode && !isPreviewMode) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label={`${scopeLabel} customization bar`}
      className="sticky top-[70px] z-30 mx-3 sm:mx-6 md:mx-7 px-4 py-2.5 rounded-2xl bg-[#0e1018]/95 backdrop-blur-xl border border-amber-400/40 shadow-2xl flex flex-wrap items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300 whitespace-nowrap">
          {isPreviewMode ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
          <span>{isPreviewMode ? `Previewing ${scopeLabel}` : `Editing ${scopeLabel}`}</span>
        </span>
        {hasUnsavedChanges && (
          <span className="text-[11px] text-stone-300 hidden sm:inline">
            · Unsaved layout changes
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenHeroManager}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
          <span>Hero</span>
        </button>

        <button
          type="button"
          onClick={onOpenRowManager}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
        >
          <LayoutList className="w-3.5 h-3.5 text-amber-400" />
          <span>Rows</span>
        </button>

        <button
          type="button"
          onClick={isPreviewMode ? onEnterEditMode : onTogglePreview}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
        >
          {isPreviewMode ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{isPreviewMode ? 'Back to Edit' : 'Preview'}</span>
        </button>

        <button
          type="button"
          onClick={onRestoreDefaults}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden sm:inline">Reset</span>
        </button>

        <button
          type="button"
          onClick={onCancelChanges}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          <span>Cancel</span>
        </button>

        <button
          type="button"
          onClick={onSaveChanges}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Save</span>
        </button>
      </div>
    </div>
  );
};
