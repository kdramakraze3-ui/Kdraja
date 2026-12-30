import React, { useEffect, useRef, useState } from 'react';
import { ListPlus, Check, Plus, Loader2 } from 'lucide-react';
import { CustomList } from '../../types/index.js';
import { api } from '../../services/api.js';

interface QuickListMenuProps {
  mediaId: string;
  compact?: boolean;
}

export const QuickListMenu: React.FC<QuickListMenuProps> = ({ mediaId, compact = false }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [lists, setLists] = useState<CustomList[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoading(true);
    api
      .getLists()
      .then(data => {
        if (!cancelled) setLists(Array.isArray(data) ? data : []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [isOpen]);

  const handleToggle = async (listId: string) => {
    setTogglingId(listId);
    try {
      const res = await api.toggleListItem(listId, mediaId);
      if (res?.list) {
        setLists(prev => prev.map(l => (l.id === listId ? res.list : l)));
      }
    } catch {
      // Ignore transient errors
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newListName.trim();
    if (!clean || isCreating) return;
    setIsCreating(true);
    try {
      const created = await api.createList({ name: clean });
      if (created?.list) {
        const added = await api.toggleListItem(created.list.id, mediaId);
        const finalList = added?.list || created.list;
        setLists(prev => [finalList, ...prev]);
        setNewListName('');
      }
    } catch {
      // Ignore
    } finally {
      setIsCreating(false);
    }
  };

  const inAnyList = lists.some(l => (l.itemIds || []).includes(mediaId));

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          setIsOpen(prev => !prev);
        }}
        className={`flex items-center justify-center gap-2 rounded-xl border font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-sm'
        } ${
          inAnyList
            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/20'
            : 'bg-[#181b14] hover:bg-[#22261c] border-amber-200/[0.12] hover:border-amber-400/35 text-stone-200'
        }`}
        title="Save to custom list"
      >
        <ListPlus className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        <span>Lists</span>
      </button>

      {isOpen && (
        <div
          className="absolute right-0 mt-2 w-64 rounded-2xl bg-[#131510] border border-amber-200/[0.14] shadow-[0_20px_60px_rgba(0,0,0,0.85)] z-50 overflow-hidden"
          onClick={e => e.stopPropagation()}
        >
          <div className="px-3.5 py-2.5 border-b border-amber-200/[0.08] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#fafaf5]">Save to list</span>
            <span className="text-[11px] text-stone-500 tabular-nums">{lists.length} lists</span>
          </div>

          <div className="max-h-48 overflow-y-auto no-scrollbar p-1.5 space-y-0.5">
            {isLoading ? (
              <div className="py-5 flex items-center justify-center">
                <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />
              </div>
            ) : lists.length === 0 ? (
              <p className="px-3 py-4 text-xs text-stone-500 text-center">
                No custom lists yet. Create one below.
              </p>
            ) : (
              lists.map(list => {
                const isMember = (list.itemIds || []).includes(mediaId);
                return (
                  <button
                    key={list.id}
                    type="button"
                    disabled={togglingId === list.id}
                    onClick={() => handleToggle(list.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium transition-colors cursor-pointer ${
                      isMember
                        ? 'bg-emerald-500/15 text-emerald-200'
                        : 'text-stone-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{list.name}</span>
                    {togglingId === list.id ? (
                      <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                    ) : isMember ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <span className="text-[10px] text-stone-500 tabular-nums shrink-0">
                        {(list.itemIds || []).length}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleCreate}
            className="p-2 border-t border-amber-200/[0.08] bg-[#0e100c] flex items-center gap-1.5"
          >
            <input
              type="text"
              value={newListName}
              onChange={e => setNewListName(e.target.value)}
              placeholder="New list name..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#181b14] border border-amber-200/[0.1] text-xs text-[#fafaf5] placeholder-stone-500 focus:outline-none focus:border-amber-400/50"
            />
            <button
              type="submit"
              disabled={!newListName.trim() || isCreating}
              className="p-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-zinc-950 transition-colors cursor-pointer shrink-0"
              aria-label="Create list and add"
            >
              {isCreating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
