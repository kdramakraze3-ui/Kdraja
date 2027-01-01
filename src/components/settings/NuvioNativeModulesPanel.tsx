import React, { useEffect, useState } from 'react';
import {
  Disc3,
  Download,
  Pause,
  Play,
  Radio,
  Subtitles,
  Trash2,
  X
} from 'lucide-react';
import { isAndroidNativeApp } from '../../services/androidNative.js';
import {
  AssSubtitleCapabilities,
  BluRayScanResult,
  OfflineDownloadEntry,
  OfflineDownloadNative,
  OfflineDownloadStats,
  getAssSubtitleCapabilities,
  listOfflineDownloads,
  parseAssSubtitleAuto,
  parseNzbAuto,
  scanBluRayFolderNative,
  testNntpServerNative
} from '../../services/nuvioNativeModules.js';
import {
  ParsedAssScript,
  ParsedNzb,
  formatBluRayDuration,
  formatTransferBytes,
  formatTransferSpeed,
  validateNntpConfig
} from '../../utils/nuvioNativeLogic.js';

type NativeTab = 'downloads' | 'ass' | 'bluray' | 'usenet';

interface NuvioNativeModulesPanelProps {
  onShowToast?: (message: string) => void;
}

export const NuvioNativeModulesPanel: React.FC<NuvioNativeModulesPanelProps> = ({
  onShowToast
}) => {
  const isNative = isAndroidNativeApp();
  const [activeTab, setActiveTab] = useState<NativeTab>('downloads');

  // Downloads state
  const [downloads, setDownloads] = useState<OfflineDownloadEntry[]>([]);
  const [stats, setStats] = useState<OfflineDownloadStats | null>(null);
  const [dlTitle, setDlTitle] = useState('');
  const [dlUrl, setDlUrl] = useState('');

  // ASS/SSA state
  const [assCaps, setAssCaps] = useState<AssSubtitleCapabilities | null>(null);
  const [assInput, setAssInput] = useState('');
  const [assResult, setAssResult] = useState<ParsedAssScript | null>(null);

  // Blu-ray state
  const [bdPath, setBdPath] = useState('/storage/emulated/0/Download/');
  const [bdResult, setBdResult] = useState<BluRayScanResult | null>(null);
  const [bdScanning, setBdScanning] = useState(false);

  // Usenet / NNTP state
  const [nntpHost, setNntpHost] = useState('');
  const [nntpPort, setNntpPort] = useState(563);
  const [nntpSsl, setNntpSsl] = useState(true);
  const [nntpUser, setNntpUser] = useState('');
  const [nntpPass, setNntpPass] = useState('');
  const [nntpStatus, setNntpStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [nntpTesting, setNntpTesting] = useState(false);
  const [nzbInput, setNzbInput] = useState('');
  const [nzbResult, setNzbResult] = useState<ParsedNzb | null>(null);

  const refreshDownloads = async () => {
    try {
      const res = await listOfflineDownloads();
      setDownloads(res.items);
      setStats(res.stats);
    } catch {}
  };

  useEffect(() => {
    void refreshDownloads();
    void getAssSubtitleCapabilities().then(setAssCaps);
    if (!isNative) return;
    let handle: { remove: () => Promise<void> } | null = null;
    void OfflineDownloadNative.addListener('downloadProgress', () => {
      void refreshDownloads();
    }).then(h => {
      handle = h;
    }).catch(() => {});
    return () => {
      if (handle) void handle.remove();
    };
  }, [isNative]);

  const handleEnqueue = async () => {
    const cleanUrl = dlUrl.trim();
    if (!cleanUrl) return;
    if (!isNative) {
      onShowToast?.('Offline background downloads execute inside the Android APK');
      return;
    }
    try {
      const safeName = (dlTitle.trim() || 'video').replace(/[^a-zA-Z0-9._-]/g, '_') + '.mkv';
      await OfflineDownloadNative.enqueue({
        url: cleanUrl,
        title: dlTitle.trim() || 'Media Download',
        filename: safeName,
        kind: cleanUrl.includes('/api/torrent/') ? 'torrent' : 'http'
      });
      setDlTitle('');
      setDlUrl('');
      await refreshDownloads();
      onShowToast?.('Queued for offline download');
    } catch (err: any) {
      onShowToast?.(err?.message || 'Failed to enqueue download');
    }
  };

  const handleDownloadAction = async (action: 'pause' | 'resume' | 'cancel' | 'remove', id: string) => {
    if (!isNative) return;
    try {
      await OfflineDownloadNative[action]({ id });
      await refreshDownloads();
    } catch {}
  };

  const handleParseAss = async () => {
    if (!assInput.trim()) return;
    const parsed = await parseAssSubtitleAuto(assInput);
    setAssResult(parsed);
    onShowToast?.(`Parsed ${parsed.styles.length} style(s) & ${parsed.eventsCount} cue(s)`);
  };

  const handleScanBluRay = async () => {
    setBdScanning(true);
    try {
      const res = await scanBluRayFolderNative(bdPath);
      setBdResult(res);
    } finally {
      setBdScanning(false);
    }
  };

  const handleTestNntp = async () => {
    const check = validateNntpConfig({ host: nntpHost, port: nntpPort, ssl: nntpSsl });
    if (!check.ok) {
      setNntpStatus({ ok: false, text: check.error || 'Invalid NNTP config' });
      return;
    }
    setNntpTesting(true);
    setNntpStatus(null);
    try {
      const res = await testNntpServerNative({
        host: nntpHost.trim(),
        port: nntpPort,
        ssl: nntpSsl,
        username: nntpUser || undefined,
        password: nntpPass || undefined
      });
      setNntpStatus({
        ok: res.ok,
        text: res.ok ? res.banner || 'Connected successfully' : res.error || 'Connection failed'
      });
    } finally {
      setNntpTesting(false);
    }
  };

  const handleParseNzb = async () => {
    if (!nzbInput.trim()) return;
    const parsed = await parseNzbAuto(nzbInput);
    setNzbResult(parsed);
    onShowToast?.(`Parsed ${parsed.fileCount} file(s) from NZB`);
  };

  const tabs: Array<{ id: NativeTab; label: string; icon: React.ReactNode }> = [
    { id: 'downloads', label: 'Offline Downloads', icon: <Download className="w-3.5 h-3.5" /> },
    { id: 'ass', label: 'ASS/SSA & libass', icon: <Subtitles className="w-3.5 h-3.5" /> },
    { id: 'bluray', label: 'Blu-ray BDMV', icon: <Disc3 className="w-3.5 h-3.5" /> },
    { id: 'usenet', label: 'Usenet / NNTP', icon: <Radio className="w-3.5 h-3.5" /> }
  ];

  return (
    <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Native Android APK Modules
          </h3>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {isNative
              ? 'Running inside Android APK — native services active.'
              : 'Compiled into GitHub Actions Android APK. ASS/SSA & NZB parsers also work here.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-white/10 pb-2" role="tablist" aria-label="Native Android modules">
        {tabs.map(t => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-400/20 text-sky-200 border border-sky-400/40'
                  : 'bg-black/30 text-zinc-400 hover:text-zinc-200 border border-white/5'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'downloads' && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] gap-2">
            <input
              type="text"
              value={dlTitle}
              onChange={e => setDlTitle(e.target.value)}
              placeholder="Title (optional)"
              className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300"
            />
            <input
              type="url"
              value={dlUrl}
              onChange={e => setDlUrl(e.target.value)}
              placeholder="Direct HTTP/HTTPS or local torrent stream URL"
              className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300"
            />
            <button
              type="button"
              onClick={handleEnqueue}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              Queue
            </button>
          </div>
          {stats && stats.totalDownloadedBytes > 0 && (
            <p className="text-[11px] text-zinc-400 tabular-nums">
              Active: {stats.activeCount} · Queued: {stats.queuedCount} · Completed: {stats.completedCount} · Speed: {formatTransferSpeed(stats.totalSpeedBytesPerSec)} · Stored: {formatTransferBytes(stats.totalDownloadedBytes)}
            </p>
          )}
          {downloads.length === 0 ? (
            <p className="text-[11px] text-zinc-500 p-3 rounded-xl bg-black/25 border border-white/5">
              {isNative
                ? 'No offline downloads queued yet. Supports HTTP byte-range resume and sequential foreground queuing.'
                : 'Sequential Android foreground download queue (HTTP byte-range resume, WakeLock & notification progress) activates inside the Android APK build.'}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {downloads.map(item => {
                const pct =
                  item.totalBytes > 0
                    ? Math.min(100, Math.round((item.downloadedBytes / item.totalBytes) * 100))
                    : 0;
                return (
                  <div key={item.id} className="p-3 rounded-xl bg-black/35 border border-white/5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{item.title}</span>
                      <span className="text-[11px] font-mono text-sky-300 shrink-0">{item.status}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-sky-400 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 tabular-nums">
                      <span>
                        {formatTransferBytes(item.downloadedBytes)}
                        {item.totalBytes > 0 ? ` / ${formatTransferBytes(item.totalBytes)} (${pct}%)` : ''}
                        {item.status === 'downloading' ? ` · ${formatTransferSpeed(item.speedBytesPerSec)}` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.status === 'downloading' || item.status === 'queued' ? (
                          <button type="button" onClick={() => handleDownloadAction('pause', item.id)} aria-label="Pause" className="p-1 rounded bg-white/5 hover:bg-white/15 cursor-pointer">
                            <Pause className="w-3.5 h-3.5" />
                          </button>
                        ) : item.status !== 'completed' ? (
                          <button type="button" onClick={() => handleDownloadAction('resume', item.id)} aria-label="Resume" className="p-1 rounded bg-white/5 hover:bg-white/15 cursor-pointer">
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                        <button type="button" onClick={() => handleDownloadAction('cancel', item.id)} aria-label="Cancel" className="p-1 rounded bg-white/5 hover:bg-white/15 cursor-pointer">
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDownloadAction('remove', item.id)} aria-label="Remove" className="p-1 rounded bg-white/5 hover:bg-rose-500/20 text-rose-300 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'ass' && (
        <div className="flex flex-col gap-2.5">
          <p className="text-[11px] text-zinc-400">
            Active renderer: <span className="font-mono text-sky-300">{assCaps?.renderer || 'checking...'}</span>
            {assCaps ? ` · libass: ${assCaps.hasLibass ? 'bundled' : 'fallback parser'} · libmpv: ${assCaps.hasLibmpv ? 'bundled' : 'optional'} · ffmpeg: ${assCaps.hasFfmpeg ? 'bundled' : 'optional'}` : ''}
          </p>
          <textarea
            value={assInput}
            onChange={e => setAssInput(e.target.value)}
            rows={4}
            placeholder="Paste ASS/SSA subtitle script to inspect styles, resolution, and dialogue cues..."
            className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs font-mono text-zinc-200 focus:outline-none focus:border-sky-300"
          />
          <button
            type="button"
            onClick={handleParseAss}
            className="self-start px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs cursor-pointer"
          >
            Inspect ASS/SSA Script
          </button>
          {assResult && (
            <div className="p-3 rounded-xl bg-black/30 border border-white/5 text-[11px] text-zinc-300 space-y-1">
              <p>Title: {assResult.title || 'Untitled'} · Resolution: {assResult.playResX}×{assResult.playResY} · Styles: {assResult.styles.length} · Dialogue cues: {assResult.eventsCount}</p>
              {assResult.styles.slice(0, 4).map(st => (
                <p key={st.name} className="font-mono text-zinc-400">
                  {st.name}: {st.fontName} {st.fontSize}px · outline {st.outlineWidth} · {st.primaryColorHex}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'bluray' && (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={bdPath}
              onChange={e => setBdPath(e.target.value)}
              placeholder="/storage/emulated/0/Movies/DiscFolder"
              className="flex-1 px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-sky-300"
            />
            <button
              type="button"
              onClick={handleScanBluRay}
              disabled={bdScanning}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
            >
              {bdScanning ? 'Scanning…' : 'Scan BDMV / BDAV'}
            </button>
          </div>
          {bdResult && (
            <div className="p-3 rounded-xl bg-black/30 border border-white/5 text-[11px] text-zinc-300 space-y-1">
              <p className="font-semibold">
                Type: {bdResult.discType} · Playlists: {bdResult.playlists.length} · M2TS Streams: {bdResult.streams.length}
              </p>
              {bdResult.mainFeature && (
                <p className="text-sky-300 font-mono">
                  Main Feature: {bdResult.mainFeature.playlist} ({formatBluRayDuration(bdResult.mainFeature.durationSec)})
                </p>
              )}
              {bdResult.error && <p className="text-amber-300">{bdResult.error}</p>}
            </div>
          )}
        </div>
      )}

      {activeTab === 'usenet' && (
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <input
              type="text"
              value={nntpHost}
              onChange={e => setNntpHost(e.target.value)}
              placeholder="news.provider.com"
              className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300"
            />
            <input
              type="number"
              value={nntpPort}
              onChange={e => setNntpPort(Number(e.target.value) || 563)}
              placeholder="563"
              className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300"
            />
            <input
              type="text"
              value={nntpUser}
              onChange={e => setNntpUser(e.target.value)}
              placeholder="Username (optional)"
              className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300"
            />
            <input
              type="password"
              value={nntpPass}
              onChange={e => setNntpPass(e.target.value)}
              placeholder="Password (optional)"
              className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-300"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={nntpSsl}
                onChange={e => {
                  const next = e.target.checked;
                  setNntpSsl(next);
                  setNntpPort(next ? 563 : 119);
                }}
                className="accent-sky-300"
              />
              <span>TLS / NNTPS (563)</span>
            </label>
            <button
              type="button"
              onClick={handleTestNntp}
              disabled={nntpTesting}
              className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
            >
              {nntpTesting ? 'Testing…' : 'Test NNTP Server'}
            </button>
          </div>
          {nntpStatus && (
            <p className={`text-[11px] ${nntpStatus.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
              {nntpStatus.text}
            </p>
          )}
          <textarea
            value={nzbInput}
            onChange={e => setNzbInput(e.target.value)}
            rows={3}
            placeholder="Paste NZB XML to parse files, segments, and total size..."
            className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs font-mono text-zinc-200 focus:outline-none focus:border-sky-300"
          />
          <button
            type="button"
            onClick={handleParseNzb}
            className="self-start px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold text-xs cursor-pointer"
          >
            Parse NZB XML
          </button>
          {nzbResult && (
            <div className="p-3 rounded-xl bg-black/30 border border-white/5 text-[11px] text-zinc-300 space-y-1">
              <p>Files: {nzbResult.fileCount} · Total size: {formatTransferBytes(nzbResult.totalBytes)}</p>
              {nzbResult.files.slice(0, 4).map(f => (
                <p key={f.subject} className="truncate font-mono text-zinc-400">
                  {f.subject} ({f.segments.length} segs · {formatTransferBytes(f.totalBytes)})
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
