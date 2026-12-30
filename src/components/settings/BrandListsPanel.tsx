import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle,
  ExternalLink,
  Heart,
  ListChecks,
  Search,
  Sparkles,
  AlertCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
  ShieldAlert
} from 'lucide-react';
import { api } from '../../services/api.js';
import { clearCachedBrandRow } from '../../services/brandRowCache.js';
import {
  BRAND_ROW_SPECS,
  BrandListRowMapping,
  BrandRowKind,
  BrandRowMediaType,
  BrandStub,
  MdbListPublicListInfo,
  MdbListQuotaStatus
} from '../../types/brands.js';
import { useRouter } from '../../router/index.js';

function getAgeString(dateStr?: string): string {
  if (!dateStr) return '—';
  const ms = Date.parse(dateStr);
  if (Number.isNaN(ms)) return '—';
  const days = Math.round((Date.now() - ms) / (1000 * 60 * 60 * 24));
  if (days <= 0) return 'Today';
  if (days === 1) return '1d ago';
  return `${days}d ago`;
}

export const BrandListsPanel: React.FC = () => {
  const { query, navigate } = useRouter();

  const [brands, setBrands] = useState<BrandStub[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState<string>('warner-bros');
  const [targetRowId, setTargetRowId] = useState<string>('popular-movie');
  const [mappings, setMappings] = useState<BrandListRowMapping[]>([]);
  const [quota, setQuota] = useState<MdbListQuotaStatus | null>(null);
  const [loadingInit, setLoadingInit] = useState<boolean>(true);
  const [isAutoSelecting, setIsAutoSelecting] = useState<boolean>(false);

  // Advanced Toggle & Manual Picker Drawer State
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [showManualPicker, setShowManualPicker] = useState<boolean>(Boolean(query.brandId));
  const [searchQuery, setSearchQuery] = useState<string>('Warner Bros');
  const [searchResults, setSearchResults] = useState<MdbListPublicListInfo[]>([]);
  const [suggestedId, setSuggestedId] = useState<number | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Direct list ID assignment state
  const [manualInput, setManualInput] = useState<string>('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadConfigAndQuota = useCallback(async () => {
    setLoadingInit(true);
    try {
      const [brandsRes, configRes, quotaRes] = await Promise.all([
        api.getBrands(),
        api.getBrandListsConfig(),
        api.getMdbListQuota(false)
      ]);

      const allBrands = [
        ...(brandsRes.studios || []),
        ...(brandsRes.networks || []),
        ...(brandsRes.ott || []),
        ...(brandsRes.animeStudios || []),
        ...(brandsRes.kdramaStudios || [])
      ];

      setBrands(allBrands);
      setMappings(configRes.mappings || []);
      setQuota(quotaRes);

      if (query.brandId && allBrands.some(b => b.id === query.brandId)) {
        setSelectedBrandId(query.brandId);
      } else if (!allBrands.some(b => b.id === selectedBrandId) && allBrands.length > 0) {
        setSelectedBrandId(allBrands[0].id);
      }
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to load brand list settings' });
    } finally {
      setLoadingInit(false);
    }
  }, [query.brandId, selectedBrandId]);

  useEffect(() => {
    void loadConfigAndQuota();
  }, [loadConfigAndQuota]);

  useEffect(() => {
    if (query.brandId) {
      setSelectedBrandId(query.brandId);
      setShowAdvanced(true);
      setShowManualPicker(true);
    }
    if (query.mediaType && query.rowType) {
      const match = BRAND_ROW_SPECS.find(
        r => r.mediaType === query.mediaType && r.rowType === query.rowType
      );
      if (match) setTargetRowId(match.id);
    }
    if (query.q) {
      setSearchQuery(query.q);
    }
  }, [query.brandId, query.mediaType, query.rowType, query.q]);

  const selectedBrand = brands.find(b => b.id === selectedBrandId);
  const visibleRowSpecs = BRAND_ROW_SPECS;

  const selectedRowSpec =
    visibleRowSpecs.find(r => r.id === targetRowId) || visibleRowSpecs[0] || BRAND_ROW_SPECS[0];

  const getMapping = (mediaType: BrandRowMediaType, rowType: BrandRowKind) =>
    mappings.find(
      m => m.brandId === selectedBrandId && m.mediaType === mediaType && m.rowType === rowType
    );

  const handleRerunAutoSelect = useCallback(
    async (brandIdToRun = selectedBrandId, quiet = false) => {
      setIsAutoSelecting(true);
      if (!quiet) setNotice(null);
      try {
        const res = await api.autoSelectBrandLists({ brandId: brandIdToRun, resetManual: false });
        setMappings(res.mappings || []);
        for (const spec of BRAND_ROW_SPECS) {
          clearCachedBrandRow(brandIdToRun, spec.mediaType, spec.rowType);
        }
        if (typeof res.remainingRequests === 'number') {
          setQuota(prev => (prev ? { ...prev, remaining: res.remainingRequests } : prev));
        }
        if (!quiet) {
          const picked = (res.audits || []).filter(a => a.selectedMapping).length;
          setNotice({
            type: 'ok',
            text: `Auto-selection complete for ${selectedBrand?.name || brandIdToRun}: ${picked} row(s) selected.`
          });
        }
      } catch (err: any) {
        if (!quiet) {
          setNotice({ type: 'err', text: err?.message || 'Auto-selection failed' });
        }
      } finally {
        setIsAutoSelecting(false);
      }
    },
    [selectedBrand?.name, selectedBrandId]
  );

  const handleSearchLists = useCallback(
    async (customQuery?: string, overrideRowId?: string) => {
      const q = (customQuery !== undefined ? customQuery : searchQuery).trim();
      const spec =
        BRAND_ROW_SPECS.find(r => r.id === (overrideRowId || targetRowId)) || selectedRowSpec;

      setIsSearching(true);
      setSearchError(null);
      try {
        const res = await api.searchMdbListPublicLists({
          q,
          brandId: selectedBrandId,
          mediaType: spec.mediaType,
          rowType: spec.rowType
        });
        setSearchResults(res.results || []);
        setSuggestedId(res.suggestedId ?? null);
        if (typeof res.remainingRequests === 'number') {
          setQuota(prev => (prev ? { ...prev, remaining: res.remainingRequests } : prev));
        }
      } catch (err: any) {
        setSearchError(err?.message || 'Failed to search MDBList');
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    },
    [searchQuery, targetRowId, selectedRowSpec, selectedBrandId]
  );

  const handleAssignFromResult = async (list: MdbListPublicListInfo) => {
    const spec = selectedRowSpec;
    const key = `${selectedBrandId}:${spec.mediaType}:${spec.rowType}`;
    setSavingKey(key);
    setNotice(null);
    try {
      const res = await api.saveBrandListConfig({
        brandId: selectedBrandId,
        mediaType: spec.mediaType,
        rowType: spec.rowType,
        listIdentifier: list.listIdentifier || String(list.id),
        listId: list.id,
        listName: list.name,
        userName: list.userName,
        slug: list.slug,
        mediaKind: list.mediaType,
        itemsCount: list.items,
        likes: list.likes,
        updatedAt: list.updatedAt || undefined
      });
      clearCachedBrandRow(selectedBrandId, spec.mediaType, spec.rowType);
      setMappings(prev => [
        ...prev.filter(
          m =>
            !(
              m.brandId === selectedBrandId &&
              m.mediaType === spec.mediaType &&
              m.rowType === spec.rowType
            )
        ),
        res.mapping
      ]);
      setNotice({
        type: 'ok',
        text: `Manual override saved: "${list.name}" for ${selectedBrand?.name || selectedBrandId} · ${spec.title}.`
      });
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to save manual override' });
    } finally {
      setSavingKey(null);
    }
  };

  const handleAssignManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = manualInput.trim();
    if (!val) return;
    const spec = selectedRowSpec;
    const key = `${selectedBrandId}:${spec.mediaType}:${spec.rowType}`;
    setSavingKey(key);
    setNotice(null);
    try {
      const res = await api.saveBrandListConfig({
        brandId: selectedBrandId,
        mediaType: spec.mediaType,
        rowType: spec.rowType,
        listIdentifier: val,
        listId: parseInt(val, 10) || undefined,
        listName: `Custom List #${val}`
      });
      clearCachedBrandRow(selectedBrandId, spec.mediaType, spec.rowType);
      setMappings(prev => [
        ...prev.filter(
          m =>
            !(
              m.brandId === selectedBrandId &&
              m.mediaType === spec.mediaType &&
              m.rowType === spec.rowType
            )
        ),
        res.mapping
      ]);
      setManualInput('');
      setNotice({
        type: 'ok',
        text: `Manual override saved for ${selectedBrand?.name || selectedBrandId} · ${spec.title}.`
      });
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to save manual override' });
    } finally {
      setSavingKey(null);
    }
  };

  const handleResetToAuto = async (mediaType: BrandRowMediaType, rowType: BrandRowKind) => {
    const key = `${selectedBrandId}:${mediaType}:${rowType}`;
    setSavingKey(key);
    setNotice(null);
    try {
      const res = await api.resetBrandListToAuto({
        brandId: selectedBrandId,
        mediaType,
        rowType
      });
      clearCachedBrandRow(selectedBrandId, mediaType, rowType);
      setMappings(res.mappings || []);
      if (res.mapping) {
        setNotice({
          type: 'ok',
          text: `Reset to auto-selected list: "${res.mapping.listName}" (#${res.mapping.listId}).`
        });
      } else {
        setNotice({
          type: 'err',
          text: res.error || `No good list found for ${selectedBrand?.name || selectedBrandId} yet.`
        });
      }
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to reset row to auto' });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="p-6 rounded-2xl bg-[#08140e] border border-emerald-500/25 flex flex-col gap-6 shadow-xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold font-display text-white">
              Brand Catalog Lists &amp; MDBList Integration
            </h2>
            <p className="text-xs text-zinc-400">
              TMDB primary discovery &amp; scplus addon catalogs. MDBList lists are auto-selected on demand and cached for 7 days.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {quota && (
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                quota.configured
                  ? quota.rateLimited
                    ? 'bg-rose-950/60 text-amber-300 border-amber-400/40'
                    : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-950/60 text-amber-300 border-amber-500/40'
              }`}
            >
              {quota.configured
                ? quota.remaining !== null && quota.dailyLimit !== null
                  ? `Quota: ${quota.remaining}/${quota.dailyLimit}`
                  : 'MDBList Key Active'
                : 'MDBLIST_API_KEY unset'}
            </span>
          )}

          <button
            type="button"
            disabled={isAutoSelecting}
            onClick={() => void handleRerunAutoSelect(selectedBrandId, false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {isAutoSelecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{isAutoSelecting ? 'Selecting…' : 'Re-run auto selection'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate(`/brand/${encodeURIComponent(selectedBrandId)}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
          >
            <span>Open {selectedBrand?.shortName || selectedBrandId}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-950/50 border-amber-400/30 text-amber-300'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Read-Only Overview Summary Table */}
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-400">
          Configured Brand Rows Overview
        </h3>
        <div className="rounded-xl bg-black/40 border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-black/60 text-[10px] font-mono uppercase text-zinc-500 border-b border-white/10">
                  <th className="py-2.5 px-3">Brand / Category</th>
                  <th className="py-2.5 px-3">Row</th>
                  <th className="py-2.5 px-3">Source Used</th>
                  <th className="py-2.5 px-3">List Name</th>
                  <th className="py-2.5 px-3">Items</th>
                  <th className="py-2.5 px-3">Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono text-[11px]">
                {mappings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 px-3 text-center text-zinc-500">
                      No MDBList fallback mappings stored yet (TMDB &amp; add-ons handle primary discovery).
                    </td>
                  </tr>
                ) : (
                  mappings.map(m => {
                    const b = brands.find(br => br.id === m.brandId);
                    return (
                      <tr key={`${m.brandId}:${m.mediaType}:${m.rowType}`}>
                        <td className="py-2 px-3 font-sans font-semibold text-white">
                          {b?.name || m.brandId}
                          <span className="block text-[10px] font-mono text-zinc-500 uppercase">
                            {b?.category || 'brand'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-zinc-300">
                          {m.rowType} {m.mediaType}
                        </td>
                        <td className="py-2 px-3 text-emerald-400 font-bold uppercase">
                          {m.selectionMode === 'manual' ? 'manual' : 'auto'}
                        </td>
                        <td className="py-2 px-3 text-zinc-200 font-sans truncate max-w-[220px]">
                          {m.listName || `#${m.listId}`}
                        </td>
                        <td className="py-2 px-3 tabular-nums text-white">
                          {m.itemsCount ?? '—'}
                        </td>
                        <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">
                          {getAgeString(m.updatedAt || m.configuredAt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Advanced Toggle for Manual Override Picker */}
      <div className="flex flex-col gap-4 border-t border-white/10 pt-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-semibold text-zinc-200">Advanced Override Controls</span>
          </div>
          <button
            type="button"
            onClick={() => setShowAdvanced(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
            <span>{showAdvanced ? 'Hide Advanced Picker' : 'Show Advanced Picker'}</span>
          </button>
        </div>

        {showAdvanced && (
          <div className="flex flex-col gap-4 p-4 rounded-xl bg-black/40 border border-amber-500/20">
            {/* Brand Selector Bar */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex flex-col gap-1.5 flex-1 max-w-md">
                <label className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                  Select Brand for Override
                </label>
                <select
                  value={selectedBrandId}
                  onChange={e => {
                    const nextId = e.target.value;
                    setSelectedBrandId(nextId);
                    const nextBrand = brands.find(b => b.id === nextId);
                    if (nextBrand) setSearchQuery(nextBrand.shortName || nextBrand.name);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-emerald-400"
                >
                  {brands.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.category})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowManualPicker(prev => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-xs font-semibold text-emerald-300 cursor-pointer self-start sm:self-auto"
              >
                <span>{showManualPicker ? 'Hide Manual Picker' : 'Open Manual Picker'}</span>
              </button>
            </div>

            {/* Main Content: Row List + Optional Picker Drawer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className={`${showManualPicker ? 'lg:col-span-6' : 'lg:col-span-12'} flex flex-col gap-2.5`}>
                {loadingInit ? (
                  <div className="p-6 text-xs text-zinc-500 font-mono">Loading brand rows…</div>
                ) : (
                  visibleRowSpecs.map(spec => {
                    const assigned = getMapping(spec.mediaType, spec.rowType);
                    const isTarget = showManualPicker && targetRowId === spec.id;
                    const rowKey = `${selectedBrandId}:${spec.mediaType}:${spec.rowType}`;
                    const busy = savingKey === rowKey || isAutoSelecting;
                    const isManual = assigned?.selectionMode === 'manual';

                    return (
                      <div
                        key={spec.id}
                        onClick={() => setTargetRowId(spec.id)}
                        className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isTarget
                            ? 'bg-emerald-500/10 border-emerald-400/50'
                            : 'bg-black/40 border-white/10 hover:border-white/20'
                        }`}
                      >
                        <div className="min-w-0 flex flex-col gap-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-white">{spec.title}</span>

                            {assigned ? (
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                                  isManual
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                }`}
                              >
                                {isManual ? 'Manual override' : 'Auto'}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[10px] font-mono">
                                None selected
                              </span>
                            )}

                            {typeof assigned?.score === 'number' && (
                              <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 text-[10px] font-mono font-bold tabular-nums">
                                Score: {assigned.score}
                              </span>
                            )}
                          </div>

                          {assigned ? (
                            <>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                                <span className="text-emerald-300 font-semibold truncate">
                                  {assigned.listName}
                                </span>
                                <span className="text-[11px] font-mono text-zinc-400">
                                  ID #{assigned.listId || assigned.listIdentifier}
                                </span>
                                {typeof assigned.itemsCount === 'number' && (
                                  <span className="text-[11px] font-mono text-zinc-300 tabular-nums">
                                    {assigned.itemsCount.toLocaleString()} items
                                  </span>
                                )}
                                <span className="text-[11px] font-mono text-zinc-400">
                                  Updated:{' '}
                                  {assigned.updatedAt
                                    ? assigned.updatedAt.slice(0, 10)
                                    : assigned.configuredAt.slice(0, 10)}
                                </span>
                              </div>

                              {assigned.reason && (
                                <p className="text-[11px] font-mono text-zinc-400 line-clamp-2">
                                  {assigned.reason}
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-zinc-500">
                              {quota?.configured
                                ? `No good list found for ${selectedBrand?.name || selectedBrandId} yet`
                                : 'Set MDBLIST_API_KEY in server environment to auto-select lists'}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setTargetRowId(spec.id);
                              setShowManualPicker(true);
                              const defaultQuery =
                                selectedBrand?.shortName || selectedBrand?.name || selectedBrandId;
                              setSearchQuery(defaultQuery);
                              void handleSearchLists(defaultQuery, spec.id);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-emerald-500/20 text-zinc-100 hover:text-emerald-300 text-xs font-semibold cursor-pointer"
                          >
                            Change
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={e => {
                              e.stopPropagation();
                              void handleResetToAuto(spec.mediaType, spec.rowType);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {savingKey === rowKey ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            <span>Reset to auto</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Optional Manual Picker Panel */}
              {showManualPicker && (
                <div className="lg:col-span-6 p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-4 self-start">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white font-display flex items-center gap-2">
                        <Search className="w-4 h-4 text-emerald-400" />
                        <span>Manual Override Picker</span>
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Target:{' '}
                        <strong className="text-emerald-300">
                          {selectedBrand?.shortName || selectedBrandId} · {selectedRowSpec.title}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowManualPicker(false)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                      aria-label="Close manual picker"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <form onSubmit={handleAssignManual} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={manualInput}
                      onChange={e => setManualInput(e.target.value)}
                      placeholder={`Direct list ID or username/slug for ${selectedRowSpec.title}`}
                      className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400 font-mono"
                    />
                    <button
                      type="submit"
                      disabled={!manualInput.trim() || savingKey !== null}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Save ID
                    </button>
                  </form>

                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      void handleSearchLists();
                    }}
                    className="flex items-center gap-2"
                  >
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder='Search public lists (e.g. "Showtime", "anime", "TVING")...'
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSearching}
                      className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-extrabold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {isSearching ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>Find lists</span>
                    </button>
                  </form>

                  {searchError && (
                    <div className="p-3 rounded-xl bg-rose-950/40 border border-amber-400/30 text-xs text-amber-300">
                      {searchError}
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {searchResults.length === 0 && !isSearching && !searchError ? (
                      <div className="py-8 text-center text-xs text-zinc-500">
                        Search public MDBList lists above to override {selectedRowSpec.title}.
                      </div>
                    ) : (
                      searchResults.map(list => {
                        const isSuggested = list.id === suggestedId || list.isSuggested;
                        const busy =
                          savingKey ===
                          `${selectedBrandId}:${selectedRowSpec.mediaType}:${selectedRowSpec.rowType}`;

                        return (
                          <div
                            key={list.id}
                            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              isSuggested
                                ? 'bg-emerald-950/35 border-emerald-400/50'
                                : 'bg-black/40 border-white/10'
                            }`}
                          >
                            <div className="min-w-0 flex flex-col gap-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-white truncate">{list.name}</span>
                                <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 text-[10px] font-mono uppercase">
                                  {list.mediaType}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-400">
                                <span>ID: {list.id}</span>
                                <span>by {list.userName || 'community'}</span>
                                <span>{list.items} items</span>
                                <span className="inline-flex items-center gap-1">
                                  <Heart className="w-3 h-3 text-amber-400" />
                                  {list.likes}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAssignFromResult(list)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              Use Override
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
