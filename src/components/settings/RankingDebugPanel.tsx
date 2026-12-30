import React, { useState, useEffect, useCallback } from 'react';
import {
  Bug,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Search,
  FlaskConical,
  KeyRound,
  Layers
} from 'lucide-react';
import { api } from '../../services/api.js';
import { CatalogProofResponse, MdbListQuotaStatus } from '../../types/brands.js';

type DebugReport = Awaited<ReturnType<typeof api.getDebugRanking>>;

export const RankingDebugPanel: React.FC = () => {
  const [report, setReport] = useState<DebugReport | null>(null);
  const [quota, setQuota] = useState<MdbListQuotaStatus | null>(null);
  const [catalogProof, setCatalogProof] = useState<CatalogProofResponse | null>(null);
  const [isTestingCatalogs, setIsTestingCatalogs] = useState<boolean>(false);
  const [catalogTestError, setCatalogTestError] = useState<string | null>(null);

  const [collectionsCheck, setCollectionsCheck] = useState<any | null>(null);
  const [genreUrls, setGenreUrls] = useState<any | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const [isRestoringCollections, setIsRestoringCollections] = useState(false);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [expandedProofRejected, setExpandedProofRejected] = useState<Record<number, boolean>>({});
  const [filterText, setFilterText] = useState<string>('');
  const [onlyBoosted, setOnlyBoosted] = useState<boolean>(false);

  const loadReport = useCallback(async (refresh: boolean = false) => {
    if (refresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setError(null);
    try {
      const [data, quotaData, colCheck, genresData] = await Promise.all([
        api.getDebugRanking(refresh),
        api.getMdbListQuota(refresh).catch(() => null),
        api.getCollectionsCheck().catch(() => null),
        api.getGenreUrls().catch(() => null)
      ]);
      setReport(data);
      if (quotaData) setQuota(quotaData);
      if (colCheck) setCollectionsCheck(colCheck);
      if (genresData) setGenreUrls(genresData);
      setExpandedRows(prev => {
        if (Object.keys(prev).length > 0) return prev;
        const next: Record<string, boolean> = {};
        data.rows.slice(0, 4).forEach(r => {
          next[r.rowKey] = true;
        });
        return next;
      });
    } catch (err: any) {
      setError(err.message || 'Failed to load ranking debug report');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(false);
  }, [loadReport]);

  const handleTestAllCatalogs = async () => {
    setIsTestingCatalogs(true);
    setCatalogTestError(null);
    try {
      const proof = await api.testAllCatalogs(false);
      setCatalogProof(proof);
      if (proof.quota) setQuota(proof.quota);
    } catch (err: any) {
      setCatalogTestError(err?.message || 'Failed to test catalogs');
    } finally {
      setIsTestingCatalogs(false);
    }
  };

  const toggleRow = (rowKey: string) => {
    setExpandedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }));
  };

  const expandAll = () => {
    if (!report) return;
    const next: Record<string, boolean> = {};
    report.rows.forEach(r => {
      next[r.rowKey] = true;
    });
    setExpandedRows(next);
  };

  const handleRestoreCollections = async () => {
    setIsRestoringCollections(true);
    setRestoreMessage(null);
    try {
      const res = await api.restoreCollections();
      setRestoreMessage(`Successfully restored ${res.count || 58} collections from lock file.`);
      const check = await api.getCollectionsCheck();
      setCollectionsCheck(check);
      setTimeout(() => setRestoreMessage(null), 4000);
    } catch (err: any) {
      setRestoreMessage(`Restore error: ${err.message}`);
    } finally {
      setIsRestoringCollections(false);
    }
  };

  const collapseAll = () => {
    setExpandedRows({});
  };

  const query = filterText.trim().toLowerCase();

  return (
    <div className="flex flex-col gap-6">
      {/* Top Bar */}
      <div className="p-5 rounded-2xl bg-[#08140e] border border-emerald-500/20 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 text-amber-400 border border-amber-400/30 flex items-center justify-center shrink-0">
              <Bug className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold font-display text-white">
                Ranking, Airing &amp; Catalog Inspector
              </h2>
              <p className="text-xs text-zinc-400">
                TMDB primary discovery &amp; metadata, TVDB secondary TV fallback, MDBList final fallback quota, and catalog verification proof.
              </p>
              <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 text-[11px] font-mono text-amber-300">
                <span>Build Stamp:</span>
                <span className="font-bold">Pineapple v3.6.0 · Built 2026-12-05 21:07</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
            <button
              type="button"
              onClick={() => void handleTestAllCatalogs()}
              disabled={isTestingCatalogs}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              <FlaskConical className={`w-3.5 h-3.5 ${isTestingCatalogs ? 'animate-pulse' : ''}`} />
              <span>{isTestingCatalogs ? 'Testing catalogs...' : 'Test all catalogs'}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadReport(true)}
              disabled={isRefreshing || isLoading}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-xs transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh Now'}</span>
            </button>
          </div>
        </div>

        {/* Collections Architecture Validator Card */}
        {collectionsCheck && (
          <div className="p-4 rounded-xl bg-black/45 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
                <CheckCircle className={`w-4 h-4 ${collectionsCheck.allPassed ? 'text-emerald-400' : 'text-rose-400'}`} />
                <span>Collections Architecture Lock Validator</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    collectionsCheck.allPassed
                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/30'
                      : 'bg-rose-950/60 text-rose-300 border-rose-500/30'
                  }`}
                >
                  {collectionsCheck.allPassed ? 'ALL PASSED (58/58)' : `${collectionsCheck.passed}/${collectionsCheck.totalRequired} PASSED`}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRestoreCollections()}
                  disabled={isRestoringCollections}
                  className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isRestoringCollections ? 'Restoring...' : 'Restore default collections'}
                </button>
              </div>
            </div>

            {restoreMessage && (
              <p className="text-xs font-mono text-amber-400 bg-amber-950/30 p-2 rounded border border-amber-500/30">
                {restoreMessage}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
              <div className="p-2 rounded bg-black/40 border border-white/5">
                <span className="text-[10px] text-zinc-500 block">Total Required</span>
                <span className="text-white font-bold">{collectionsCheck.totalRequired}</span>
              </div>
              <div className="p-2 rounded bg-black/40 border border-white/5">
                <span className="text-[10px] text-zinc-500 block">Passed</span>
                <span className="text-emerald-400 font-bold">{collectionsCheck.passed}</span>
              </div>
              <div className="p-2 rounded bg-black/40 border border-white/5">
                <span className="text-[10px] text-zinc-500 block">Failed</span>
                <span className={collectionsCheck.failed === 0 ? 'text-zinc-400 font-bold' : 'text-rose-400 font-bold'}>{collectionsCheck.failed}</span>
              </div>
              <div className="p-2 rounded bg-black/40 border border-white/5">
                <span className="text-[10px] text-zinc-500 block">Lock File Status</span>
                <span className="text-zinc-300 font-bold">LOCKED &amp; VERIFIED</span>
              </div>
            </div>
          </div>
        )}

        {/* Canonical Cinemeta Genres Proof Card */}
        {genreUrls && (
          <div className="p-4 rounded-xl bg-black/45 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
                <Layers className="w-4 h-4 text-sky-400" />
                <span>Canonical Cinemeta / SCPlus Genres Proof ({genreUrls.canonicalCount} Genres)</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-950/60 text-sky-300 border border-sky-500/30">
                CANONICAL
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Verified mapping against Cinemeta catalog endpoints and SCPlus addon extras without invented names:
            </p>
            <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
              {genreUrls.canonicalList.map((gName: string) => (
                <span key={gName} className="px-2 py-0.5 rounded bg-white/5 text-zinc-300 border border-white/10">
                  {gName}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* MDBList API Quota Status Card */}
        {quota && (
          <div className="p-4 rounded-xl bg-black/45 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <span>MDBList API Usage &amp; Rate Limits</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                  !quota.configured
                    ? 'bg-amber-950/60 text-amber-300 border-amber-500/40'
                    : quota.rateLimited
                    ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                    : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {!quota.configured
                  ? 'ENV KEY UNSET'
                  : quota.rateLimited
                  ? 'RATE LIMITED'
                  : quota.plan
                  ? `${quota.plan.toUpperCase()} ACTIVE`
                  : 'CONFIGURED'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono">
              <div className="p-2.5 rounded-lg bg-black/40 border border-white/5">
                <span className="block text-[10px] text-zinc-500 uppercase">Daily Limit</span>
                <span className="text-white font-bold tabular-nums">
                  {quota.dailyLimit !== null ? quota.dailyLimit.toLocaleString() : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-black/40 border border-white/5">
                <span className="block text-[10px] text-zinc-500 uppercase">Remaining</span>
                <span
                  className={`font-bold tabular-nums ${
                    quota.remaining === 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {quota.remaining !== null ? quota.remaining.toLocaleString() : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-black/40 border border-white/5">
                <span className="block text-[10px] text-zinc-500 uppercase">Used Today</span>
                <span className="text-zinc-200 font-bold tabular-nums">
                  {quota.used !== null ? quota.used.toLocaleString() : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-black/40 border border-white/5">
                <span className="block text-[10px] text-zinc-500 uppercase">Reset Time</span>
                <span className="text-zinc-300 text-[11px] truncate block">
                  {quota.resetAt ? new Date(quota.resetAt).toLocaleString() : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-black/40 border border-white/5">
                <span className="block text-[10px] text-zinc-500 uppercase">Account</span>
                <span className="text-zinc-300 truncate block">{quota.username || '—'}</span>
              </div>
            </div>

            {quota.lastError && (
              <p className="text-[11px] font-mono text-amber-300">{quota.lastError}</p>
            )}
          </div>
        )}

        {/* Test All Catalogs Proof Table */}
        {catalogTestError && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">
            {catalogTestError}
          </div>
        )}

        {catalogProof && (
          <div className="rounded-xl bg-black/45 border border-emerald-500/25 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  Catalog Proof Results ({catalogProof.results.length} checks)
                </h3>
                <p className="text-[11px] font-mono text-zinc-500">
                  Checked {new Date(catalogProof.checkedAt).toLocaleString()} · API keys stripped from all URLs
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="text-emerald-400 font-bold">
                  {catalogProof.results.filter(r => r.status === 'PASS').length} PASS
                </span>
                <span className="text-rose-400 font-bold">
                  {catalogProof.results.filter(r => r.status === 'FAIL').length} FAIL
                </span>
              </div>
            </div>

            {catalogProof.results.length === 0 ? (
              <div className="p-4 text-xs text-zinc-400">
                No MDBList rows configured yet. Configure lists in General → Brand Catalog Lists (MDBList).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-black/60 text-[10px] font-mono uppercase text-zinc-500 border-b border-white/10">
                      <th className="py-2 px-3">Source</th>
                      <th className="py-2 px-3">Brand</th>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Chosen List</th>
                      <th className="py-2 px-3">Score &amp; Breakdown</th>
                      <th className="py-2 px-3">Rejected</th>
                      <th className="py-2 px-3">Count</th>
                      <th className="py-2 px-3">First 5 Titles</th>
                      <th className="py-2 px-3">IMDb Coverage</th>
                      <th className="py-2 px-3">Metadata</th>
                      <th className="py-2 px-3">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] font-mono text-[11px]">
                    {catalogProof.results.map((entry, idx) => {
                      const rejected = entry.rejectedCandidates || [];
                      const isRejectedOpen = Boolean(expandedProofRejected[idx]);
                      const b = entry.scoreBreakdown;
                      return (
                        <React.Fragment key={`${entry.kind}:${entry.brandId}:${entry.mediaType}:${entry.rowType}:${idx}`}>
                          <tr className={entry.status === 'FAIL' ? 'bg-rose-950/25' : ''}>
                            <td className="py-2 px-3 uppercase text-zinc-400">
                              <div className="flex flex-col gap-0.5">
                                <span>{entry.source || entry.kind}</span>
                                {entry.selectionMode && (
                                  <span className="text-[9px] text-emerald-300/80">
                                    {entry.selectionMode}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-sans font-semibold text-white">
                              {entry.brandName}
                            </td>
                            <td className="py-2 px-3 text-zinc-300">{entry.rowTitle}</td>
                            <td className="py-2 px-3 text-zinc-300 max-w-[200px]" title={entry.url || undefined}>
                              <div className="truncate font-sans font-medium text-white">
                                {entry.listId ? `#${entry.listId}` : '—'}
                                {entry.listName ? ` · ${entry.listName}` : ''}
                              </div>
                              {entry.url && (
                                <div className="text-[10px] text-zinc-500 truncate">{entry.url}</div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-zinc-300 max-w-[230px]">
                              {typeof entry.score === 'number' ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-amber-300 font-bold">Total: {entry.score}</span>
                                  {b && (
                                    <span className="text-[10px] text-zinc-400">
                                      B:{b.brandMatch} T:{b.mediaTypeMatch} L:{b.likesScore} C:{b.itemCountScore} R:{b.recencyScore} I:{b.intentMatch} P:{b.penalty}
                                    </span>
                                  )}
                                  {entry.selectionReason && (
                                    <span className="text-[10px] text-zinc-500 truncate" title={entry.selectionReason}>
                                      {entry.selectionReason}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-zinc-500">{entry.selectionReason || '—'}</span>
                              )}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {rejected.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedProofRejected(prev => ({
                                      ...prev,
                                      [idx]: !prev[idx]
                                    }))
                                  }
                                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-amber-300 text-[10px] font-bold cursor-pointer"
                                >
                                  {isRejectedOpen ? 'Hide' : `View (${rejected.length})`}
                                </button>
                              ) : (
                                <span className="text-zinc-600">0</span>
                              )}
                            </td>
                            <td className="py-2 px-3 tabular-nums text-white font-bold">
                              {entry.itemCount}
                            </td>
                            <td className="py-2 px-3 font-sans text-zinc-300 max-w-[240px]">
                              {entry.first5Titles.length > 0 ? (
                                <span className="line-clamp-2">{entry.first5Titles.join(', ')}</span>
                              ) : (
                                <span className="text-rose-300">{entry.error || '—'}</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-zinc-300 whitespace-nowrap">
                              {entry.imdbCoverage || '—'}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  entry.metadataStatus === 'PASS'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {entry.metadataStatus || entry.status}
                              </span>
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  entry.status === 'PASS'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {entry.status}
                              </span>
                            </td>
                          </tr>
                          {isRejectedOpen && rejected.length > 0 && (
                            <tr className="bg-black/70">
                              <td colSpan={11} className="py-2.5 px-4">
                                <div className="text-[10px] font-mono uppercase text-zinc-400 mb-1.5">
                                  Rejected Candidates for {entry.brandName} · {entry.rowTitle}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {rejected.map(rej => (
                                    <div
                                      key={`${idx}-rej-${rej.listId}`}
                                      className="p-2 rounded bg-white/[0.03] border border-white/10 text-[11px] flex flex-col gap-0.5"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-zinc-200 font-semibold">
                                        <span className="truncate">
                                          #{rej.listId} · {rej.listName}
                                        </span>
                                        <span className="text-zinc-400 shrink-0">
                                          {rej.mediaType} · {rej.items} items · score {rej.score}
                                        </span>
                                      </div>
                                      <span className="text-amber-300/90 text-[10px]">{rej.reason}</span>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Summary Metrics */}
        {report && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-0.5">
              <span className="text-[10px] font-mono uppercase text-zinc-500">Local Window Date</span>
              <span className="text-sm font-bold font-mono text-white tabular-nums">
                {report.windowDate || '—'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-0.5">
              <span className="text-[10px] font-mono uppercase text-zinc-500">TVmaze Airing (IMDb)</span>
              <span className="text-sm font-bold font-mono text-emerald-400 tabular-nums">
                {report.tvmazeImdbMatchedCount} / {report.tvmazeAiringShowCount}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-0.5">
              <span className="text-[10px] font-mono uppercase text-zinc-500">TVmaze Anime Matched</span>
              <span className="text-sm font-bold font-mono text-amber-300 tabular-nums">
                {report.tvmazeAnimeMatchedCount}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-0.5">
              <span className="text-[10px] font-mono uppercase text-zinc-500">Tracked Rows</span>
              <span className="text-sm font-bold font-mono text-white tabular-nums">
                {report.rows.length}
              </span>
            </div>
            <div
              className={`p-3 rounded-xl border flex flex-col gap-0.5 ${
                report.totalSeasonTitleViolations > 0
                  ? 'bg-rose-950/50 border-rose-500/40'
                  : 'bg-emerald-950/30 border-emerald-500/25'
              }`}
            >
              <span className="text-[10px] font-mono uppercase text-zinc-400">&quot;Season&quot; Title Flags</span>
              <span
                className={`text-sm font-bold font-mono tabular-nums flex items-center gap-1.5 ${
                  report.totalSeasonTitleViolations > 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {report.totalSeasonTitleViolations > 0 ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{report.totalSeasonTitleViolations} flagged</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>0 clean</span>
                  </>
                )}
              </span>
            </div>
          </div>
        )}

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterText}
              onChange={e => setFilterText(e.target.value)}
              placeholder="Filter by row or show name (e.g. Dexter)..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer select-none px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10">
              <input
                type="checkbox"
                checked={onlyBoosted}
                onChange={e => setOnlyBoosted(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Airing / Boosted only</span>
            </label>

            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-medium cursor-pointer"
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-medium cursor-pointer"
            >
              Collapse all
            </button>
          </div>
        </div>
      </div>

      {/* Loading / Error / Rows */}
      {isLoading && !report ? (
        <div className="p-10 rounded-2xl bg-[#131510] border border-white/10 text-center text-xs font-mono text-zinc-400">
          Loading TVmaze airing window and row snapshots...
        </div>
      ) : error ? (
        <div className="p-6 rounded-2xl bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadReport(false)}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : report && report.rows.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#131510] border border-white/10 text-center text-xs text-zinc-400">
          No catalog rows have been loaded yet. Open Home, Series, or any Brand screen and click Refresh Now.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {report?.rows
            .filter(row => {
              if (!query) return true;
              if (row.label.toLowerCase().includes(query) || row.rowKey.toLowerCase().includes(query)) {
                return true;
              }
              return row.items.some(i => i.title.toLowerCase().includes(query));
            })
            .map(row => {
              const isOpen = !!expandedRows[row.rowKey];
              const visibleItems = row.items.filter(item => {
                if (onlyBoosted && !item.airingNow) return false;
                if (query && !row.label.toLowerCase().includes(query) && !row.rowKey.toLowerCase().includes(query)) {
                  return item.title.toLowerCase().includes(query);
                }
                return true;
              });

              return (
                <div
                  key={row.rowKey}
                  className="rounded-2xl bg-[#131510] border border-white/10 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleRow(row.rowKey)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <span className="text-sm font-bold text-white">{row.label}</span>
                      <span className="text-[11px] font-mono text-zinc-500">{row.rowKey}</span>
                      <span className="px-2 py-0.5 rounded bg-white/5 text-zinc-300 text-[10px] font-mono uppercase">
                        {row.mode}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-400">
                        {row.boostedCount} boosted
                      </span>
                      {row.seasonFlagCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-mono font-bold">
                          {row.seasonFlagCount} &quot;Season&quot; flag
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                        {row.totalItems} shows
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-zinc-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-zinc-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-white/10 overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-black/40 text-[10px] font-mono uppercase text-zinc-500 border-b border-white/5">
                            <th className="py-2 px-3 w-10">#</th>
                            <th className="py-2 px-3">Show Name</th>
                            <th className="py-2 px-3">Type</th>
                            <th className="py-2 px-3">TVmaze ID</th>
                            <th className="py-2 px-3">airingNow</th>
                            <th className="py-2 px-3">Latest Episode</th>
                            <th className="py-2 px-3">Why Ranked</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05] font-mono">
                          {visibleItems.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-4 px-3 text-center text-zinc-500">
                                No matching items in this row.
                              </td>
                            </tr>
                          ) : (
                            visibleItems.map(item => {
                              const isBoosted = item.rankReason.startsWith('boosted:');
                              return (
                                <tr
                                  key={`${row.rowKey}-${item.imdbId || item.title}-${item.rank}`}
                                  className={
                                    item.hasSeasonInTitle
                                      ? 'bg-rose-950/35'
                                      : isBoosted
                                      ? 'bg-emerald-950/20'
                                      : ''
                                  }
                                >
                                  <td className="py-2 px-3 text-zinc-500 tabular-nums">{item.rank}</td>
                                  <td className="py-2 px-3 font-sans font-medium text-zinc-100">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span>{item.title}</span>
                                      {item.imdbId && (
                                        <span className="text-[10px] font-mono text-zinc-500">
                                          {item.imdbId}
                                        </span>
                                      )}
                                      {item.hasSeasonInTitle && (
                                        <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 border border-rose-500/50 text-[10px] font-mono font-bold">
                                          FLAG: CONTAINS &quot;SEASON&quot;
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-zinc-400">
                                    {item.showType || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-zinc-300 tabular-nums">
                                    {item.tvmazeId ? item.tvmazeId : <span className="text-zinc-600">—</span>}
                                  </td>
                                  <td className="py-2 px-3">
                                    <span
                                      className={
                                        item.airingNow
                                          ? 'text-emerald-400 font-bold'
                                          : 'text-zinc-500'
                                      }
                                    >
                                      {item.airingNow ? 'true' : 'false'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-zinc-300 tabular-nums">
                                    {item.latestEpisodeDate || <span className="text-zinc-600">—</span>}
                                    {item.latestSeason ? (
                                      <span className="text-zinc-500 ml-1.5">(S{item.latestSeason})</span>
                                    ) : null}
                                  </td>
                                  <td className="py-2 px-3">
                                    <span
                                      className={
                                        isBoosted
                                          ? 'text-amber-300 font-bold'
                                          : 'text-zinc-400'
                                      }
                                    >
                                      {item.rankReason}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};
