import { AddonStreamItem } from '../types/index.js';
import { isEmbedServerStream } from './embedServers.js';

export type ProviderFilter = 'all' | 'playable' | 'direct' | 'embed' | 'p2p' | 'external';
export type QualityFilter = 'all' | '4k' | '1080p' | '720p';
export type SortOption = 'recommended' | 'default' | 'direct_first' | 'quality_desc' | 'seeders_desc';
export type SourceViewMode = 'ranked' | 'grouped';

export type StreamKind =
  | 'direct'
  | 'hls'
  | 'embed'
  | 'p2p'
  | 'transmux'
  | 'external'
  | 'nuvio';

export interface StreamClassification {
  kind: StreamKind;
  modeLabel: string;
  shortTransportTag: string;
  isPlayable: boolean;
  isHealthy: boolean;
  isDirectVideo: boolean;
  isMagnet: boolean;
  isMkv: boolean;
  isDownloadMirror: boolean;
  isNuvioCompanion: boolean;
  cacheLabel: string | null;
}

export interface StreamCounts {
  all: number;
  playable: number;
  direct: number;
  embed: number;
  p2p: number;
  external: number;
  cached: number;
}

export interface AddonStreamGroup {
  label: string;
  streams: AddonStreamItem[];
  bestRank: number;
  playableCount: number;
}

export interface StreamFilterState {
  activeFilter: ProviderFilter;
  addonFilter: string;
  languageFilter: string;
  qualityFilter: QualityFilter;
  cachedOnly?: boolean;
  sortBy: SortOption;
  searchQuery: string;
}

export interface FormattedStreamSummary {
  addonOrigin: string;
  primaryTitle: string;
  qualityDisplay: string;
  transportTag: string;
  modeLabel: string;
  cacheLabel: string | null;
  specs: string[];
  secondaryFilename: string;
  hostLabel: string;
}

export function getCleanStreamHost(url?: string): string {
  if (!url) return '';
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return new URL(url).hostname.replace(/^www\./, '');
    }
    if (url.startsWith('magnet:?')) return 'torrent';
    if (url.startsWith('nuvio://')) return 'nuvio';
  } catch {
    return '';
  }
  return '';
}

export function getAddonGroupLabel(stream: AddonStreamItem): string {
  if (stream.id === 'provider-nuvio-companion' || stream.url?.startsWith('nuvio://')) {
    return 'Nuvio App';
  }
  const addon = (stream.addonName || '').trim();
  const scraper = (stream.scraperName || '').trim();
  const name = (stream.name || '').trim();
  const title = (stream.title || '').trim();
  const host = (stream.hostingService || '').trim();
  const url = (stream.url || '').toLowerCase();
  const combined = `${addon} ${scraper} ${name} ${title} ${host} ${url}`.toLowerCase();

  if (combined.includes('pengu')) return 'PenguPlay';
  if (combined.includes('hdhub')) return 'HdHub';
  if (combined.includes('torrentio')) return 'Torrentio';
  if (combined.includes('yastream') || ['kisskh', 'onetouchtv', 'mkvdrama'].includes(scraper.toLowerCase())) {
    return 'YaStream';
  }
  if (isEmbedServerStream(stream)) return 'Web Embeds';
  if (addon) return addon;
  if (host) return host;
  return 'Other';
}

export function getQualityRank(stream: AddonStreamItem): number {
  if (stream.is4K) return 4;
  const r = `${stream.resolution || ''} ${stream.quality || ''} ${stream.name || ''} ${stream.title || ''}`.toLowerCase();
  if (r.includes('4k') || r.includes('2160')) return 4;
  if (r.includes('1440') || r.includes('2k')) return 3.5;
  if (r.includes('1080')) return 3;
  if (r.includes('720')) return 2;
  if (r.includes('480')) return 1;
  return 0.5;
}

export function getQualityDisplayLabel(stream: AddonStreamItem): string {
  if (stream.is4K) return '4K';
  const raw = (stream.resolution || stream.quality || '').trim();
  if (raw) {
    if (/2160|4k/i.test(raw)) return '4K';
    if (/1440|2k/i.test(raw)) return '2K';
    return raw.toUpperCase();
  }
  if (stream.format === 'iframe') return 'WEB';
  if (stream.format === 'magnet' || stream.sourceType === 'torrent') return 'P2P';
  return 'HD';
}

