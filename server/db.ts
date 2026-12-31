import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'local_db.json');
const TMP_DATA_DIR = path.join(os.tmpdir(), 'pineapple-data');
const TMP_DB_FILE = path.join(TMP_DATA_DIR, 'local_db.json');
let useTmpStorage = process.env.VERCEL === '1';

export interface OwnerVaultRecord {
  ownerId: string;
  passwordSalt: string;
  passwordHash: string;
  claimedAt: string;
  updatedAt?: string;
}

export interface ManualHomeRow {
  id: string;
  title: string;
  subtitle?: string;
  provider: 'mdblist' | 'trakt' | 'tmdb';
  mediaType: 'movie' | 'tv' | 'all';
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  // MDBList
  mdblistId?: number;
  mdblistSlug?: string;
  mdblistSort?: 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
  mdblistOrder?: 'asc' | 'desc';
  // Trakt
  traktFeed?: 'trending' | 'popular' | 'anticipated' | 'watched_weekly' | 'played_weekly' | 'boxoffice' | 'list';
  traktUsername?: string;
  traktListSlug?: string;
  traktListId?: string;
  // TMDB
  tmdbFeed?: 'discover' | 'trending' | 'popular' | 'top_rated' | 'now_playing' | 'upcoming' | 'list' | 'collection';
  tmdbId?: string;
  tmdbSort?: string;
  tmdbGenres?: string;
  tmdbMinRating?: number;
  tmdbMinYear?: number;
  tmdbMaxYear?: number;
  tmdbLanguage?: string;
  tmdbCountry?: string;
}

interface LocalStore {
  settings: Record<string, any>;
  profiles: Array<any>;
  currentProfileId: string;
  tracking: Array<any>;
  watchHistory: Array<any>;
  continueWatching: Array<any>;
  dismissedContinueWatching?: string[];
  lists: Array<any>;
  manualHomeRows: ManualHomeRow[];
  brandListsConfig: Record<string, any>;
  editorialCodes: Record<string, any>;
  installedAddons: Array<any>;
  idMappings: Array<any>;
  users: Array<any>;
  sessions: Record<string, any>;
  quoteSelections: Record<string, any>;
  permanentQuotes: Record<string, any>;
  pageLayouts: Record<string, any>;
  ownerVault?: OwnerVaultRecord | null;
}

const DEFAULT_STORE: LocalStore = {
  settings: {
    supabaseUrl: '',
    supabaseAnonKey: '',
    nuvioAccessToken: '',
    nuvioEmail: '',
    traktClientId: '',
    traktAccessToken: '',
    mdblistApiKey: '',
    posterUrlPattern: '',
    posterOrientation: 'portrait',
    preferredArtworkProvider: 'tvdb_episodes_tmdb_movies',
    autoSyncNuvio: true
  },
  profiles: [
    {
      id: 'profile-pineapple',
      name: 'Pineapple (Main)',
      avatar: 'pineapple',
      isKids: false,
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString()
    }
  ],
  currentProfileId: 'profile-pineapple',
  tracking: [],
  watchHistory: [],
  continueWatching: [],
  lists: [],
  manualHomeRows: [],
  brandListsConfig: {},
  editorialCodes: {},
  installedAddons: [],
  idMappings: [],
  users: [],
  sessions: {},
  quoteSelections: {},
  permanentQuotes: {},
  pageLayouts: {},
  ownerVault: null
};

