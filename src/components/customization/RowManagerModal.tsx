import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  Pin,
  Star,
  Copy,
  Trash2,
  RotateCcw,
  Check,
  Play,
  Edit3
} from 'lucide-react';
import {
  ROW_CARD_STYLE_OPTIONS,
  ROW_DENSITY_OPTIONS,
  ROW_VISIBLE_COUNT_OPTIONS,
  RowCardStyle,
  RowConfig,
  RowDensity,
  sortRowsWithPinned
} from '../../types/layoutConfig.js';
import { EnrichedXperienceGroup } from '../../utils/xperienceDistribution.js';
import { CatalogPickerModal, PickedCatalogSelection } from './CatalogPickerModal.js';

interface RowManagerModalProps {
  isOpen: boolean;
  scopeLabel: string;
  initialGroupSlug?: string;
  allowGroupRows?: boolean;
  draftRows: RowConfig[];
  onUpdateDraftRows: (next: RowConfig[]) => void;
  onPreview: () => void;
  onSave: () => void;
  onCancel: () => void;
  onRestoreDefaults: () => void;
  onClose: () => void;
}

export const RowManagerModal: React.FC<RowManagerModalProps> = ({
  isOpen,
  scopeLabel,
  initialGroupSlug,
  allowGroupRows = true,
  draftRows,
  onUpdateDraftRows,
  onPreview,
  onSave,
  onCancel,
  onRestoreDefaults,
  onClose
}) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [editingTitleRowId, setEditingTitleRowId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPickerOpen) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isPickerOpen, onClose]);

  if (!isOpen) return null;

  const updateRow = (id: string, patch: Partial<RowConfig>) => {
    const next = draftRows.map(r => (r.id === id ? { ...r, ...patch } : r));
    onUpdateDraftRows(patch.pinned !== undefined ? sortRowsWithPinned(next) : next);
  };

  const moveRow = (from: number, to: number) => {
    if (to < 0 || to >= draftRows.length || from === to) return;
    const copy = [...draftRows];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    onUpdateDraftRows(copy);
  };

  const duplicateRow = (row: RowConfig) => {
    const idx = draftRows.findIndex(r => r.id === row.id);
    const clone: RowConfig = {
      ...JSON.parse(JSON.stringify(row)),
      id: `${row.id}-copy-${Date.now().toString(36)}`,
      displayTitle: row.displayTitle
    };
    const next = [...draftRows];
    next.splice(idx >= 0 ? idx + 1 : next.length, 0, clone);
    onUpdateDraftRows(next);
  };

  const removeRow = (id: string) => {
    onUpdateDraftRows(draftRows.filter(r => r.id !== id));
  };

  const handleAddCatalogRow = (sel: PickedCatalogSelection) => {
    const typeLabel = sel.type === 'series' ? 'Series' : 'Movies';
    const newRow: RowConfig = {
      id: `cat-${sel.type}-${sel.catalogId}-${Date.now().toString(36)}`,
      kind: 'xperience-catalog',
      enabled: true,
      pinned: false,
      featured: false,
      displayTitle: `${sel.displayName} — ${typeLabel}`,
      subtitle: sel.folderTitle
        ? `${sel.groupTitle || 'Xperience'} · ${sel.folderTitle}`
        : sel.groupTitle || 'Xperience Catalog',
      cardStyle: 'landscape',
      visibleCount: 20,
      density: 'comfortable',
      catalogSource: {
        type: sel.type,
        catalogId: sel.catalogId,
        genre: sel.genre,
        originalName: sel.displayName,
        groupSlug: sel.groupSlug,
        folderSlug: sel.folderSlug
      }
    };
    onUpdateDraftRows([...draftRows, newRow]);
  };

  const handleAddGroupRow = (group: EnrichedXperienceGroup) => {
    const newRow: RowConfig = {
      id: `group-${group.slug}-${Date.now().toString(36)}`,
      kind: 'folder-group',
      enabled: true,
      pinned: false,
      featured: false,
      displayTitle: group.title,
      subtitle: `${group.folderCount} folders · ${group.movieSourceCount} Movies · ${group.seriesSourceCount} Series`,
      cardStyle: 'landscape',
      visibleCount: 12,
      density: 'comfortable',
      groupSlug: group.slug
    };
    onUpdateDraftRows([...draftRows, newRow]);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-6 bg-black/85 backdrop-blur-md animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-label={`Row Manager — ${scopeLabel}`}
      >
        <div className="relative w-full max-w-5xl max-h-[92vh] bg-[#0b0c11] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#0f1017]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                Row Manager · {scopeLabel}
              </p>
              <h2 className="text-base sm:text-lg font-extrabold font-display text-white">
                Manage Rows, Order &amp; Card Styles
              </h2>
              <p className="text-xs text-stone-400">
                Hiding or removing a row here only updates this page — underlying catalogs remain intact.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPickerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Row from Catalog</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Row Manager"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
            {draftRows.length === 0 ? (
              <div className="p-10 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] text-center space-y-3">
                <p className="text-sm text-stone-300">No rows configured on this page yet.</p>
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Catalog Row</span>
                </button>
              </div>
            ) : (
              draftRows.map((row, idx) => {
                const isEditingTitle = editingTitleRowId === row.id;
                const sourceTag =
                  row.kind === 'continue-watching'
                    ? 'Progress'
                    : row.kind === 'event-hub'
                    ? 'Event Hub'
                    : row.kind === 'my-list'
                    ? 'My List'
                    : row.kind === 'recently-watched'
                    ? 'History'
                    : row.kind === 'watch-next'
                    ? 'Watch Next'
                    : row.kind === 'upcoming'
                    ? 'Upcoming'
                    : row.kind === 'recommendations'
                    ? 'Recommendations'
                    : row.kind === 'folder-group'
                    ? `Root Group (${row.groupSlug})`
                    : `${row.catalogSource?.type === 'series' ? 'Series' : 'Movie'} · ${row.catalogSource?.catalogId || ''}`;

                return (
                  <div
                    key={row.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={e => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        moveRow(dragIndex, idx);
                      }
                      setDragIndex(null);
                    }}
                    onDragEnd={() => setDragIndex(null)}
                    className={`p-3.5 rounded-xl border transition-colors space-y-3 ${
                      row.enabled
                        ? row.featured
                          ? 'bg-amber-400/[0.06] border-amber-400/35'
                          : 'bg-white/[0.03] border-white/10'
                        : 'bg-white/[0.015] border-white/5 opacity-60'
                    }`}
                  >
                    {/* Top Line: Drag + Heading + Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className="text-stone-500 hover:text-stone-200 cursor-grab shrink-0 hidden sm:inline-flex"
                          title="Drag to reorder"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>

                        <span className="text-[11px] font-mono text-stone-500 tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>

                        <div className="min-w-0 flex-1">
                          {isEditingTitle ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={row.displayTitle}
                                autoFocus
                                onChange={e => updateRow(row.id, { displayTitle: e.target.value })}
                                onBlur={() => setEditingTitleRowId(null)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') setEditingTitleRowId(null);
                                }}
                                className="h-8 px-2.5 rounded-lg bg-black/60 border border-amber-400/60 text-xs font-bold text-white focus:outline-none w-full max-w-sm"
                              />
                              <button
                                type="button"
                                onClick={() => setEditingTitleRowId(null)}
                                className="px-2 py-1 rounded-lg bg-amber-400 text-zinc-950 text-[11px] font-bold cursor-pointer"
                              >
                                Done
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs sm:text-sm font-bold text-white truncate">
                                {row.displayTitle}
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditingTitleRowId(row.id)}
                                title="Rename display heading"
                                className="p-1 rounded text-stone-400 hover:text-amber-300 cursor-pointer shrink-0"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                          <div className="text-[11px] text-stone-400 truncate">
                            {sourceTag}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={() => updateRow(row.id, { pinned: !row.pinned })}
                          title={row.pinned ? 'Unpin from top' : 'Pin row to top'}
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            row.pinned
                              ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold'
                              : 'bg-white/5 text-stone-300 border-white/10 hover:text-white'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                          <span className="hidden md:inline">{row.pinned ? 'Pinned' : 'Pin'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => updateRow(row.id, { featured: !row.featured })}
                          title={row.featured ? 'Remove featured highlight' : 'Mark as featured'}
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            row.featured
                              ? 'bg-amber-400/20 text-amber-300 border-amber-400/50'
                              : 'bg-white/5 text-stone-300 border-white/10 hover:text-white'
                          }`}
                        >
                          <Star className="w-3 h-3" />
                          <span className="hidden md:inline">Featured</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => moveRow(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label="Move row up"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => moveRow(idx, idx + 1)}
                          disabled={idx === draftRows.length - 1}
                          aria-label="Move row down"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => updateRow(row.id, { enabled: !row.enabled })}
                          title={row.enabled ? 'Hide row from this page' : 'Show row'}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
                        >
                          {row.enabled ? (
                            <Eye className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-stone-500" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => duplicateRow(row)}
                          title="Duplicate row configuration"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          title="Remove row from this page"
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Bottom Line: Style + Visible Items + Density */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/[0.06]">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                          Card Display Style
                        </label>
                        <select
                          value={row.cardStyle}
                          onChange={e =>
                            updateRow(row.id, { cardStyle: e.target.value as RowCardStyle })
                          }
                          aria-label={`Card style for ${row.displayTitle}`}
                          className="w-full h-8 px-2.5 rounded-lg bg-[#14161f] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400 cursor-pointer"
                        >
                          {ROW_CARD_STYLE_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                          Visible Item Count
                        </label>
                        <select
                          value={row.visibleCount}
                          onChange={e =>
                            updateRow(row.id, { visibleCount: Number(e.target.value) || 20 })
                          }
                          aria-label={`Visible count for ${row.displayTitle}`}
                          className="w-full h-8 px-2.5 rounded-lg bg-[#14161f] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400 cursor-pointer"
                        >
                          {ROW_VISIBLE_COUNT_OPTIONS.map(cnt => (
                            <option key={cnt} value={cnt}>
                              Up to {cnt} items
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                          Row Density &amp; Spacing
                        </label>
                        <select
                          value={row.density}
                          onChange={e =>
                            updateRow(row.id, { density: e.target.value as RowDensity })
                          }
                          aria-label={`Density for ${row.displayTitle}`}
                          className="w-full h-8 px-2.5 rounded-lg bg-[#14161f] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400 cursor-pointer"
                        >
                          {ROW_DENSITY_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Controls */}
          <div className="px-5 py-3.5 border-t border-white/10 bg-[#0f1017] flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onRestoreDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Defaults</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onPreview();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-amber-400" />
                <span>Preview Changes</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSave();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Add Row Catalog Picker */}
      <CatalogPickerModal
        isOpen={isPickerOpen}
        mode={allowGroupRows ? 'group-or-catalog' : 'catalog'}
        title={`Add Row to ${scopeLabel}`}
        initialGroupSlug={initialGroupSlug}
        onClose={() => setIsPickerOpen(false)}
        onSelectCatalog={handleAddCatalogRow}
        onSelectGroup={handleAddGroupRow}
      />
    </>
  );
};