export function detectStreamCacheLabel(stream: AddonStreamItem): string | null {
  const haystack = `${stream.name || ''} ${stream.title || ''} ${stream.providerNote || ''} ${stream.rawDetails || ''}`;
  const tagMatch = haystack.match(/\[(RD|AD|PM|TB|DL|OC|ED)\+\]/i);
  if (tagMatch) return `${tagMatch[1].toUpperCase()}+ Cached`;
  if (/\b(debrid\+|instant\s*cached|cached\s*torrent)\b/i.test(haystack)) return 'Cached';
  if (/⚡/.test(haystack)) return 'Cached';
  return null;
}

export function classifyStream(stream: AddonStreamItem): StreamClassification {
  const isMagnet = stream.format === 'magnet' || Boolean(stream.url?.startsWith('magnet:?'));
  const isNuvioCompanion =
    stream.id === 'provider-nuvio-companion' || Boolean(stream.url?.startsWith('nuvio://'));
  const isDownloadMirror =
    stream.playbackStatus === 'external_only' ||
    Boolean(stream.hostingService?.toLowerCase().includes('snvhost'));
  const isMkv = Boolean(stream.isMkv || stream.url?.toLowerCase().includes('.mkv'));
  const isHealthy =
    stream.playbackStatus !== 'hotlink_blocked' && stream.playbackStatus !== 'unsupported';
  const isDirectVideo =
    Boolean(stream.isBrowserPlayable) &&
    (stream.format === 'video' ||
      stream.sourceType === 'http' ||
      Boolean(stream.directUrl) ||
      Boolean(stream.isPixeldrain));
  const isEmbed = Boolean(stream.isBrowserPlayable) && stream.format === 'iframe';
  const cacheLabel = detectStreamCacheLabel(stream);

  let kind: StreamKind = 'external';
  let modeLabel = 'External Link';
  let shortTransportTag = 'EXT';

  if (isNuvioCompanion) {
    kind = 'nuvio';
    modeLabel = 'Companion App';
    shortTransportTag = 'APP';
  } else if (isDownloadMirror) {
    kind = 'external';
    modeLabel = 'External Mirror';
    shortTransportTag = 'MIRROR';
  } else if (isMagnet) {
    kind = 'p2p';
    modeLabel = cacheLabel ? 'Cached P2P' : 'Torrent P2P';
    shortTransportTag = 'P2P';
  } else if (stream.format === 'video' && stream.isBrowserPlayable) {
    if (stream.isHls) {
      kind = 'hls';
      modeLabel = 'Direct HLS';
      shortTransportTag = 'HLS';
    } else if (stream.isPixeldrain) {
      kind = 'direct';
      modeLabel = 'PixelDrain Proxy';
      shortTransportTag = 'DIRECT';
    } else {
      kind = 'direct';
      modeLabel = 'Direct Stream';
      shortTransportTag = 'DIRECT';
    }
  } else if (isDirectVideo) {
    kind = stream.isHls ? 'hls' : 'direct';
    modeLabel = stream.isHls ? 'Direct HLS' : 'Direct Stream';
    shortTransportTag = stream.isHls ? 'HLS' : 'DIRECT';
  } else if (isEmbed) {
    kind = 'embed';
    modeLabel = 'Web Player';
    shortTransportTag = 'WEB';
  } else if (isMkv) {
    kind = 'transmux';
    modeLabel = 'MKV Transmux';
    shortTransportTag = 'MKV';
  }

  return {
    kind,
    modeLabel,
    shortTransportTag,
    isPlayable: Boolean(stream.isBrowserPlayable),
    isHealthy,
    isDirectVideo,
    isMagnet,
    isMkv,
    isDownloadMirror,
    isNuvioCompanion,
    cacheLabel
  };
}