function loadStore(): LocalStore {
  try {
    const readFileIfExists = (filePath: string): LocalStore | null => {
      if (!fs.existsSync(filePath)) return null;
      const content = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(content);
      const merged: LocalStore = { ...DEFAULT_STORE, ...parsed };
      if (!Array.isArray(merged.idMappings)) {
        merged.idMappings =
          merged.idMappings && typeof merged.idMappings === 'object'
            ? Object.values(merged.idMappings).filter((v: any) => v && typeof v === 'object')
            : [];
      }
      if (!merged.sessions || typeof merged.sessions !== 'object' || Array.isArray(merged.sessions)) {
        merged.sessions = {};
      }
      return merged;
    };

    if (fs.existsSync(TMP_DB_FILE)) {
      const tmpLoaded = readFileIfExists(TMP_DB_FILE);
      if (tmpLoaded) return tmpLoaded;
    }

    if (!useTmpStorage && !fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const bundledLoaded = readFileIfExists(DB_FILE);
    if (bundledLoaded) return bundledLoaded;
  } catch (err) {
    console.error('Error loading db store:', err);
  }
  return DEFAULT_STORE;
}

let store = loadStore();

function saveStore() {
  const isMobileNode = process.env.PINEAPPLE_MOBILE_NODE === '1';
  const serialized = isMobileNode ? JSON.stringify(store) : JSON.stringify(store, null, 2);
  if (!useTmpStorage) {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_FILE, serialized, 'utf-8');
      return;
    } catch (err: any) {
      if (err?.code === 'EROFS' || err?.code === 'EACCES' || err?.code === 'EPERM') {
        useTmpStorage = true;
      } else {
        console.error('Error saving db store:', err);
        return;
      }
    }
  }
  try {
    if (!fs.existsSync(TMP_DATA_DIR)) {
      fs.mkdirSync(TMP_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(TMP_DB_FILE, serialized, 'utf-8');
  } catch (tmpErr) {
    console.error('Error saving db store to tmp fallback:', tmpErr);
  }
}

export const db = {
  getOwnerVault(): OwnerVaultRecord | null {
    return store.ownerVault || null;
  },
  setOwnerVault(record: OwnerVaultRecord | null) {
    store.ownerVault = record;
    saveStore();
    return store.ownerVault;
  },
  getSettings() {
    return store.settings || {};
  },
  updateSettings(partial: Record<string, any>) {
    store.settings = { ...store.settings, ...partial };
    saveStore();
    return store.settings;
  },
  getTracking(profileId?: string) {
    // If profileId is passed, can filter if needed or return all
    return store.tracking || [];
  },
  upsertTracking(item: any) {
    const idx = store.tracking.findIndex((t: any) => t.mediaId === item.mediaId || (t.tmdbId && item.tmdbId && t.tmdbId === item.tmdbId));
    if (idx >= 0) {
      store.tracking[idx] = { ...store.tracking[idx], ...item, updatedAt: new Date().toISOString() };
    } else {
      store.tracking.push({ ...item, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    }
    saveStore();
    return idx >= 0 ? store.tracking[idx] : store.tracking[store.tracking.length - 1];
  },
  getTrackingByMediaId(mediaId: string, season?: number, mediaType?: string) {
    return store.tracking.find((t: any) => t.mediaId === mediaId || (mediaType && t.mediaType === mediaType && String(t.tmdbId) === String(mediaId))) || null;
  },
  deleteTracking(mediaId: string) {
    const before = store.tracking.length;
    store.tracking = store.tracking.filter((t: any) => t.mediaId !== mediaId && String(t.id) !== String(mediaId));
    saveStore();
    return store.tracking.length < before;
  },
  getWatchHistory(filters?: any) {
    let history = store.watchHistory || [];
    if (filters?.mediaId) {
      history = history.filter((h: any) => h.mediaId === filters.mediaId);
    }
    return history;
  },
  logWatchHistory(entry: any) {
    const record = { id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, timestamp: new Date().toISOString(), ...entry };
    store.watchHistory.unshift(record);
    if (entry.mediaId) {
      if (Array.isArray(store.dismissedContinueWatching)) {
        store.dismissedContinueWatching = store.dismissedContinueWatching.filter((id: string) => id !== entry.mediaId);
      }
      const cwIdx = store.continueWatching.findIndex((c: any) => c.mediaId === entry.mediaId);
      const effSeason = entry.season ?? entry.seasonNumber;
      const effEpisode = entry.episode ?? entry.episodeNumber;
      const isTvEntry = entry.mediaType === 'tv' || entry.mediaType === 'episode' || effSeason !== undefined;
      const cwItem = {
        mediaId: entry.mediaId,
        title: entry.title || 'Untitled',
        posterUrl: entry.posterUrl || '',
        backdropUrl: entry.backdropUrl || '',
        stillUrl: entry.stillUrl || '',
        mediaType: isTvEntry ? 'tv' : 'movie',
        season: effSeason,
        episode: effEpisode,
        currentSeason: effSeason,
        currentEpisode: effEpisode,
        episodeTitle: entry.episodeTitle,
        currentEpisodeTitle: entry.episodeTitle,
        progress: entry.progress || 0,
        progressPercent: entry.progress || 0,
        duration: entry.duration || 100,
        completedEpisode: isTvEntry && (entry.progress || 0) >= 90,
        updatedAt: new Date().toISOString(),
        lastWatchedAt: new Date().toISOString()
      };
      if (cwIdx >= 0) {
        store.continueWatching[cwIdx] = { ...store.continueWatching[cwIdx], ...cwItem };
      } else {
        store.continueWatching.unshift(cwItem);
      }
    }
    saveStore();
    return record;
  },
  deleteWatchHistory(id: string) {
    const before = store.watchHistory.length;
    store.watchHistory = store.watchHistory.filter((h: any) => h.id !== id);
    saveStore();
    return store.watchHistory.length < before;
  },
  getContinueWatching() {
    return store.continueWatching || [];
  },
  setContinueWatching(items: any[]) {
    store.continueWatching = items;
    saveStore();
  },
  isContinueWatchingDismissed(mediaId: string): boolean {
    return Array.isArray(store.dismissedContinueWatching) && store.dismissedContinueWatching.includes(mediaId);
  },
  clearDismissedContinueWatching(mediaId: string) {
    if (!Array.isArray(store.dismissedContinueWatching)) return;
    store.dismissedContinueWatching = store.dismissedContinueWatching.filter((id: string) => id !== mediaId);
    saveStore();
  },
  removeContinueWatching(mediaId: string) {
    const before = store.continueWatching.length;
    store.continueWatching = store.continueWatching.filter((c: any) => c.mediaId !== mediaId);
    if (!Array.isArray(store.dismissedContinueWatching)) {
      store.dismissedContinueWatching = [];
    }
    if (!store.dismissedContinueWatching.includes(mediaId)) {
      store.dismissedContinueWatching = [mediaId, ...store.dismissedContinueWatching].slice(0, 200);
    }
    saveStore();
    return store.continueWatching.length < before || true;
  },
  updatePlaybackProgress(params: any) {
    const {
      mediaId,
      progress,
      progressPercent,
      duration,
      totalDurationSeconds,
      playbackSeconds,
      season,
      episode,
      currentSeason,
      currentEpisode,
      episodeTitle,
      title,
      mediaType,
      posterUrl,
      backdropUrl,
      stillUrl,
      completedEpisode,
      isCatchUp
    } = params;

    const effSeason = season !== undefined ? season : currentSeason;
    const effEpisode = episode !== undefined ? episode : currentEpisode;
    const effProgress = progress !== undefined ? progress : progressPercent || 0;
    const effDuration = duration !== undefined ? duration : totalDurationSeconds || 100;
    const isCompletedEp = Boolean(completedEpisode) || (mediaType === 'tv' && effProgress >= 90);

    if (Array.isArray(store.dismissedContinueWatching)) {
      store.dismissedContinueWatching = store.dismissedContinueWatching.filter((id: string) => id !== mediaId);
    }

    let existing = store.continueWatching.find((c: any) => c.mediaId === mediaId);
    if (existing) {
      existing.progress = effProgress;
      existing.progressPercent = effProgress;
      existing.duration = effDuration;
      existing.totalDurationSeconds = effDuration;
      if (playbackSeconds !== undefined) existing.playbackSeconds = playbackSeconds;
      if (effSeason !== undefined) {
        existing.season = effSeason;
        existing.currentSeason = effSeason;
      }
      if (effEpisode !== undefined) {
        existing.episode = effEpisode;
        existing.currentEpisode = effEpisode;
      }
      if (episodeTitle !== undefined) {
        existing.episodeTitle = episodeTitle;
        existing.currentEpisodeTitle = episodeTitle;
      }
      if (title) existing.title = title;
      if (mediaType) existing.mediaType = mediaType;
      if (posterUrl) existing.posterUrl = posterUrl;
      if (backdropUrl) existing.backdropUrl = backdropUrl;
      if (stillUrl !== undefined) existing.stillUrl = stillUrl;
      existing.completedEpisode = isCompletedEp;
      if (isCatchUp !== undefined) existing.isCatchUp = Boolean(isCatchUp);
      else if (effProgress > 0 && effProgress < 90) existing.isCatchUp = false;
      existing.updatedAt = new Date().toISOString();
      existing.lastWatchedAt = existing.updatedAt;

      // Bring to top of continue watching list
      store.continueWatching = [existing, ...store.continueWatching.filter((c: any) => c.mediaId !== mediaId)];
    } else {
      existing = {
        mediaId,
        title: title || 'Untitled',
        posterUrl: posterUrl || '',
        backdropUrl: backdropUrl || '',
        stillUrl: stillUrl || '',
        mediaType: mediaType || 'movie',
        season: effSeason,
        episode: effEpisode,
        currentSeason: effSeason,
        currentEpisode: effEpisode,
        episodeTitle,
        currentEpisodeTitle: episodeTitle,
        progress: effProgress,
        progressPercent: effProgress,
        duration: effDuration,
        totalDurationSeconds: effDuration,
        playbackSeconds,
        completedEpisode: isCompletedEp,
        isCatchUp: Boolean(isCatchUp) || isCompletedEp,
        updatedAt: new Date().toISOString(),
        lastWatchedAt: new Date().toISOString()
      };
      store.continueWatching.unshift(existing);
    }

    // Keep tracking record synced with latest watched season/episode
    if (mediaId && (mediaType === 'tv' || effSeason !== undefined)) {
      const tIdx = store.tracking.findIndex((t: any) => t.mediaId === mediaId);
      const nowIso = new Date().toISOString();
      if (tIdx >= 0) {
        const cur = store.tracking[tIdx];
        store.tracking[tIdx] = {
          ...cur,
          status: cur.status === 'dropped' ? cur.status : 'watching',
          lastWatchedSeason: effSeason ?? cur.lastWatchedSeason,
          lastWatchedEpisode: effEpisode ?? cur.lastWatchedEpisode,
          lastWatchedEpisodeTitle: episodeTitle || cur.lastWatchedEpisodeTitle,
          progressPercent: effProgress,
          playbackSeconds: playbackSeconds ?? cur.playbackSeconds,
          totalDurationSeconds: effDuration ?? cur.totalDurationSeconds,
          updatedAt: nowIso
        };
      }
    }

    saveStore();
    return existing;
  },
  getCurrentProfile() {
    const raw = store.profiles.find((p: any) => p.id === store.currentProfileId) || store.profiles[0] || {
      id: 'profile-pineapple',
      name: 'Pineapple (Main)',
      avatar: 'pineapple',
      isKids: false
    };
    const { pin: _p, pinHash: _h, pinSalt: _s, ...safe } = raw;
    return { ...safe, hasPin: Boolean(raw.pinHash || raw.pin) };
  },
  getProfiles() {
    return (store.profiles || []).map((raw: any) => {
      const { pin: _p, pinHash: _h, pinSalt: _s, ...safe } = raw;
      return { ...safe, hasPin: Boolean(raw.pinHash || raw.pin) };
    });
  },
  setCurrentProfile(id: string) {
    const p = store.profiles.find((pr: any) => pr.id === id);
    if (p) {
      store.currentProfileId = id;
      p.lastActive = new Date().toISOString();
      saveStore();
    }
    return this.getCurrentProfile();
  },
  verifyProfilePin(id: string, pin?: string): boolean {
    const p = store.profiles.find((pr: any) => pr.id === id);
    if (!p) return false;
    if (!p.pinHash && !p.pin) return true;
    const candidate = String(pin || '').trim();
    if (!candidate) return false;
    if (p.pinHash && p.pinSalt) {
      const derived = crypto.scryptSync(candidate, p.pinSalt, 32).toString('hex');
      const a = Buffer.from(derived, 'hex');
      const b = Buffer.from(p.pinHash, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    if (typeof p.pin === 'string') {
      return p.pin === candidate;
    }
    return false;
  },
  createProfile(name: string, avatar: string, isKids: boolean, pin?: string) {
    const cleanPin = typeof pin === 'string' && /^\d{4}$/.test(pin.trim()) ? pin.trim() : '';
    const pinSalt = cleanPin ? crypto.randomBytes(16).toString('hex') : undefined;
    const pinHash = cleanPin && pinSalt ? crypto.scryptSync(cleanPin, pinSalt, 32).toString('hex') : undefined;
    const newProf: any = {
      id: `profile-${Date.now()}`,
      name,
      avatar: avatar || 'pineapple',
      isKids: !!isKids,
      ...(pinHash ? { pinSalt, pinHash } : {}),
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString()
    };
    store.profiles.push(newProf);
    saveStore();
    const { pinSalt: _s, pinHash: _h, ...safe } = newProf;
    return { ...safe, hasPin: Boolean(pinHash) };
  },
  updateProfile(id: string, patch: { name?: string; avatar?: string; isKids?: boolean; pin?: string | null }) {
    const p = store.profiles.find((pr: any) => pr.id === id);
    if (!p) return null;
    if (typeof patch.name === 'string' && patch.name.trim()) p.name = patch.name.trim();
    if (typeof patch.avatar === 'string' && patch.avatar.trim()) p.avatar = patch.avatar.trim();
    if (typeof patch.isKids === 'boolean') p.isKids = patch.isKids;
    if (patch.pin === null || patch.pin === '') {
      delete p.pin;
      delete p.pinHash;
      delete p.pinSalt;
    } else if (typeof patch.pin === 'string' && /^\d{4}$/.test(patch.pin.trim())) {
      const salt = crypto.randomBytes(16).toString('hex');
      p.pinSalt = salt;
      p.pinHash = crypto.scryptSync(patch.pin.trim(), salt, 32).toString('hex');
      delete p.pin;
    }
    p.lastActive = new Date().toISOString();
    saveStore();
    const { pin: _p, pinHash: _h, pinSalt: _s, ...safe } = p;
    return { ...safe, hasPin: Boolean(p.pinHash || p.pin) };
  },
  registerUser(email: string, password: string, name: string) {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');
    const user = { id: `user-${Date.now()}`, email, passwordSalt: salt, passwordHash, name, authProvider: 'email', createdAt: new Date().toISOString() };
    store.users.push(user);
    const token = `token-${Date.now()}-${crypto.randomBytes(12).toString('hex')}`;
    store.sessions[token] = user.id;
    saveStore();
    const { passwordSalt: _s, passwordHash: _h, ...safeUser } = user;
    return { token, user: safeUser };
  },
  loginUser(email: string, password: string) {
    const user = store.users.find((u: any) => u.email === email);
    if (!user) {
      return { success: false, error: 'Invalid email or password' };
    }
    let matches = false;
    if (user.passwordSalt && user.passwordHash) {
      try {
        const derived = crypto.scryptSync(password, user.passwordSalt, 64);
        const expected = Buffer.from(user.passwordHash, 'hex');
        matches = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
      } catch {
        matches = false;
      }
    }
    if (!matches) {
      return { success: false, error: 'Invalid email or password' };
    }
    const token = `token-${Date.now()}-${crypto.randomBytes(12).toString('hex')}`;
    store.sessions[token] = user.id;
    saveStore();
    const { passwordSalt: _s, passwordHash: _h, password: _p, ...safeUser } = user;
    return { success: true, token, user: safeUser };
  },
  authenticateGoogleUser(params: any) {
    const email = typeof params === 'string' ? params : (params?.email || 'google.user@pineapple.local');
    const name = typeof params === 'object' && params?.name ? params.name : 'Google User';
    const user = { id: `google-${Date.now()}`, email, name, authProvider: 'google' };
    const token = `token-google-${Date.now()}`;
    store.sessions[token] = user.id;
    store.users.push(user);
    saveStore();
    return { token, user };
  },
  getUserByToken(token: string) {
    const userId = store.sessions[token];
    if (!userId) return null;
    return store.users.find((u: any) => u.id === userId) || { id: userId, email: 'user@pineapple.local', name: 'User', authProvider: 'email' };
  },
  logoutSession(token: string) {
    delete store.sessions[token];
    saveStore();
    return true;
  },
  authenticateSupabaseUser(params: any) {
    const user = { id: `supa-${Date.now()}`, email: params.email, name: params.name || 'Supabase User', authProvider: 'supabase', supabaseUrl: params.supabaseUrl };
    const token = params.accessToken || `token-supa-${Date.now()}`;
    store.sessions[token] = user.id;
    store.users.push(user);
    saveStore();
    return { success: true, token, user };
  },
  getBrandListRowConfig(brandId: string, mediaType: string, rowType: string) {
    const key = `${brandId}-${mediaType}-${rowType}`;
    return store.brandListsConfig[key] || null;
  },
  getBrandListsConfig() {
    return store.brandListsConfig || {};
  },
  deleteBrandListRowConfig(brandId: string, mediaType: string, rowType: string) {
    const key = `${brandId}-${mediaType}-${rowType}`;
    const exists = !!store.brandListsConfig[key];
    delete store.brandListsConfig[key];
    saveStore();
    return exists;
  },
  setBrandListRowConfig(config: any) {
    const { brandId, mediaType, rowType } = config;
    const key = `${brandId}-${mediaType}-${rowType}`;
    store.brandListsConfig[key] = config;
    saveStore();
    return config;
  },
  getEditorialCode(key: string) {
    return store.editorialCodes[key] || null;
  },
  saveEditorialCode(key: string, value: string, method: string) {
    store.editorialCodes[key] = { value, method, updatedAt: new Date().toISOString() };
    saveStore();
  },
  getInstalledAddons() {
    return store.installedAddons || [];
  },
  saveInstalledAddons(addons: Array<any>) {
    store.installedAddons = addons;
    saveStore();
  },
  getIdMapping(params: { tmdbId?: number; imdbId?: string; tvdbId?: number; title?: string }) {
    if (!Array.isArray(store.idMappings)) {
      store.idMappings = [];
    }
    return store.idMappings.find((m: any) =>
      m && (
        (params.tmdbId && m.tmdbId === params.tmdbId) ||
        (params.imdbId && m.imdbId === params.imdbId) ||
        (params.tvdbId && m.tvdbId === params.tvdbId) ||
        (params.title && m.title && m.title.toLowerCase() === params.title.toLowerCase())
      )
    ) || null;
  },
  saveIdMapping(mapping: any) {
    if (!Array.isArray(store.idMappings)) {
      store.idMappings = [];
    }
    store.idMappings.push(mapping);
    saveStore();
  },
  getLists(profileId?: string) {
    return store.lists || [];
  },
  createList(name: string, description: string, icon?: string) {
    const newList = {
      id: `list-${Date.now()}`,
      name,
      description,
      icon: icon || 'film',
      items: [],
      pinnedToHome: false,
      createdAt: new Date().toISOString()
    };
    store.lists.push(newList);
    saveStore();
    return newList;
  },
  toggleListItem(listId: string, mediaId: string) {
    const list = store.lists.find((l: any) => l.id === listId);
    if (!list) return null;
    const idx = list.items.indexOf(mediaId);
    if (idx >= 0) {
      list.items.splice(idx, 1);
    } else {
      list.items.push(mediaId);
    }
    saveStore();
    return list;
  },
  togglePinListToHome(listId: string) {
    const list = store.lists.find((l: any) => l.id === listId);
    if (!list) return null;
    list.pinnedToHome = !list.pinnedToHome;
    saveStore();
    return list;
  },
  deleteList(listId: string) {
    const before = store.lists.length;
    store.lists = store.lists.filter((l: any) => l.id !== listId);
    saveStore();
    return store.lists.length < before;
  },
  importCustomList(list: any) {
    const imported = { id: list.id || `list-${Date.now()}`, ...list };
    store.lists.push(imported);
    saveStore();
    return imported;
  },
  clearStaleMetadataCachesOnly(opts?: any) {
    const c1 = Object.keys(store.idMappings).length;
    const c2 = Object.keys(store.editorialCodes).length;
    store.idMappings = [];
    store.editorialCodes = {};
    saveStore();
    return { clearedIdMappings: c1, clearedEditorialCodes: c2 };
  },
  exportBackup() {
    const { ownerVault: _ov, users: _u, sessions: _s, ...safeStore } = store;
    return safeStore;
  },
  importBackup(data: any, opts: any) {
    try {
      const parsed = typeof data === 'string' ? JSON.parse(data) : data;
      const { ownerVault: _ov, users: _u, sessions: _s, ...safeParsed } =
        parsed && typeof parsed === 'object' ? parsed : {};
      store = { ...store, ...safeParsed };
      saveStore();
      return { success: true, duplicateTrackingCount: 0 };
    } catch (err: any) {
      return { success: false, error: err.message, duplicateTrackingCount: 0 };
    }
  },
  getUserQuoteSelection(profileId: string, key: string) {
    const k = `${profileId}-${key}`;
    return store.quoteSelections[k] !== undefined ? store.quoteSelections[k] : null;
  },
  saveUserQuoteSelection(profileId: string, key: string, selectionIndex: number | null) {
    const k = `${profileId}-${key}`;
    store.quoteSelections[k] = selectionIndex;
    saveStore();
  },
  listPermanentQuotesAndSynopses() {
    return Object.entries(store.permanentQuotes || {}).map(([k, val]) => ({ key: k, ...(val as any) }));
  },
  hasPermanentQuotesAndSynopsis(key: string) {
    return !!store.permanentQuotes[key];
  },
  getPermanentQuotesAndSynopsis(key: string) {
    return store.permanentQuotes[key] || null;
  },
  savePermanentQuotesAndSynopsis(key: string, data: any) {
    store.permanentQuotes[key] = data;
    saveStore();
  },
  getManualHomeRows(): ManualHomeRow[] {
    return Array.isArray(store.manualHomeRows) ? store.manualHomeRows : [];
  },
  getManualHomeRow(id: string): ManualHomeRow | null {
    return this.getManualHomeRows().find(r => r.id === id) || null;
  },
  addManualHomeRow(
    input: Omit<ManualHomeRow, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): ManualHomeRow {
    if (!Array.isArray(store.manualHomeRows)) {
      store.manualHomeRows = [];
    }
    const now = new Date().toISOString();
    const record: ManualHomeRow = {
      ...input,
      id: input.id || `manual-row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      enabled: input.enabled !== false,
      createdAt: now,
      updatedAt: now
    };
    store.manualHomeRows.push(record);
    saveStore();
    return record;
  },
  updateManualHomeRow(id: string, patch: Partial<ManualHomeRow>): ManualHomeRow | null {
    if (!Array.isArray(store.manualHomeRows)) return null;
    const idx = store.manualHomeRows.findIndex(r => r.id === id);
    if (idx < 0) return null;
    store.manualHomeRows[idx] = {
      ...store.manualHomeRows[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString()
    };
    saveStore();
    return store.manualHomeRows[idx];
  },
  deleteManualHomeRow(id: string): boolean {
    if (!Array.isArray(store.manualHomeRows)) return false;
    const before = store.manualHomeRows.length;
    store.manualHomeRows = store.manualHomeRows.filter(r => r.id !== id);
    if (store.manualHomeRows.length < before) {
      saveStore();
      return true;
    }
    return false;
  },
  getPageLayout(scopeKey: string) {
    if (!store.pageLayouts || typeof store.pageLayouts !== 'object') {
      store.pageLayouts = {};
    }
    return store.pageLayouts[scopeKey] || null;
  },
  getAllPageLayouts() {
    return store.pageLayouts && typeof store.pageLayouts === 'object' ? store.pageLayouts : {};
  },
  savePageLayout(scopeKey: string, config: any) {
    if (!store.pageLayouts || typeof store.pageLayouts !== 'object') {
      store.pageLayouts = {};
    }
    const saved = {
      ...config,
      scopeKey,
      updatedAt: new Date().toISOString()
    };
    store.pageLayouts[scopeKey] = saved;
    saveStore();
    return saved;
  },
  deletePageLayout(scopeKey: string): boolean {
    if (!store.pageLayouts || typeof store.pageLayouts !== 'object') return false;
    if (scopeKey in store.pageLayouts) {
      delete store.pageLayouts[scopeKey];
      saveStore();
      return true;
    }
    return false;
  }
};
