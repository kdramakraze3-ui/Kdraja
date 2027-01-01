import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Layers,
  Sparkles,
  Download,
  Check,
  Plus,
  RefreshCw,
  ExternalLink,
  Trash2,
  Tv,
  Film,
  Play,
  ShieldCheck,
  Search,
  Filter,
  CheckCircle2,
  Radio,
  FileCode,
  Volume2,
  AlertCircle,
  Clock,
  Infinity as InfinityIcon,
  KeyRound,
  GripVertical,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import { InstalledAddon, AddonStreamItem, NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import {
  recordPermanentAddonInstall,
  recordPermanentAddonRemove,
  recordPermanentAddonToggle,
} from '../services/settingsPersistence.js';
import { StreamVideoPlayer } from '../components/media/StreamVideoPlayer.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { DynamicAddonModal } from '../components/addons/DynamicAddonModal.js';
import {
  DynamicAddonUrlMode,
  HDHUB_ADDON_ID,
  HDHUB_PORTAL_URL,
  getDynamicAddonExpiryStatus,
  isDynamicUrlAddon
} from '../utils/dynamicAddon.js';
import { moveItemByDelta } from '../utils/nuvioFeatures.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { useRouter } from '../router/index.js';

interface AddonsViewProps {
  onShowToast: (msg: string) => void;
  onSelectMedia?: (media: NormalizedMediaStub) => void;
  onQuickAction?: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  trackingMap?: Record<string, TrackingRecord>;
}

// Curated verified community addons available in the repository
interface CuratedAddonEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  resources: ('stream' | 'catalog' | 'subtitles' | 'meta')[];
  manifestUrl: string;
  author: string;
  category: 'streams' | 'catalogs' | 'subtitles' | 'anime';
  isPopular?: boolean;
  isDynamicUrl?: boolean;
  portalUrl?: string;
}