export function computeStreamCounts(streams: AddonStreamItem[]): StreamCounts {
  let playable = 0;
  let direct = 0;
  let embed = 0;
  let p2p = 0;
  let external = 0;
  let cached = 0;

  for (const s of streams) {
    const info = classifyStream(s);
    if (info.isPlayable) playable += 1;
    if (info.isDirectVideo) direct += 1;
    if (s.isBrowserPlayable && s.format === 'iframe') embed += 1;
    if (info.isMagnet) p2p += 1;
    if (!s.isBrowserPlayable && s.format !== 'magnet') external += 1;
    if (info.cacheLabel) cached += 1;
  }

  return {
    all: streams.length,
    playable,
    direct,
    embed,
    p2p,
    external,
    cached
  };
}

export function scoreStreamRecommendation(stream: AddonStreamItem): number {
  const info = classifyStream(stream);
  if (info.isNuvioCompanion) return -50;
  if (!info.isHealthy) return -20 + getQualityRank(stream);

  let score = 0;
  if (info.kind === 'hls' || info.kind === 'direct') score += 100;
  else if (info.kind === 'embed') score += 75;
  else if (info.kind === 'transmux') score += 60;
  else if (info.kind === 'p2p') score += info.cacheLabel ? 88 : 40;
  else score += 10;

  if (info.cacheLabel) score += 25;
  score += getQualityRank(stream) * 8;
  if (stream.hdrType) score += 3;
  if (stream.isDualAudio || stream.isMultiAudio) score += 2;
  if (typeof stream.seeders === 'number' && stream.seeders > 0) {
    score += Math.min(8, Math.log10(stream.seeders + 1) * 3);
  }
  return score;
}

export function pickBestPlayableStream(
  filteredStreams: AddonStreamItem[],
  allStreams: AddonStreamItem[]
): AddonStreamItem | null {
  const pool = filteredStreams.length > 0 ? filteredStreams : allStreams;
  if (pool.length === 0) return null;

  const playable = pool.filter(s => s.isBrowserPlayable && !classifyStream(s).isNuvioCompanion);
  if (playable.length === 0) return null;

  return [...playable].sort((a, b) => scoreStreamRecommendation(b) - scoreStreamRecommendation(a))[0] || null;
}

export function filterAndSortStreams(
  streams: AddonStreamItem[],
  filters: StreamFilterState
): AddonStreamItem[] {
  let result = [...streams];
  const queryTokens = filters.searchQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (filters.activeFilter !== 'all') {
    if (filters.activeFilter === 'playable') {
      result = result.filter(s => Boolean(s.isBrowserPlayable));
    } else if (filters.activeFilter === 'direct') {
      result = result.filter(s => classifyStream(s).isDirectVideo);
    } else if (filters.activeFilter === 'embed') {
      result = result.filter(s => Boolean(s.isBrowserPlayable) && s.format === 'iframe');
    } else if (filters.activeFilter === 'p2p') {
      result = result.filter(s => classifyStream(s).isMagnet);
    } else if (filters.activeFilter === 'external') {
      result = result.filter(s => !s.isBrowserPlayable && s.format !== 'magnet');
    }
  }

  if (filters.addonFilter !== 'all') {
    result = result.filter(s => getAddonGroupLabel(s) === filters.addonFilter);
  }

  if (filters.languageFilter === 'dual') {
    result = result.filter(s => Boolean(s.isDualAudio || s.isMultiAudio));
  } else if (filters.languageFilter !== 'all') {
    result = result.filter(s => (s.audioLanguages || []).includes(filters.languageFilter));
  }

  if (filters.qualityFilter !== 'all') {
    result = result.filter(s => {
      const q = `${s.resolution || ''} ${s.quality || ''} ${s.name || ''}`.toLowerCase();
      if (filters.qualityFilter === '4k') {
        return Boolean(s.is4K) || q.includes('4k') || q.includes('2160');
      }
      return q.includes(filters.qualityFilter);
    });
  }

  if (filters.cachedOnly) {
    result = result.filter(s => Boolean(detectStreamCacheLabel(s)));
  }

  if (queryTokens.length > 0) {
    result = result.filter(s => {
      const haystack = [
        s.name,
        s.title,
        s.filename,
        s.addonName,
        s.scraperName,
        s.hostingService,
        s.resolution,
        s.quality,
        s.videoCodec,
        s.audioCodec,
        s.audioChannels,
        s.hdrType,
        s.languageLabel,
        s.audioSummary,
        ...(s.audioLanguages || []),
        getCleanStreamHost(s.directUrl || s.url)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return queryTokens.every(tok => haystack.includes(tok));
    });
  }

  if (filters.sortBy === 'recommended') {
    result.sort((a, b) => scoreStreamRecommendation(b) - scoreStreamRecommendation(a));
  } else if (filters.sortBy === 'quality_desc') {
    result.sort((a, b) => getQualityRank(b) - getQualityRank(a) || scoreStreamRecommendation(b) - scoreStreamRecommendation(a));
  } else if (filters.sortBy === 'direct_first') {
    const modeScore = (s: AddonStreamItem) => {
      const info = classifyStream(s);
      if (info.kind === 'hls' || info.kind === 'direct') return 0;
      if (info.kind === 'embed') return 1;
      if (info.kind === 'transmux') return 2;
      if (info.kind === 'p2p') return 3;
      return 4;
    };
    result.sort((a, b) => modeScore(a) - modeScore(b) || getQualityRank(b) - getQualityRank(a));
  } else if (filters.sortBy === 'seeders_desc') {
    result.sort((a, b) => (b.seeders ?? -1) - (a.seeders ?? -1));
  }

  return result;
}

export function groupStreamsByAddon(streams: AddonStreamItem[]): AddonStreamGroup[] {
  const buckets = new Map<string, AddonStreamItem[]>();
  for (const s of streams) {
    const label = getAddonGroupLabel(s);
    const list = buckets.get(label);
    if (list) list.push(s);
    else buckets.set(label, [s]);
  }

  return Array.from(buckets.entries())
    .map(([label, list]) => ({
      label,
      streams: list,
      bestRank: Math.max(...list.map(scoreStreamRecommendation)),
      playableCount: list.filter(s => s.isBrowserPlayable).length
    }))
    .sort((a, b) => b.bestRank - a.bestRank || b.streams.length - a.streams.length);
}

export function cleanStreamDisplayText(raw: string): string {
  let text = String(raw || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ')
    .replace(/\bweb\s*link\b[:\s-]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length >= 16 && text.length % 2 === 0 && !text.includes(' ')) {
    const half = text.length / 2;
    const first = text.slice(0, half);
    const second = text.slice(half);
    if (first.toLowerCase() === second.toLowerCase()) {
      text = first;
    }
  }

  if (
    !text.includes(' ') &&
    !/\.(mkv|mp4|avi|ts|webm|m3u8|mpd)$/i.test(text) &&
    /(HLS|Nova|Lyra|Elara|Aether|audio~)/i.test(text)
  ) {
    text = text
      .replace(/(\d+p|4K)(HLS|MKV)/gi, '$1 $2 ')
      .replace(/(HLS|MKV)([A-Z])/g, '$1 $2')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Za-z])(audio)/gi, '$1 $2')
      .replace(/\s*~\s*/g, ' · ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return text;
}

export function formatStreamSummary(stream: AddonStreamItem): FormattedStreamSummary {
  const info = classifyStream(stream);
  const addonOrigin = getAddonGroupLabel(stream);
  const rawPrimary = cleanStreamDisplayText(
    stream.scraperName ||
      stream.serverName ||
      stream.addonName ||
      stream.name ||
      'Stream Source'
  );
  const isBareQualityLabel = /^(4k|2160p|4k uhd|uhd|fhd|1080p|hd|720p|480p|sd)$/i.test(rawPrimary);
  const primaryTitle =
    isBareQualityLabel && addonOrigin && addonOrigin !== 'Other'
      ? `${addonOrigin} ${rawPrimary}`
      : rawPrimary || addonOrigin || 'Stream Source';

  const hostLabel =
    (stream.hostingService || getCleanStreamHost(stream.url || stream.embedUrl || stream.directUrl)).trim();

  const specs: string[] = [];
  if (
    addonOrigin &&
    addonOrigin.toLowerCase() !== primaryTitle.toLowerCase() &&
    !primaryTitle.toLowerCase().startsWith(addonOrigin.toLowerCase() + ' ')
  ) {
    specs.push(addonOrigin);
  }
  if (
    hostLabel &&
    hostLabel.toLowerCase() !== primaryTitle.toLowerCase() &&
    hostLabel.toLowerCase() !== addonOrigin.toLowerCase()
  ) {
    specs.push(hostLabel);
  }
  if (stream.releaseSource) specs.push(stream.releaseSource);
  if (stream.videoCodec) specs.push(stream.videoCodec);
  if (stream.hdrType) specs.push(stream.hdrType);
  if (stream.audioCodec) {
    specs.push(stream.audioChannels ? `${stream.audioCodec} ${stream.audioChannels}` : stream.audioCodec);
  }
  if (stream.languageLabel) {
    specs.push(stream.languageLabel);
  } else if (stream.audioLanguages && stream.audioLanguages.length > 0) {
    specs.push(stream.audioLanguages.slice(0, 3).join(' / '));
  } else if (stream.isDualAudio || stream.isMultiAudio) {
    specs.push('Multi-Audio');
  }
  if (stream.size) specs.push(stream.size);
  if (typeof stream.seeders === 'number') specs.push(`${stream.seeders} seeds`);
  if (typeof stream.subtitlesCount === 'number' && stream.subtitlesCount > 0) {
    specs.push(`${stream.subtitlesCount} subs`);
  }

  const candidateFilename = cleanStreamDisplayText(stream.filename || stream.title || '');
  const secondaryFilename =
    candidateFilename && candidateFilename.toLowerCase() !== primaryTitle.toLowerCase()
      ? candidateFilename
      : '';

  return {
    addonOrigin,
    primaryTitle,
    qualityDisplay: getQualityDisplayLabel(stream),
    transportTag: info.shortTransportTag,
    modeLabel: info.modeLabel,
    cacheLabel: info.cacheLabel,
    specs,
    secondaryFilename,
    hostLabel
  };
}

export interface NuvioSpecTag {
  label: string;
  tone: 'resolution' | 'source' | 'hdr' | 'audio' | 'codec' | 'size' | 'cached' | 'neutral';
}

export function extractNuvioSpecTags(stream: AddonStreamItem): NuvioSpecTag[] {
  const tags: NuvioSpecTag[] = [];
  const seen = new Set<string>();
  const push = (label: string | undefined | null, tone: NuvioSpecTag['tone']) => {
    const clean = String(label || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tags.push({ label: clean, tone });
  };

  const cache = detectStreamCacheLabel(stream);
  if (cache) push(cache, 'cached');

  const qual = getQualityDisplayLabel(stream);
  if (qual && qual !== 'HD') push(qual, 'resolution');

  const text = `${stream.releaseSource || ''} ${stream.filename || ''} ${stream.title || ''}`.toLowerCase();
  if (stream.releaseSource) {
    push(stream.releaseSource, 'source');
  } else if (/\bremux\b/i.test(text)) {
    push('REMUX', 'source');
  } else if (/\bblu[-\s]?ray\b/i.test(text)) {
    push('Blu-Ray', 'source');
  } else if (/\bweb[-\s]?dl\b/i.test(text)) {
    push('WEB-DL', 'source');
  }

  if (stream.hdrType) {
    push(stream.hdrType === 'Dolby Vision' ? 'DV' : stream.hdrType, 'hdr');
  }

  if (stream.audioCodec || stream.audioChannels) {
    const audioStr = [stream.audioCodec, stream.audioChannels].filter(Boolean).join(' ');
    push(audioStr, 'audio');
  }

  if (stream.videoCodec) {
    push(stream.videoCodec, 'codec');
  }

  if (stream.size) {
    push(`SIZE ${stream.size}`, 'size');
  }

  if (typeof stream.seeders === 'number' && stream.seeders > 0) {
    push(`${stream.seeders} SEEDS`, 'neutral');
  }

  return tags;
}