const REPOSITORY_ADDONS: CuratedAddonEntry[] = [
  {
    id: 'app.xperience.3ad60bbe-80cd-49e5-849b-50d7eb5fba8d',
    name: 'Xperience',
    version: '0.1.1798786151471',
    description: '"apple eniP": custom movie & series catalogs, unified metadata, subtitles, and player support.',
    resources: ['catalog', 'meta', 'subtitles'],
    manifestUrl:
      'https://xperience-app.com/manifest/3ad60bbe-80cd-49e5-849b-50d7eb5fba8d/eyJhbGciOiJIUzI1NiJ9.eyJwaWQiOiIzYWQ2MGJiZS04MGNkLTQ5ZTUtODQ5Yi01MGQ3ZWI1ZmJhOGQiLCJraWQiOiIyOGQzZWUwMS0wNWQ3LTRjNDItODBiMi0wMmIzOGEwYTNiOGMiLCJzY29wZSI6Im1hbmlmZXN0Iiwic3ViIjoiZWE3ZmEzNmUtZGE4NC00NWMyLWI5YmMtNDVhYmE3ODU3NDgxIiwiaWF0IjowfQ.5xiFtU6wQC29CcKlNjt1yi-_Hi8IxrqbyM51D9RcPVw/manifest.json',
    author: 'Xperience (Final Meta Addon)',
    category: 'catalogs',
    isPopular: true
  },
  {
    id: 'org.streailer.trailer',
    name: 'Streailer | ElfHosted',
    version: '1.5.0',
    description: 'Trailers and TV season recaps without relying on TMDB (en-US, internal player, recaps enabled).',
    resources: ['stream'],
    manifestUrl:
      'https://streailer.elfhosted.com/%7B%22language%22%3A%22en-US%22%2C%22playerTarget%22%3A%22internal%22%2C%22externalLink%22%3Afalse%2C%22showRecap%22%3Atrue%2C%22onlyRecaps%22%3Afalse%7D/manifest.json',
    author: 'Streailer | ElfHosted',
    category: 'streams',
    isPopular: true
  },
  {
    id: 'com.aicat.0b9bd9cb-5f2f-42e6-827d-46f911741fbe.nuvio.p50312',
    name: 'Bingecat AI Assistant - Cinema',
    version: '1.48.0',
    description: 'AI-generated movie and series catalogs personalized for you (16 curated Cinema catalogs: Trending Weekly, AI Recommendations, Because You Watched, and genre picks).',
    resources: ['catalog'],
    manifestUrl: 'https://bingecat.com/stremio/0b9bd9cb-5f2f-42e6-827d-46f911741fbe/50312/nuvio/manifest.json?bcv=1',
    author: 'Bingecat AI',
    category: 'catalogs',
    isPopular: true
  },
  {
    id: HDHUB_ADDON_ID,
    name: 'HdHub',
    version: '1.0.7',
    description: 'Watch movies and series from HdHub. Free users solve a captcha for a 7-day URL, or log in with Discord on HdHub for a permanent link.',
    resources: ['stream', 'catalog'],
    manifestUrl: '',
    portalUrl: HDHUB_PORTAL_URL,
    isDynamicUrl: true,
    author: 'TheVolecitor',
    category: 'streams',
    isPopular: true
  },
  {
    id: 'com.penguplay',
    name: 'PenguPlay',
    version: '1.5.0',
    description: 'High-speed HTTP and 4K UHD/HLS streams for movies, series, and anime with multi-language subtitles.',
    resources: ['stream', 'subtitles'],
    manifestUrl:
      'https://pengu.uk/%7B%22auth_token%22%3A%224JzwXinIDDCdQzvVM_N0vgm45uRVXoSu3SK8OtVQW04%22%7D/manifest.json',
    author: 'PenguPlay',
    category: 'streams',
    isPopular: true
  },
  {
    id: 'community.yastream',
    name: 'YaStream',
    version: '0.11.5',
    description: 'Yet Another Stream. Stream Asian dramas, series, and movies directly via KissKH, OneTouchTV, and MKVDrama.',
    resources: ['catalog', 'meta', 'stream', 'subtitles'],
    manifestUrl:
      'https://yastream.tamthai.de/eyJjYXRhbG9ncyI6WyJvbmV0b3VjaHR2LnNlcmllcy5Lb3JlYW4iLCJraXNza2guc2VyaWVzLlNlYXJjaCIsImtpc3NraC5tb3ZpZS5TZWFyY2giLCJvbmV0b3VjaHR2LnNlcmllcy5TZWFyY2giLCJpZHJhbWEuc2VyaWVzLmlEcmFtYSIsImlkcmFtYS5zZXJpZXMuU2VhcmNoIl0sImNhdGFsb2ciOlsia2lzc2toIiwib25ldG91Y2h0diJdLCJzdHJlYW0iOlsia2lzc2toIiwib25ldG91Y2h0diIsIm1rdmRyYW1hIl0sIm5zZnciOmZhbHNlLCJpbmZvIjpmYWxzZSwicG9zdGVyIjoicnBkYiIsIm1mcFVybCI6IiIsInRiS2V5IjoiIiwibWZwUGFzcyI6IiJ9/manifest.json',
    author: 'tamthai.de',
    category: 'streams',
    isPopular: true
  },
  {
    id: 'community.kdramabinge',
    name: 'KDrama Binge',
    version: '1.0.0',
    description: 'Korean and Asian dramas catalog and metadata from KDrama Binge.',
    resources: ['catalog', 'meta', 'stream'],
    manifestUrl: 'https://kdrama-binge.vercel.app/eyJjYXRhbG9ncyI6WyJLLURyYW1hcyIsInRvcF9rZHJhbWFzXzIwMjUiLCJ0b3Bfa2RyYW1hc19hbGx0aW1lIiwiSi1EcmFtYXMiXSwiZW1haWwiOiIifQ==/manifest.json',
    author: 'KDrama Binge',
    category: 'catalogs',
    isPopular: true
  },
  {
    id: 'community.asian-tv',
    name: 'Asian-TV',
    version: '1.0.1',
    description: 'Discover Asian TV shows and movies (Korea, Japan, China, Anime catalogs). Catalog-only addon.',
    resources: ['catalog', 'meta'],
    manifestUrl: 'https://k-drama-kq1pjckm.on-forge.com/manifest.json',
    author: 'Asian-TV',
    category: 'catalogs',
    isPopular: true
  },
  {
    id: 'community.del-kdrama',
    name: 'DEL KDrama Series & Movies',
    version: '1.0.0',
    description: 'Korean dramas series and movies catalog from DEL Beamup.',
    resources: ['catalog', 'meta', 'stream'],
    manifestUrl: 'https://6172e63fd702-del-kdrama-series-movies.baby-beamup.club/manifest.json',
    author: 'DEL Beamup',
    category: 'catalogs',
    isPopular: true
  },
  {
    id: 'community.yukistreams',
    name: 'Yukistreams',
    version: '1.0.0',
    description: 'Yukistreams streaming provider and catalog addon.',
    resources: ['catalog', 'meta', 'stream'],
    manifestUrl: 'https://stremio.yukistreams.xyz/p.lDiF7SoQV889Rupu/manifest.json',
    author: 'Yukistreams',
    category: 'streams',
    isPopular: true
  },
  {
    id: 'com.stremio.torrentio.addon',
    name: 'Torrentio',
    version: '0.0.15',
    description: 'Scrapes torrent streams from YTS, EZTV, 1337x, TorrentGalaxy, NyaaSi, and more with seed counts and file sizes.',
    resources: ['stream'],
    manifestUrl: 'https://torrentio.strem.fun/manifest.json',
    author: 'Torrentio',
    category: 'streams',
    isPopular: true
  },
  {
    id: 'com.putrinaqibah.asian-drama',
    name: 'Asian Drama & Movies',
    version: '1.13.4',
    description: 'Country-separated Asian Drama & Movies catalog covering South Korea, China, Japan, Thailand, Taiwan, Hong Kong, and the Philippines.',
    resources: ['catalog'],
    manifestUrl:
      'https://nuvio.putrinaqibah.com/drama/eyJ2IjoxLCJjIjpbeyJpIjoia3IiLCJzIjoiYW51cCIsIm0iOiJudXAifSx7ImkiOiJjaG4iLCJzIjoiYW51cCIsIm0iOiJudXAifSx7ImkiOiJqcCIsInMiOiJhbnVwIiwibSI6Im51cCJ9LHsiaSI6InRoIiwicyI6ImFudXAiLCJtIjoibnVwIn0seyJpIjoidHciLCJzIjoiYW51cCIsIm0iOiJudXAifSx7ImkiOiJoayIsInMiOiJhbnVwIiwibSI6Im51cCJ9LHsiaSI6InBoIiwicyI6ImFudXAiLCJtIjoibnVwIn1dLCJ0IjoxLCJwIjoicHAiLCJ3IjoxfQ/manifest.json',
    author: 'putrinaqibah',
    category: 'catalogs',
    isPopular: true
  },
  {
    id: 'org.soluserv.animesub',
    name: 'AnimeSub+',
    version: '1.17.163',
    description: 'Anime stream & subtitle addon searching Nyaa, AnimeTosho, Tokyo Toshokan, Erai-raws, SeaDex, NekoBT, Comet, and StremThru Torz.',
    resources: ['stream'],
    manifestUrl: 'https://animesub.duckdns.org/u_UNz6Nntc9T_G-ik_rcy3jA/manifest.json',
    author: 'AnimeSub+',
    category: 'streams',
    isPopular: true
  }
];

export const AddonsView: React.FC<AddonsViewProps> = ({
  onShowToast,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  trackingMap
}) => {
  const { navigate } = useRouter();
  const orientation = usePosterOrientation();
  const [installedAddons, setInstalledAddons] = useState<InstalledAddon[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [customUrl, setCustomUrl] = useState<string>('');
  const [isInstallingCustom, setIsInstallingCustom] = useState<boolean>(false);
  const [actionLoadingMap, setActionLoadingMap] = useState<Record<string, boolean>>({});
  const [dynamicModalState, setDynamicModalState] = useState<{
    isOpen: boolean;
    addon: InstalledAddon | null;
    addonId?: string;
    addonName?: string;
    portalUrl?: string;
  }>({ isOpen: false, addon: null });
  const [draggedAddonId, setDraggedAddonId] = useState<string | null>(null);
  const [dragOverAddonId, setDragOverAddonId] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState<boolean>(false);

  // Catalog Browser Modal state
  const [selectedAddonForCatalog, setSelectedAddonForCatalog] = useState<InstalledAddon | null>(null);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('');
  const [selectedCatalogType, setSelectedCatalogType] = useState<string>('series');
  const [selectedCatalogGenre, setSelectedCatalogGenre] = useState<string>('All');
  const [catalogItems, setCatalogItems] = useState<any[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(false);

  const isBrowseableManifestCatalog = (cat: any) => {
    const extraArr: any[] = Array.isArray(cat?.extra) ? cat.extra : [];
    const extraReq: string[] = Array.isArray(cat?.extraRequired) ? cat.extraRequired : [];
    const requiresSearch =
      extraArr.some((e: any) => e?.name === 'search' && e?.isRequired) ||
      extraReq.includes('search');
    return !requiresSearch;
  };

  const handleOpenCatalogBrowser = async (addon: InstalledAddon) => {
    setSelectedAddonForCatalog(addon);
    setSelectedCatalogGenre('All');
    const catalogs = (addon.manifest.catalogs || []).filter(isBrowseableManifestCatalog);
    if (catalogs.length > 0) {
      const firstCat: any = catalogs[0];
      setSelectedCatalogId(firstCat.id);
      setSelectedCatalogType(firstCat.type || 'series');
      await loadCatalogItems(addon.id, firstCat.type || 'series', firstCat.id, 'All');
    }
  };

  const loadCatalogItems = async (addonId: string, type: string, catalogId: string, genre: string = selectedCatalogGenre) => {
    setIsLoadingCatalog(true);
    try {
      const res = await api.fetchAddonCatalog(addonId, type, catalogId, 0, genre);
      setCatalogItems(res.items || []);
    } catch (err) {
      console.warn('Failed to load addon catalog items:', err);
      setCatalogItems([]);
    } finally {
      setIsLoadingCatalog(false);
    }
  };

  // Stream Test Sandbox state
  const [testTitle, setTestTitle] = useState('Solo Leveling');
  const [testMediaType, setTestMediaType] = useState<'movie' | 'tv'>('tv');
  const [testSeason, setTestSeason] = useState<number>(1);
  const [testEpisode, setTestEpisode] = useState<number>(5);
  const [testStreams, setTestStreams] = useState<AddonStreamItem[]>([]);
  const [isTestingStreams, setIsTestingStreams] = useState<boolean>(false);
  const [activeTestStream, setActiveTestStream] = useState<AddonStreamItem | null>(null);

  const loadInstalledAddons = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.getInstalledAddons();
      setInstalledAddons(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('[AddonsView] Failed to load installed addons:', err);
      onShowToast('Could not load addons list from server.');
    } finally {
      setIsLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    loadInstalledAddons();
  }, [loadInstalledAddons]);

  // Map of installed addon IDs
  const installedMap = useMemo(() => {
    const map = new Map<string, InstalledAddon>();
    for (const a of installedAddons) {
      map.set(a.id, a);
    }
    return map;
  }, [installedAddons]);

  // Install an addon from manifest URL or keyword
  const handleInstallAddon = async (manifestInput: string, name?: string) => {
    setActionLoadingMap(prev => ({ ...prev, [manifestInput]: true }));
    try {
      const res = await api.installAddon(manifestInput);
      if (res.success) {
        if (res.addon) recordPermanentAddonInstall(res.addon);
        onShowToast(`Installed ${res.addon?.manifest.name || name || 'Addon'} successfully!`);
        await loadInstalledAddons();
      } else {
        onShowToast(`Installation error: ${res.error || 'Failed to install manifest'}`);
      }
    } catch (e: any) {
      onShowToast(`Error: ${e?.message || 'Network request failed'}`);
    } finally {
      setActionLoadingMap(prev => ({ ...prev, [manifestInput]: false }));
    }
  };

  // Install or renew a dynamic addon URL (7-day captcha or permanent Discord link)
  const handleSaveDynamicAddonUrl = async (
    addonId: string,
    manifestUrl: string,
    urlMode: DynamicAddonUrlMode
  ): Promise<{ success: boolean; error?: string; notice?: string }> => {
    const res = await api.renewDynamicAddon(addonId, manifestUrl, urlMode);
    if (res.success && res.addon) {
      recordPermanentAddonInstall(res.addon);
      onShowToast(
        res.notice ||
          (urlMode === 'permanent'
            ? `${res.addon.manifest.name} permanent Discord link saved!`
            : `${res.addon.manifest.name} 7-day URL saved!`)
      );
      await loadInstalledAddons();
      return { success: true, notice: res.notice };
    }
    return { success: false, error: res.error || 'Could not save dynamic addon URL.' };
  };

  // Toggle enabled/disabled
  const handleToggleAddon = async (addon: InstalledAddon) => {
    const dynStatus = getDynamicAddonExpiryStatus(addon);
    if (!addon.enabled && dynStatus.isDynamic && dynStatus.state === 'needs-setup') {
      setDynamicModalState({
        isOpen: true,
        addon,
        addonId: addon.id,
        addonName: addon.manifest.name,
        portalUrl: dynStatus.portalUrl
      });
      return;
    }
    const nextState = !addon.enabled;
    setActionLoadingMap(prev => ({ ...prev, [addon.id]: true }));
    try {
      const res = await api.toggleAddon(addon.id, nextState);
      if (res.success) {
        recordPermanentAddonToggle(addon, nextState);
        onShowToast(`${addon.manifest.name} ${nextState ? 'enabled' : 'disabled'}`);
        await loadInstalledAddons();
      }
    } catch (e: any) {
      onShowToast(`Error toggling addon: ${e?.message}`);
    } finally {
      setActionLoadingMap(prev => ({ ...prev, [addon.id]: false }));
    }
  };

  const commitAddonOrder = async (nextOrder: InstalledAddon[]) => {
    const prevOrder = installedAddons;
    setInstalledAddons(nextOrder);
    setIsReordering(true);
    try {
      const res = await api.reorderAddons(nextOrder.map(a => a.id));
      if (!res?.success) {
        setInstalledAddons(prevOrder);
        onShowToast(res?.error || 'Could not save addon order');
      } else {
        onShowToast('Addon order saved');
      }
    } catch {
      setInstalledAddons(prevOrder);
      onShowToast('Could not save addon order');
    } finally {
      setIsReordering(false);
    }
  };

  const handleMoveAddon = async (addonId: string, delta: -1 | 1) => {
    const nextOrder = moveItemByDelta(installedAddons, addonId, delta);
    if (nextOrder === installedAddons) return;
    await commitAddonOrder(nextOrder);
  };

  const handleDropAddon = async (targetId: string) => {
    const sourceId = draggedAddonId;
    setDraggedAddonId(null);
    setDragOverAddonId(null);
    if (!sourceId || sourceId === targetId) return;
    const fromIdx = installedAddons.findIndex(a => a.id === sourceId);
    const toIdx = installedAddons.findIndex(a => a.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...installedAddons];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    await commitAddonOrder(next);
  };

  // Uninstall addon
  const handleUninstallAddon = async (addon: InstalledAddon) => {
    setActionLoadingMap(prev => ({ ...prev, [addon.id]: true }));
    try {
      const res = await api.uninstallAddon(addon.id);
      if (res.success) {
        recordPermanentAddonRemove(addon.id);
        onShowToast(`Uninstalled ${addon.manifest.name}`);
        await loadInstalledAddons();
      }
    } catch (e: any) {
      onShowToast(`Failed to uninstall: ${e?.message}`);
    } finally {
      setActionLoadingMap(prev => ({ ...prev, [addon.id]: false }));
    }
  };

  // Reset to Xperience final meta addon
  const handleResetAddons = async () => {
    if (!confirm('Reset installed addons to Xperience (Final Meta Addon)?')) return;
    setIsLoading(true);
    try {
      const res = await api.resetAddons();
      if (res.success) {
        onShowToast('Addons reset to Xperience (Final Meta Addon)!');
        await loadInstalledAddons();
      }
    } catch (e: any) {
      onShowToast(`Error resetting: ${e?.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Custom Manifest Install
  const handleCustomInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    setIsInstallingCustom(true);
    try {
      const res = await api.installAddon(customUrl.trim());
      if (res.success) {
        if (res.addon) recordPermanentAddonInstall(res.addon);
        onShowToast(`Installed "${res.addon?.manifest.name || 'Custom Addon'}"!`);
        setCustomUrl('');
        await loadInstalledAddons();
      } else {
        onShowToast(`Could not install: ${res.error || 'Invalid manifest'}`);
      }
    } catch (err: any) {
      onShowToast(`Install failed: ${err?.message}`);
    } finally {
      setIsInstallingCustom(false);
    }
  };

  // Test Stream resolution
  const handleRunStreamTest = async () => {
    setIsTestingStreams(true);
    setActiveTestStream(null);
    try {
      const items = await api.resolveAddonStreams(
        testMediaType,
        testTitle,
        testMediaType === 'tv' ? testSeason : undefined,
        testMediaType === 'tv' ? testEpisode : undefined,
        testTitle
      );
      setTestStreams(Array.isArray(items) ? items : []);
      if (Array.isArray(items) && items.length > 0) {
        setActiveTestStream(items[0]);
        onShowToast(`Discovered ${items.length} live streams for ${testTitle}!`);
      } else {
        onShowToast(`No streams returned for ${testTitle}. Check enabled addons.`);
      }
    } catch (err: any) {
      onShowToast(`Stream resolution error: ${err?.message}`);
    } finally {
      setIsTestingStreams(false);
    }
  };

  // Filter repository addons
  const filteredRepository = useMemo(() => {
    return REPOSITORY_ADDONS.filter(a => {
      const matchesSearch =
        searchQuery === '' ||
        a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.description.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat = selectedCategory === 'all' || a.category === selectedCategory;
      return matchesSearch && matchesCat;
    });
  }, [searchQuery, selectedCategory]);

  return (
    <div className="flex flex-col py-6 px-4 sm:px-8 max-w-7xl mx-auto w-full gap-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-6">
        <div>
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1 font-mono">
            <Layers className="w-4 h-4" />
            <span>Community Addon Repository</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-white tracking-tight">
            Addons & Multi-Providers
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
            Integrate streaming providers, torrent scrapers, subtitles, and catalogs directly inside Pineapple Plus.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={loadInstalledAddons}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            title="Refresh installed addons"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-400' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={handleResetAddons}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white border border-white/10 text-xs font-semibold transition-colors cursor-pointer"
            title="Reset to default community addons"
          >
            <span>Reset Defaults</span>
          </button>
        </div>
      </div>

      {/* Final Meta Addon Highlight Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-[var(--bg-surface)] via-[var(--bg-surface-elevated)] to-[var(--bg-canvas)] border border-amber-400/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-xl">
        <div className="flex flex-col gap-2 max-w-2xl">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider font-mono">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>Final Meta Addon Active</span>
          </div>
          <h2 className="text-xl font-bold font-display text-white">
            Xperience · Unified Meta, Catalog & Subtitles Addon
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            All legacy addons have been removed. Xperience is configured as the sole final meta addon covering movies, series, anime, collections, and subtitles across IMDb, TMDB, TVDB, Kitsu, MAL, AniList, and AniDB IDs.
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-400 pt-1">
            <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              {installedAddons.filter(a => a.enabled).length} Active Addon
            </span>
            <span>·</span>
            <span>TMDB / TVDB / IMDb / Anime IDs</span>
            <span>·</span>
            <span>Catalog · Meta · Subtitles · Player</span>
          </div>
        </div>

        <button
          onClick={() => {
            const el = document.getElementById('marketplace-section');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
          className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-extrabold shadow-lg shadow-amber-950/40 transition-all shrink-0 cursor-pointer"
        >
          View Addon Details ↓
        </button>
      </div>

      {/* Custom Manifest Installer Form */}
      <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCode className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white font-display">Install Custom Addon</h3>
          </div>
          <span className="text-[11px] font-mono text-zinc-400">
            Accepts Stremio manifest URLs or raw JSON
          </span>
        </div>

        <form onSubmit={handleCustomInstall} className="flex flex-col sm:flex-row items-center gap-2">
          <input
            type="text"
            value={customUrl}
            onChange={e => setCustomUrl(e.target.value)}
            placeholder="Paste a Stremio addon manifest.json URL..."
            className="flex-1 w-full px-4 py-2.5 rounded-xl bg-black/50 border border-white/10 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            disabled={isInstallingCustom || !customUrl.trim()}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-all shadow-md shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isInstallingCustom ? 'Installing...' : 'Install Addon'}
          </button>
        </form>
      </div>

      {/* Installed Addons List */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-bold font-display text-white">Installed Addons & Scrapers</h2>
          </div>
          <span className="text-xs font-mono text-zinc-400">
            {installedAddons.length} installed ({installedAddons.filter(a => a.enabled).length} active)
          </span>
        </div>

        {installedAddons.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {installedAddons.map((addon, addonIndex) => {
              const isActionLoading = actionLoadingMap[addon.id] || false;
              const resources = Array.isArray(addon.manifest.resources)
                ? addon.manifest.resources.map(r => (typeof r === 'string' ? r : (r as any).name))
                : [];
              const dynStatus = getDynamicAddonExpiryStatus(addon);
              const isDynamic = dynStatus.isDynamic;
              const isDragged = draggedAddonId === addon.id;
              const isDragTarget = dragOverAddonId === addon.id && draggedAddonId !== addon.id;

              return (
                <div
                  key={addon.id}
                  draggable={!isReordering}
                  onDragStart={() => setDraggedAddonId(addon.id)}
                  onDragOver={e => {
                    e.preventDefault();
                    setDragOverAddonId(addon.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverAddonId === addon.id) setDragOverAddonId(null);
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    handleDropAddon(addon.id);
                  }}
                  onDragEnd={() => {
                    setDraggedAddonId(null);
                    setDragOverAddonId(null);
                  }}
                  className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                    isDragTarget
                      ? 'ring-2 ring-amber-400 border-amber-400 bg-amber-400/5'
                      : isDragged
                      ? 'opacity-50 border-amber-400/50 bg-black/50'
                      : isDynamic && dynStatus.state === 'expired'
                      ? 'bg-rose-950/15 border-rose-500/35 hover:border-rose-400/50'
                      : isDynamic && dynStatus.state === 'expiring-soon'
                      ? 'bg-amber-950/15 border-amber-500/35 hover:border-amber-400/50'
                      : addon.enabled
                      ? 'bg-black/40 border-white/10 hover:border-amber-400/30'
                      : 'bg-black/20 border-white/5 opacity-80'
                  }`}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <div className="flex items-center gap-0.5 pt-0.5 shrink-0">
                          <span
                            className="text-zinc-600 hover:text-zinc-300 cursor-grab active:cursor-grabbing"
                            title="Drag to reorder"
                            aria-hidden="true"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <button
                            type="button"
                            onClick={() => handleMoveAddon(addon.id, -1)}
                            disabled={addonIndex === 0 || isReordering}
                            aria-label={`Move ${addon.manifest.name} up`}
                            className="p-0.5 rounded text-zinc-500 hover:text-white hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveAddon(addon.id, 1)}
                            disabled={addonIndex === installedAddons.length - 1 || isReordering}
                            aria-label={`Move ${addon.manifest.name} down`}
                            className="p-0.5 rounded text-zinc-500 hover:text-white hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-bold text-white font-display truncate">
                            {addon.manifest.name}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            #{addonIndex + 1} · v{addon.manifest.version || '1.0.0'} · {addon.isBuiltIn ? 'Built-in' : 'Community'}
                            {isDynamic ? ' · Dynamic' : ''}
                          </span>
                        </div>
                      </div>

                      {/* Enable/Disable Toggle */}
                      <button
                        type="button"
                        onClick={() => handleToggleAddon(addon)}
                        disabled={isActionLoading}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                          isDynamic && dynStatus.state === 'needs-setup'
                            ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                            : isDynamic && dynStatus.state === 'expired'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                            : addon.enabled
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {isDynamic && dynStatus.state === 'needs-setup'
                          ? 'Needs Setup'
                          : isDynamic && dynStatus.state === 'expired'
                          ? 'Expired'
                          : addon.enabled
                          ? 'Enabled'
                          : 'Disabled'}
                      </button>
                    </div>

                    <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                      {addon.manifest.description || 'Community provider resolving streams and metadata.'}
                    </p>

                    {/* Dynamic URL / Discord Permanent Status Strip */}
                    {isDynamic && (
                      <div
                        className={`px-2.5 py-2 rounded-xl border flex flex-col gap-1.5 text-[11px] ${
                          dynStatus.state === 'permanent'
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                            : dynStatus.state === 'active'
                            ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-300'
                            : dynStatus.state === 'expiring-soon'
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                            : dynStatus.state === 'expired'
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                            : 'bg-amber-400/10 border-amber-400/25 text-amber-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span className="flex items-center gap-1.5 truncate">
                            {dynStatus.state === 'permanent' ? (
                              <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
                            ) : dynStatus.state === 'expired' || dynStatus.state === 'needs-setup' ? (
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="truncate">
                              {dynStatus.state === 'permanent'
                                ? 'Permanent · Discord'
                                : dynStatus.state === 'needs-setup'
                                ? 'Captcha (7d) or Discord required'
                                : dynStatus.state === 'expired'
                                ? 'Expired · Renewal needed'
                                : `7-Day URL · ${dynStatus.remainingLabel}`}
                            </span>
                          </span>
                        </div>
                        {(dynStatus.state === 'active' || dynStatus.state === 'expiring-soon') && (
                          <div className="h-1 w-full rounded-full bg-black/50 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                dynStatus.state === 'expiring-soon' ? 'bg-amber-400' : 'bg-emerald-400'
                              }`}
                              style={{ width: `${dynStatus.progressPercent}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Resource Badges & Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {resources.map((res: string, idx: number) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-white/5 text-zinc-300 border border-white/5"
                        >
                          {res}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      {isDynamic && (
                        <button
                          type="button"
                          onClick={() =>
                            setDynamicModalState({
                              isOpen: true,
                              addon,
                              addonId: addon.id,
                              addonName: addon.manifest.name,
                              portalUrl: dynStatus.portalUrl
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                            dynStatus.needsRenewal || dynStatus.state === 'expiring-soon'
                              ? 'bg-amber-400 hover:bg-amber-300 text-black'
                              : 'bg-white/10 hover:bg-white/15 text-zinc-200 border border-white/10'
                          }`}
                          aria-label={`${
                            dynStatus.state === 'needs-setup'
                              ? 'Setup'
                              : dynStatus.state === 'expired'
                              ? 'Renew'
                              : 'Update'
                          } ${addon.manifest.name} link`}
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>
                            {dynStatus.state === 'needs-setup'
                              ? 'Setup URL'
                              : dynStatus.state === 'expired'
                              ? 'Renew URL'
                              : 'Update Link'}
                          </span>
                        </button>
                      )}

                      {Array.isArray(addon.manifest.catalogs) && addon.manifest.catalogs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenCatalogBrowser(addon)}
                          className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border border-amber-400/30 text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
                          title="Browse Addon Catalogs"
                        >
                          <Layers className="w-3 h-3" />
                          <span>Catalogs ({addon.manifest.catalogs.length})</span>
                        </button>
                      )}

                      {!isDynamic && addon.manifestUrl?.startsWith('http') && (
                        <a
                          href={addon.manifestUrl.replace(/\/manifest\.json.*$/, '/configure')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors text-[10px] font-mono flex items-center gap-1"
                          title="Open addon configuration page in new tab"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="hidden sm:inline">Config</span>
                        </a>
                      )}

                      {!addon.isBuiltIn && (
                        <button
                          type="button"
                          onClick={() => handleUninstallAddon(addon)}
                          disabled={isActionLoading}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Uninstall Addon"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 text-center bg-black/20 rounded-2xl border border-white/5 text-zinc-400 text-xs">
            No addons installed. Click "Reset Defaults" above or explore the marketplace below.
          </div>
        )}
      </div>

      {/* Community Addon Marketplace */}
      <div id="marketplace-section" className="flex flex-col gap-4 border-t border-white/5 pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h2 className="text-lg font-bold font-display text-white">Community Addons Marketplace</h2>
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search repository..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center bg-black/40 p-0.5 rounded-xl border border-white/10 text-xs font-semibold">
              {(['all', 'streams', 'catalogs', 'anime', 'subtitles'] as const).map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded-lg capitalize transition-colors cursor-pointer ${
                    selectedCategory === cat ? 'bg-amber-400 text-black font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Marketplace Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRepository.map(entry => {
            const isInstalled = installedMap.has(entry.id);
            const isActionLoading = actionLoadingMap[entry.manifestUrl] || false;

            return (
              <div
                key={entry.id}
                className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-white/10 hover:border-amber-400/40 transition-all flex flex-col justify-between gap-3 shadow-lg"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white font-display">
                          {entry.name}
                        </span>
                        {entry.isPopular && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-amber-400/15 text-amber-300 border border-amber-400/30">
                            Popular
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-zinc-400">
                        v{entry.version} · By {entry.author}
                      </span>
                    </div>

                    <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold bg-white/5 text-zinc-400 border border-white/5">
                      {entry.category}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-300 line-clamp-3 leading-relaxed">
                    {entry.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/5">
                  <div className="flex items-center gap-1.5">
                    {entry.resources.map(res => (
                      <span
                        key={res}
                        className="px-2 py-0.5 rounded text-[10px] font-mono bg-black/60 text-zinc-400 border border-white/5 capitalize"
                      >
                        {res}
                      </span>
                    ))}
                  </div>

                  {entry.isDynamicUrl ? (() => {
                    const installedEntry = installedMap.get(entry.id);
                    const dynStatus = getDynamicAddonExpiryStatus(installedEntry);
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          setDynamicModalState({
                            isOpen: true,
                            addon: installedEntry || null,
                            addonId: entry.id,
                            addonName: entry.name,
                            portalUrl: entry.portalUrl || HDHUB_PORTAL_URL
                          })
                        }
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all shadow-sm cursor-pointer ${
                          installedEntry && !dynStatus.needsRenewal && dynStatus.state !== 'expiring-soon'
                            ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-400 hover:bg-amber-300 text-black'
                        }`}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>
                          {!installedEntry || dynStatus.state === 'needs-setup'
                            ? 'Setup URL'
                            : dynStatus.state === 'expired'
                            ? 'Renew URL'
                            : dynStatus.state === 'permanent'
                            ? 'Permanent'
                            : dynStatus.remainingLabel}
                        </span>
                      </button>
                    );
                  })() : isInstalled ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-bold text-xs font-mono">
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      Installed
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleInstallAddon(entry.manifestUrl, entry.name)}
                      disabled={isActionLoading}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-extrabold transition-all shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isActionLoading ? 'Installing...' : '1-Click Install'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stream Test Sandbox */}
      <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider font-mono">
              <Radio className="w-4 h-4" />
              <span>Multi-Provider Stream Resolver Test</span>
            </div>
            <h3 className="text-base font-bold text-white font-display mt-0.5">
              Live Episodic & Movie Stream Simulator
            </h3>
            <p className="text-xs text-zinc-400">
              Verify how your active addons discover and format streams across TMDB and TVDB standards.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(
              [
                { title: 'Solo Leveling', type: 'tv' as const, s: 1, e: 5 },
                { title: 'Dune: Part Two', type: 'movie' as const, s: 1, e: 1 },
                { title: 'Arcane', type: 'tv' as const, s: 2, e: 3 },
                { title: 'Severance', type: 'tv' as const, s: 2, e: 1 }
              ] as const
            ).map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setTestTitle(preset.title);
                  setTestMediaType(preset.type);
                  setTestSeason(preset.s);
                  setTestEpisode(preset.e);
                }}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-zinc-300 border border-white/5 transition-colors cursor-pointer"
              >
                {preset.title}
              </button>
            ))}
          </div>
        </div>

        {/* Test Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-zinc-400">Media Title</span>
            <input
              type="text"
              value={testTitle}
              onChange={e => setTestTitle(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-zinc-400">Type</span>
            <select
              value={testMediaType}
              onChange={e => setTestMediaType(e.target.value as any)}
              className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="tv">TV Series / Anime</option>
              <option value="movie">Movie</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleRunStreamTest}
              disabled={isTestingStreams || !testTitle.trim()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-extrabold transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isTestingStreams ? 'Resolving...' : 'Test Resolve'}</span>
            </button>
          </div>
        </div>

        {/* Live Active Stream In-App Preview */}
        {activeTestStream && (
          <StreamVideoPlayer
            stream={activeTestStream}
            mediaTitle={testTitle}
            episodeCode={testMediaType === 'tv' ? `S${testSeason}E${testEpisode}` : undefined}
            availableStreams={testStreams}
            onSelectStream={setActiveTestStream}
            onClose={() => setActiveTestStream(null)}
          />
        )}

        {/* Test Streams Discovered Table */}
        {testStreams.length > 0 && (
          <div className="flex flex-col gap-2 pt-2">
            <span className="text-xs font-bold text-zinc-300">
              Resolved Providers ({testStreams.length} found):
            </span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {testStreams.map((s, idx) => (
                <div
                  key={s.id || idx}
                  onClick={() => setActiveTestStream(s)}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                    activeTestStream?.id === s.id
                      ? 'bg-amber-950/30 border-amber-400 text-white'
                      : 'bg-black/40 border-white/5 hover:border-white/20 text-zinc-300'
                  }`}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-bold truncate">
                      {s.serverName || s.name}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400 truncate">
                      {s.addonName} · {s.quality || '1080p'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {s.isBrowserPlayable && (
                      <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                        Playable
                      </span>
                    )}
                    <Play className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Catalog Browser Modal */}
      {selectedAddonForCatalog && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-fade-in">
          <div className="bg-[var(--bg-surface-elevated)] border border-white/10 rounded-3xl max-w-5xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 sm:p-6 border-b border-white/10 flex items-center justify-between bg-black/40">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold font-display text-white">
                    {selectedAddonForCatalog.manifest.name} Catalogs
                  </h2>
                  <p className="text-xs text-zinc-400 font-mono">
                    Browse separate catalogs provided by this add-on
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(selectedAddonForCatalog.id.includes('xperience') ||
                  selectedAddonForCatalog.id.includes('bingecat')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAddonForCatalog(null);
                      navigate('/catalogs');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Full Catalogs View
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedAddonForCatalog(null)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Catalog Tabs Bar */}
            <div className="p-4 bg-black/60 border-b border-white/5 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {(selectedAddonForCatalog.manifest.catalogs || [])
                .filter(isBrowseableManifestCatalog)
                .map((cat: any, idx: number) => {
                const isActive = selectedCatalogId === cat.id && selectedCatalogType === (cat.type || 'series');
                return (
                  <button
                    key={`${cat.type || 'series'}:${cat.id}:${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedCatalogId(cat.id);
                      setSelectedCatalogType(cat.type || 'series');
                      loadCatalogItems(selectedAddonForCatalog.id, cat.type || 'series', cat.id, selectedCatalogGenre);
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer shrink-0 ${
                      isActive
                        ? 'bg-amber-400 text-black border-amber-400 font-bold shadow-md'
                        : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {cat.name} <span className="opacity-60 text-[10px] font-mono">({cat.type})</span>
                  </button>
                );
              })}
            </div>

            {/* Catalog Genre Filter Bar (Stremio Discover Style) */}
            <div className="p-3 bg-black/50 border-b border-white/5 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {['All', 'Romance', 'Action', 'Mystery', 'Fantasy', 'Drama', 'Comedy', 'History', 'Thriller', 'Crime', 'Sci-Fi'].map(g => {
                const isGenreActive = selectedCatalogGenre === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      setSelectedCatalogGenre(g);
                      if (selectedAddonForCatalog && selectedCatalogId) {
                        loadCatalogItems(selectedAddonForCatalog.id, selectedCatalogType, selectedCatalogId, g);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer shrink-0 ${
                      isGenreActive
                        ? 'bg-amber-400 text-black border-amber-400 font-bold'
                        : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>

            {/* Catalog Items Horizontal Landscape Row */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1">
              {isLoadingCatalog ? (
                <div className="flex items-stretch gap-4 overflow-x-auto no-scrollbar pb-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex-none w-[240px] sm:w-[280px] aspect-video rounded-2xl bg-white/[0.05] animate-pulse"
                    />
                  ))}
                </div>
              ) : catalogItems.length > 0 ? (
                <div className="flex items-stretch gap-4 overflow-x-auto no-scrollbar pb-2">
                  {catalogItems.map((item: any) => {
                    const stub: NormalizedMediaStub = {
                      id: String(item.id || item.imdb_id || item.tmdbId || Math.random()),
                      title: item.name || item.title || 'Untitled',
                      mediaType: selectedCatalogType === 'movie' ? 'movie' : 'tv',
                      posterUrl: item.poster || item.posterUrl || '',
                      backdropUrl: item.background || item.backdropUrl || '',
                      overview: item.description || item.overview || '',
                      voteAverage: Number(item.imdbRating || item.voteAverage || 7.5),
                      year: Number(item.year || item.releaseInfo?.substring(0, 4) || new Date().getFullYear()),
                      genres: item.genres || []
                    };
                    return (
                      <MediaCard
                        key={stub.id}
                        media={stub}
                        tracking={trackingMap?.[stub.id]}
                        aspectRatio="backdrop"
                        layout="row"
                        onSelect={media => {
                          setSelectedAddonForCatalog(null);
                          onSelectMedia?.(media);
                        }}
                        onQuickAction={(action, media) => onQuickAction?.(action, media)}
                        onOpenNuvio={media => onOpenNuvio?.(media)}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="py-20 text-center text-zinc-400 text-sm">
                  No items found in this catalog.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dynamic 7-Day / Discord Permanent URL Modal */}
      <DynamicAddonModal
        isOpen={dynamicModalState.isOpen}
        addon={dynamicModalState.addon}
        addonId={dynamicModalState.addonId}
        addonName={dynamicModalState.addonName}
        portalUrl={dynamicModalState.portalUrl}
        onClose={() => setDynamicModalState({ isOpen: false, addon: null })}
        onSave={handleSaveDynamicAddonUrl}
      />
    </div>
  );
};
