export type MediaType = 'movie' | 'tv' | 'episode';

export type WatchStatus = 'watching' | 'watched' | 'plan_to_watch' | 'on_hold' | 'dropped' | 'untracked';

export type WatchSource = 'nuvio' | 'local' | 'imported' | 'supabase' | 'trakt' | 'simkl';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  avatar: string;
  createdAt: string;
  lastLogin: string;
  authProvider?: 'local' | 'google' | 'supabase';
  googleId?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseAccessToken?: string;
}

export interface Profile {
  id: string;
  name: string;
  avatar: string;
  isKids: boolean;
  pin?: string;
  hasPin?: boolean;
  createdAt: string;
  lastActive: string;
}

export interface NormalizedMediaStub {
  id: string;
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  traktId?: number;
  title: string;
  originalTitle?: string;
  mediaType: 'movie' | 'tv';
  metadataAuthority?: 'tvdb' | 'tmdb' | 'xperience';
  year?: number;
  voteAverage: number;
  posterUrl: string;
  nativePosterUrl?: string;
  backdropUrl: string;
  nativeBackdropUrl?: string;
  logoUrl?: string;
  overview?: string;
  genres?: string[];
  popularity?: number;
  releaseDate?: string;
  tagline?: string;
  rank?: number;
  canonicalOrder?: number;
  isCoreCollection?: boolean;
  numberOfSeasons?: number;
  seasons?: {
    seasonNumber: number;
    name: string;
    episodeCount: number;
  }[];
  tvmazeId?: number;
  airingNow?: boolean;
  latestSeason?: number;
  latestEpisodeDate?: string;
  showStatus?: string;
  addonRank?: number;
  rankReason?: string;
  fromSimkl?: boolean;
  nextEpisodeInfo?: {
    seasonNumber: number;
    episodeNumber: number;
    title?: string;
    stillUrl?: string;
  };
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath?: string;
}

export interface CrewMember {
  id: number;
  name: string;
  job: string;
}

export interface NormalizedMedia extends NormalizedMediaStub {
  originalTitle?: string;
  editorialCode?: string;
  quoteType?: 'quote' | 'generated' | 'none';
  quoteCharacter?: string;
  quoteEpisodeNumber?: number;
  quoteEpisodeTitle?: string;
  seasonAuthority?: 'xperience' | 'tmdb' | 'tvdb';
  tagline?: string;
  releaseDate?: string;
  runtime?: number;
  voteCount?: number;
  status?: string;
  numberOfSeasons?: number;
  numberOfEpisodes?: number;
  seasons?: {
    seasonNumber: number;
    name: string;
    episodeCount: number;
    overview?: string;
    editorialCode?: string;
    quoteType?: 'quote' | 'generated' | 'none';
    quoteCharacter?: string;
    quoteEpisodeNumber?: number;
    quoteEpisodeTitle?: string;
    posterUrl?: string;
    backdropUrl?: string;
    stillUrl?: string;
    airDate?: string;
    seasonAuthority?: 'xperience' | 'tmdb' | 'tvdb';
  }[];
  isAnimeWithTvdbMapping?: boolean;
  tvdbMapping?: AnimeSeasonMapping;
  mdblistEnrichment?: MdbListEnrichment;
  cast?: CastMember[];
  crew?: CrewMember[];
  similar?: NormalizedMediaStub[];
  collection?: MovieCollection;
  trailerKey?: string;
  communityReviews?: CommunityReview[];
  redditSentiment?: string;
}

export interface MovieCollectionPart {
  id: number;
  title: string;
  releaseDate?: string;
  year?: number;
  posterUrl: string;
  nativePosterUrl?: string;
  backdropUrl?: string;
  overview?: string;
  voteAverage: number;
  relationType: 'prequel' | 'current' | 'sequel';
}

export interface MovieCollection {
  id: number;
  name: string;
  overview?: string;
  posterUrl?: string;
  backdropUrl?: string;
  parts: MovieCollectionPart[];
}

export interface PersonCredit {
  id: number;
  title: string;
  mediaType: 'movie' | 'tv';
  character?: string;
  department?: string;
  job?: string;
  releaseDate?: string;
  year?: number;
  posterUrl: string;
  backdropUrl?: string;
  voteAverage: number;
  overview?: string;
}

export interface PersonDetails {
  id: number;
  name: string;
  biography: string;
  profileUrl: string;
  birthday?: string;
  deathday?: string;
  placeOfBirth?: string;
  knownForDepartment?: string;
  popularity?: number;
  credits: PersonCredit[]; // Sorted chronologically latest to oldest
}

export interface CommunityReview {
  id: string;
  source: 'simkl' | 'reddit' | 'google' | 'letterboxd' | 'community';
  author: string;
  subreddit?: string;
  title: string;
  content: string;
  sentiment: 'positive' | 'thoughtful' | 'acclaimed' | 'mixed';
  upvotes: number;
  rating?: number;
  date?: string;
  url?: string;
  badge?: string;
  spoilerFree: boolean;
}

export interface AiringScheduleItem {
  id: string;
  tmdbId: number;
  title: string;
  mediaType: 'tv';
  posterUrl: string;
  backdropUrl: string;
  nativeBackdropUrl?: string;
  voteAverage: number;
  overview: string;
  airDate: string;
  airTimeUtc?: string;
  network?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  isAnime?: boolean;
  isKdrama?: boolean;
  genres?: string[];
  status?: string;
}

export interface UniverseTimelineItem {
  id: string;
  tmdbId: number;
  title: string;
  mediaType: 'movie' | 'tv';
  year?: number;
  releaseDate?: string;
  posterUrl: string;
  voteAverage: number;
  sagaPhase?: string;
  orderRelease: number;
  orderChronological: number;
  notes?: string;
}

export interface UniverseTimeline {
  franchiseName: string;
  overview: string;
  releaseOrder: UniverseTimelineItem[];
  chronologicalOrder: UniverseTimelineItem[];
}

export interface DetailedSynopsisAndReviews {
  detailedSynopsis: string;
  plotBreakdown: {
    premise: string;
    keyThemes: string[];
    whatMakesItSpecial: string;
  };
  communityReviews: CommunityReview[];
}

export interface TrailerRecapInfo {
  key: string;
  name: string;
  site: string;
  type: 'Recap';
  source?: 'streailer';
  seasonNumber?: number;
  recapSeasonNumber?: number;
}

export interface TrailerInfo {
  key: string;
  name: string;
  site: string;
  type: string;
  seasonNumber?: number;
  isFallback?: boolean;
  source?: 'streailer' | 'tmdb';
  recap?: TrailerRecapInfo | null;
  recaps?: TrailerRecapInfo[];
}

export interface MdbRatingItem {
  source: 'tomatoes' | 'tomatoesaudience' | 'metacritic' | 'metacriticuser' | 'imdb' | 'trakt' | 'letterboxd' | 'myanimelist' | 'kitsu';
  value: number;
  score?: number;
  votes?: number;
  label: string;
}

export interface MdbListEnrichment {
  mdblistScore?: number;
  ratings: MdbRatingItem[];
  themes: string[];
  keywords: string[];
  certification?: string;
  releasedDigital?: string;
  watchProviders?: string[];
  source?: string;
}

export interface AnimeSeasonItem {
  seasonNumber: number;
  seasonTitle: string;
  tvdbSeasonId?: number;
  episodeCount: number;
  year: number;
  overview: string;
  posterUrl?: string;
  stillUrl?: string;
}

export interface AnimeSeasonMapping {
  seriesTitle: string;
  tmdbId: number;
  tvdbId: number;
  seasons: AnimeSeasonItem[];
}

export interface SimklStatusResponse {
  connected: boolean;
  username: string | null;
  lastSyncedAt: string | null;
  historyCount: number;
  watchlistCount: number;
  message?: string;
}

export interface AddonManifestResourceObject {
  name: string;
  types?: string[];
  idPrefixes?: string[];
}

export type AddonManifestResource = string | AddonManifestResourceObject;

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  resources: AddonManifestResource[];
  types: (string)[];
  catalogs?: any[];
  idPrefixes?: string[];
  background?: string;
  logo?: string;
  behaviorHints?: Record<string, any>;
  config?: any[];
  resourceDetails?: AddonManifestResourceObject[];
}

export interface SubtitleTrack {
  id?: string;
  lang: string;
  label?: string;
  url: string;
}

export interface UnifiedSourceItem {
  id: string;
  addonId: string;
  addonName: string;
  contentId: string;
  mediaType: 'movie' | 'tv';
  displayName: string;
  title: string;
  mediaUrl: string;
  directUrl?: string;
  embedUrl?: string;
  infoHash?: string;
  sourceType: 'direct_stream' | 'web_embed' | 'torrent' | 'external';
  mediaFormat: 'mp4' | 'hls' | 'mkv' | 'webm' | 'iframe' | 'magnet' | 'external';
  quality?: string;
  resolution?: string;
  audioLanguages?: string[];
  subtitles?: SubtitleTrack[];
  headers?: Record<string, string>;
  seeders?: number;
  fileSize?: string;
  filename?: string;
  hostingService?: string;
  videoCodec?: string;
  audioCodec?: string;
  audioChannels?: string;
  releaseSource?: string;
  containerExtension?: string;
  releaseGroup?: string;
  releaseTags?: string[];
  hdrType?: string;
  subtitlesCount?: number;
  isBrowserPlayable: boolean;
  status: 'ready' | 'unsupported' | 'error';
  statusMessage?: string;
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  season?: number;
  episode?: number;
}

export interface ScraperStatus {
  addonId: string;
  addonName: string;
  status: 'searching' | 'success' | 'empty' | 'failed';
  sourcesCount: number;
  error?: string;
  latencyMs?: number;
}

export interface SourcesDiscoveryResponse {
  sources: UnifiedSourceItem[];
  scrapers: ScraperStatus[];
  media: {
    tmdbId: number;
    tvdbId?: number;
    imdbId?: string;
    mediaType: 'movie' | 'tv';
    title: string;
    season?: number;
    episode?: number;
  };
}

export interface AddonStreamItem {
  id?: string;
  name: string;
  title: string;
  url?: string;
  embedUrl?: string; // Web player embed link ready to play in browser iframe
  directUrl?: string; // Direct video stream (mp4 / m3u8) if available
  format?: 'iframe' | 'video' | 'magnet' | 'external';
  infoHash?: string;
  fileIdx?: number;
  quality?: string;
  resolution?: string;
  seeders?: number;
  size?: string;
  addonName?: string;
  scraperName?: string;
  rawDetails?: string;
  providerNote?: string;
  codec?: string;
  videoCodec?: string;
  audioFormat?: string;
  audioCodec?: string;
  audioChannels?: string;
  filename?: string;
  hostingService?: string;
  releaseSource?: string;
  containerExtension?: string;
  releaseGroup?: string;
  releaseTags?: string[];
  hdrType?: string;
  subtitlesCount?: number;
  sourceType?: 'torrent' | 'http' | 'embed' | 'anime';
  serverName?: string;
  isBrowserPlayable?: boolean;
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  season?: number;
  episode?: number;
  flag?: string;
  audioLanguages?: string[];
  playbackStatus?: 'ready' | 'playable' | 'hotlink_blocked' | 'restricted' | 'unsupported' | 'failed' | 'requires_auth' | 'external_only';
  statusMessage?: string;
  isPixeldrain?: boolean;
  pixeldrainFileId?: string;
  filePageUrl?: string;
  behaviorHints?: Record<string, any>;
  subtitles?: Array<{ id?: string; url: string; lang: string; label?: string }>;
  headers?: Record<string, string>;
  is4K?: boolean;
  isMultiAudio?: boolean;
  audioTracksCount?: number;
  audioSummary?: string;
  isHls?: boolean;
  isDash?: boolean;
  isMkv?: boolean;
  externalUrl?: string;
  languageLabel?: string;
  isDualAudio?: boolean;
  isDubbed?: boolean;
  isSubbed?: boolean;
  fansubGroup?: string;
  sources?: string[];
}

export interface TorrentSubtitleInfo {
  index: number;
  name: string;
  lang: string;
  length: number;
  url: string;
}

export interface TorrentStatusResponse {
  ok: boolean;
  ready: boolean;
  metadataLoaded?: boolean;
  hasHeadPiece?: boolean;
  isStreamable?: boolean;
  infoHash: string;
  name?: string;
  fileIdx?: number;
  fileName?: string;
  fileSize?: number;
  isMkv: boolean;
  needsTransmux: boolean;
  peers: number;
  downloadSpeed: number;
  uploadSpeed: number;
  downloadedBytes: number;
  progress: number;
  streamUrl?: string;
  transmuxUrl?: string;
  subtitleFiles: TorrentSubtitleInfo[];
  error?: string;
}

export interface InstalledAddon {
  id: string;
  manifestUrl: string;
  manifest: AddonManifest;
  enabled: boolean;
  installedAt: string;
  isBuiltIn?: boolean;
  isDynamicUrl?: boolean;
  urlMode?: 'dynamic' | 'permanent';
  dynamicUrlTtlDays?: number;
  urlUpdatedAt?: string;
  expiresAt?: string;
  portalUrl?: string;
  requiresCaptcha?: boolean;
  needsConfiguration?: boolean;
  lastStatus?: 'ok' | 'expired' | 'error';
  lastStatusMessage?: string;
}


export interface EpisodeInfo {
  id: string;
  seriesId: string;
  seasonNumber: number;
  episodeNumber: number;
  overallEpisodeNumber?: number;
  title: string;
  overview: string;
  airDate?: string;
  runtime?: number;
  stillUrl: string;
  voteAverage?: number;
  tvdbId?: number;
  tvdbEpisodeId?: number;
  tvdbEpisodeNumber?: number;
  metadataAuthority?: 'tvdb' | 'tmdb' | 'xperience';
  absoluteEpisodeNumber?: number;
  fillerStatus?: 'manga_canon' | 'anime_canon' | 'mixed' | 'filler';
  fillerDescription?: string;
  arcTitle?: string;
}

export interface SeasonInfo {
  seasonNumber: number;
  name: string;
  overview: string;
  editorialCode?: string;
  quoteType?: 'quote' | 'generated' | 'none';
  quoteCharacter?: string;
  quoteEpisodeNumber?: number;
  quoteEpisodeTitle?: string;
  posterUrl?: string;
  backdropUrl?: string;
  stillUrl?: string;
  airDate?: string;
  episodeCount: number;
  episodes: EpisodeInfo[];
  tvdbSeasonId?: number;
  metadataAuthority?: 'tvdb' | 'tmdb' | 'xperience';
  seasonAuthority?: 'xperience' | 'tmdb' | 'tvdb';
}

export interface TrackingRecord {
  id: string;
  profileId: string;
  mediaId: string;
  mediaType: 'movie' | 'tv';
  title: string;
  posterUrl: string;
  backdropUrl: string;
  year?: number;
  genres: string[];
  status: WatchStatus;
  favorite: boolean;
  userRating?: number;
  notes?: string;
  progressPercent?: number;
  playbackSeconds?: number;
  totalDurationSeconds?: number;
  lastWatchedSeason?: number;
  lastWatchedEpisode?: number;
  lastWatchedEpisodeTitle?: string;
  stillUrl?: string;
  totalEpisodes?: number;
  watchedEpisodes: string[];
  updatedAt: string;
  createdAt: string;
}

export interface ContinueWatchingItem {
  mediaId: string;
  title: string;
  mediaType: 'movie' | 'tv';
  posterUrl: string;
  backdropUrl: string;
  stillUrl?: string;
  progressPercent: number;
  playbackSeconds?: number;
  totalDurationSeconds?: number;
  currentSeason?: number;
  currentEpisode?: number;
  currentEpisodeTitle?: string;
  nextEpisode?: {
    seasonNumber: number;
    episodeNumber: number;
    title: string;
    stillUrl?: string;
    airDate?: string;
  };
  unwatchedEpisodesCount?: number;
  isCatchUp?: boolean;
  caughtUp?: boolean;
  lastWatchedAt: string;
  logoUrl?: string;
}

export interface WatchHistoryEntry {
  id: string;
  profileId: string;
  mediaId: string;
  title: string;
  mediaType: 'movie' | 'tv' | 'episode';
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  watchedAt: string;
  progress: number;
  durationMinutes?: number;
  source: WatchSource;
  nuvioEventId?: string;
  posterUrl: string;
  backdropUrl?: string;
  stillUrl?: string;
}

export interface CustomList {
  id: string;
  profileId: string;
  name: string;
  description: string;
  isSystem: boolean;
  icon?: string;
  itemIds: string[];
  items?: NormalizedMediaStub[];
  pinnedToHome?: boolean;
  externalSource?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NuvioAccountStatus {
  connected: boolean;
  apiUrl: string;
  userEmail?: string;
  userId?: string;
  profileName?: string;
  lastSyncedAt?: string;
  errorMessage?: string;
  syncCapabilities: {
    historyRead: boolean;
    historyWrite: boolean;
    progressRead: boolean;
    progressWrite: boolean;
  };
}

export interface ProviderSettings {
  tmdbApiKey?: string;
  tmdbReadAccessToken?: string;
  mdblistApiKey?: string;
  tvdbApiKey?: string;
  nuvioAccessToken?: string;
  tmdbApiKeyConfigured: boolean;
  tmdbReadAccessTokenConfigured: boolean;
  tvdbApiKeyConfigured: boolean;
  mdblistApiKeyConfigured: boolean;
  simklClientSecretConfigured?: boolean;
  supabaseUrlConfigured: boolean;
  nuvioApiUrl: string;
  nuvioConnected: boolean;
  nuvioEmail?: string;
  traktConnected?: boolean;
  traktUsername?: string;
  simklConnected?: boolean;
  simklUsername?: string;
  wetrakrConnected?: boolean;
  wetrakrUsername?: string;
  preferredArtworkProvider: string;
  autoSyncNuvio: boolean;
  animePrimaryProvider?: 'tvdb' | 'tmdb' | 'kitsu' | 'mal';
  animeIdMappingImdb?: boolean;
  animeSeasonOrdering?: 'aired' | 'absolute' | 'dvd';
  animeAniSyncConnected?: boolean;
  animeFillerWarnings?: boolean;
  animePreferredAudioLanguage?: 'japanese_sub' | 'english_dub' | 'dual_audio' | 'auto';
  tvdbSinglePlatformDecided?: boolean;
  contentRegions?: {
    allowedCountries: string[];
    languageFilterEnabled: boolean;
    allowedLanguages: string[];
    mode: 'only_these' | 'prefer_these';
    showCountryBadge: boolean;
  };
  showQuotes?: boolean;
  maskStrongLanguage?: boolean;
  homeRowOrder?: string[];
  homeRowVisibility?: Record<string, boolean>;
  posterUrlPattern?: string;
  posterOrientation?: 'portrait' | 'landscape';
  oauthOverrides?: Record<string, any>;
  settingsUpdatedAt?: string;
  clearKeys?: string[];
}

export interface OwnerAuthStatus {
  configured: boolean;
  setupRequired: boolean;
  authenticated: boolean;
  mode: 'env' | 'claimed' | 'unclaimed';
  ownerId: string | null;
  offline?: boolean;
  error?: string;
  backendUrl?: string;
}

export interface MediaImageItem {
  filePath: string;
  url: string;
  fullUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
  voteAverage?: number;
  voteCount?: number;
}

export interface MediaImagesResponse {
  mediaId: string;
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  backdrops: MediaImageItem[];
  posters: MediaImageItem[];
  stills: MediaImageItem[];
  totalImages: number;
}

export interface TraktStatusResponse {
  connected: boolean;
  username: string | null;
  clientIdConfigured: boolean;
  hasAccessToken: boolean;
  lastSyncedAt: string | null;
  historyCount: number;
  watchlistCount: number;
  message?: string;
}

export interface RecommendationItem extends NormalizedMediaStub {
  matchScore: number;
  reason: string;
  source: 'simkl' | 'mdblist' | 'taste_affinity' | 'director_actor' | 'similar_seed';
  fromSimkl?: boolean;
  seedTitle?: string;
  matchGenre?: string;
}

export interface AnimeScheduleEntry {
  id: string;
  scheduleId: number;
  animeId: number;
  idMal?: number;
  title: string;
  romajiTitle: string;
  englishTitle?: string;
  nativeTitle?: string;
  coverImage: string;
  bannerImage?: string;
  episodeNumber: number;
  totalEpisodes?: number;
  airingAt: number;
  airingDateIso: string;
  airingDateFormatted: string;
  airingTimeFormatted: string;
  timeUntilAiring: number;
  isConfirmedEpisode: boolean;
  status: 'releasing_today' | 'upcoming' | 'recently_aired';
  format?: string;
  genres: string[];
  averageScore?: number;
  popularity?: number;
  source: 'tvmaze';
}

export interface AnimeCalendarData {
  today: AnimeScheduleEntry[];
  thisWeek: AnimeScheduleEntry[];
  upcoming: AnimeScheduleEntry[];
  recentlyAired: AnimeScheduleEntry[];
  lastUpdated: string;
  cached: boolean;
  source: string;
}

export interface LiveRankingResponse {
  items: NormalizedMediaStub[];
  lastUpdated: string;
  source: string;
  cached: boolean;
  category: 'series' | 'movies' | 'anime';
}

export interface DailyDigestData {
  summary: string;
  stats: {
    titlesWatched: number;
    topGenre: string;
    viewingVibe: string;
  };
  suggestion: {
    title: string;
    mediaType: 'movie' | 'tv';
    year?: number;
    reason: string;
    genres?: string[];
    matchScore: number;
    posterUrl?: string;
    backdropUrl?: string;
    id?: string;
    tmdbId?: number;
    overview?: string;
  };
  generatedAt: string;
  providerUsed: string;
  modelUsed: string;
}

export type LinkRunnerEngine = 'hls' | 'dash' | 'video' | 'iframe' | 'youtube' | 'pixeldrain' | 'fsl' | 'magnet' | 'external';

export interface LinkHistoryItem {
  id: string;
  url: string;
  title?: string;
  engine: LinkRunnerEngine;
  contentType?: string;
  thumbnailUrl?: string;
  lastPlayedAt: string;
  playCount: number;
  durationSeconds?: number;
  lastPositionSeconds?: number;
  isBookmarked?: boolean;
}

export interface LinkInspectionResult {
  url: string;
  engine: LinkRunnerEngine;
  recommendedUrl: string;
  directUrl?: string;
  embedUrl?: string;
  proxyUrl?: string;
  isCorsAllowed?: boolean;
  contentType?: string;
  contentLength?: number;
  statusCode?: number;
  titleHint?: string;
  isDirectVideo?: boolean;
  isHls?: boolean;
  isDash?: boolean;
  isPixeldrain?: boolean;
  isFsl?: boolean;
  isYouTube?: boolean;
  isMagnet?: boolean;
  statusMessage: string;
  // 4K & Multi-Audio metadata
  is4K?: boolean;
  resolution?: string;
  quality?: string;
  isMultiAudio?: boolean;
  audioTracksCount?: number;
  audioLanguages?: string[];
  audioSummary?: string;
  videoCodec?: string;
  audioCodec?: string;
  audioChannels?: string;
  hdrType?: string;
  fileSize?: string;
  filename?: string;
  languageLabel?: string;
  isDualAudio?: boolean;
  isDubbed?: boolean;
  isSubbed?: boolean;
  isUnsupportedContainer?: boolean;
  hasUnsafeAudio?: boolean;
  isServerless?: boolean;
  fansubGroup?: string;
  detectedAudioTracks?: Array<{ id: number | string; name: string; lang?: string; isDefault?: boolean }>;
  detectedSubtitleTracks?: Array<{ id: number | string; name: string; lang?: string; isDefault?: boolean; type?: string; uri?: string; url?: string }>;
  detectedQualityVariants?: Array<{ id: number; label: string; height?: number; bitrate?: number }>;
  finalUrl?: string;
}

export type GenreClassificationKind = 'genre' | 'demographic' | 'anime-category' | 'theme';
export type GenreScopeMode = 'general' | 'anime';
export type GenreSectionKey = 'top10' | 'trending' | 'popular' | 'recent' | 'airing' | 'collection' | 'catalog';
export type GenreSortKey = 'mdblist_rank' | 'mdblist_score' | 'popularity.desc' | 'vote_average.desc' | 'release_date.desc';

export interface GenreFilterOptions {
  minRating?: number;
  minYear?: number;
  maxYear?: number;
  subGenre?: string;
  sort?: GenreSortKey;
}

export interface GenreDirectoryItem {
  id: string;
  slug: string;
  name: string;
  classification: GenreClassificationKind;
  classificationLabel: string;
  description: string;
  accentHex: string;
  scope: GenreScopeMode;
  animeFocused: boolean;
  hasMdbListRanking: boolean;
}

export interface GenreDirectoryResponse {
  generalGenres: GenreDirectoryItem[];
  animeDemographics: GenreDirectoryItem[];
  animeCategories: GenreDirectoryItem[];
  animeGenres: GenreDirectoryItem[];
}

export interface GenrePageData {
  genre: {
    id: string;
    slug: string;
    name: string;
    classification: GenreClassificationKind;
    classificationLabel: string;
    description: string;
    accentHex: string;
    animeFocused: boolean;
    supportsGeneralScope: boolean;
    supportsAnimeScope: boolean;
  };
  scope: GenreScopeMode;
  mediaType: 'all' | 'movie' | 'tv';
  activeFilters?: GenreFilterOptions;
  featured: NormalizedMediaStub[];
  top10: {
    title: string;
    subtitle: string;
    rankingSource: 'TMDB' | 'MDBList' | 'Trakt';
    listSlug?: string;
    listUrl?: string;
    sourceUrl?: string;
    fetchedAt: string;
    totalRankedItems: number;
    items: NormalizedMediaStub[];
  };
  trending: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    listSlug?: string;
    items: NormalizedMediaStub[];
  };
  popular: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
  recent: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
  airingAnime?: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
  collections: Array<{
    id: string;
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    items: NormalizedMediaStub[];
  }>;
  catalog: {
    page: number;
    hasMore: boolean;
    sort: GenreSortKey;
    source?: 'mdblist' | 'trakt' | 'tmdb';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
}

export interface GenreSeeAllResponse {
  genre: {
    id: string;
    slug: string;
    name: string;
    classification: GenreClassificationKind;
    classificationLabel: string;
    description: string;
    accentHex: string;
  };
  section: GenreSectionKey;
  sectionTitle: string;
  sectionSubtitle: string;
  scope: GenreScopeMode;
  mediaType: 'all' | 'movie' | 'tv';
  rankingSource: 'mdblist' | 'trakt' | 'tmdb';
  listSlug?: string;
  listUrl?: string;
  sort: GenreSortKey;
  collectionId?: string;
  page: number;
  pageSize: number;
  totalItems: number | null;
  hasMore: boolean;
  items: NormalizedMediaStub[];
}

export interface CountryCategoryRowData {
  id: string;
  title: string;
  mediaType: 'movie' | 'tv';
  rowKind: string;
  items: NormalizedMediaStub[];
  source: string;
  sourceUrl: string;
}

export interface CountryCategoryData {
  category: {
    id: string;
    name: string;
    shortName: string;
    tagline: string;
    description: string;
    originCountries: string[];
    languages: string[];
    accentColor: string;
    badgeColor: string;
    gradient: string;
    backdropUrl: string;
    iconName: string;
  };
  rows: CountryCategoryRowData[];
}

export interface TrendingPalette {
  id: string;
  name: string;
  moodLabel: string;
  accent200: string;
  accent300: string;
  accent400: string;
  accent500: string;
  accent600: string;
  canvas: string;
  surface: string;
  card: string;
  glow: string;
  secondaryGlow: string;
}

export type DynamicEventCategory = 'movie' | 'franchise' | 'tv' | 'animation' | 'awards' | 'trending';
export type DynamicEventStatus = 'upcoming' | 'released' | 'live';

export interface DynamicEventSummary {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  category: DynamicEventCategory;
  status: DynamicEventStatus;
  releaseDate: string | null;
  region?: string;
  daysUntil: number | null;
  countdownLabel: string;
  paletteId: string;
  paletteName: string;
  accentColor: string;
  posterUrl: string;
  officialPosterUrl?: string;
  backdropUrl: string;
  logoUrl?: string;
  mediaType?: 'movie' | 'tv';
  tmdbId?: number;
  popularity?: number;
  quote?: {
    text: string;
    character?: string;
    source: 'curated' | 'tagline';
  } | null;
}

export interface EssentialSection {
  id: 'core' | 'if-you-have-time' | 'completionist';
  title: string;
  subtitle: string;
  items: NormalizedMediaStub[];
}

export interface TrendingSpotlightPayload {
  id: string;
  eventId: string;
  mode: 'live' | 'after-doomsday';
  isVariable: boolean;
  category: DynamicEventCategory;
  status: DynamicEventStatus;
  phaseLabel: string;
  eventTitle: string;
  headline: string;
  subtitle: string;
  targetTitle: string;
  targetMediaId?: string;
  targetMediaType?: 'movie' | 'tv';
  tmdbId?: number;
  releaseDate: string | null;
  releaseTimestampUtc?: string | null;
  region?: string;
  daysUntil: number | null;
  countdownLabel: string;
  countdownSublabel: string;
  backdropUrl: string;
  posterUrl: string;
  officialPosterUrl?: string;
  logoUrl?: string;
  franchiseId?: string;
  franchiseName?: string;
  palette: TrendingPalette;
  essentialsTitle: string;
  essentialsSubtitle: string;
  essentials: NormalizedMediaStub[];
  essentialSections?: EssentialSection[];
  nextPreviewLabel?: string;
  nextEventId?: string;
  quote?: {
    text: string;
    character?: string;
    source: 'curated' | 'tagline';
  } | null;
  generatedAt: string;
}

export type BuzzContentType =
  | 'news'
  | 'interview'
  | 'podcast'
  | 'theory'
  | 'trailer'
  | 'celebrity'
  | 'industry'
  | 'fandom';

export type BuzzCategoryFilter =
  | 'All'
  | 'Movies'
  | 'TV'
  | 'Anime'
  | 'Celebrities'
  | 'Interviews'
  | 'Podcasts'
  | 'Reddit'
  | 'Trailers';

export interface NewsHubArticleBlock {
  type: 'heading' | 'paragraph' | 'quote' | 'list';
  text?: string;
  items?: string[];
}

export interface NewsHubComment {
  author: string;
  body: string;
  score?: number;
  createdAt?: string;
}

export interface NewsHubArticleContent {
  id: string;
  title: string;
  subtitle?: string;
  publisher: string;
  author?: string;
  publishedAt: string;
  dateLabel: string;
  readTime: string;
  category: string;
  imageUrl?: string;
  canonicalUrl: string;
  videoEmbedUrl?: string;
  blocks: NewsHubArticleBlock[];
  comments?: NewsHubComment[];
  extractionMode: 'full' | 'rss' | 'reddit' | 'summary';
  fetchedAt: string;
}

export interface NewsHubItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  feedOrigin: 'google-news' | 'rss' | 'youtube';
  publisher: string;
  author?: string;
  category: string;
  publishedAt: string;
  dateLabel: string;
  readTime: string;
  articleUrl: string;
  imageUrl?: string;
  accentColor: string;
  eventId?: string;
  eventTitle?: string;
  eventCountdown?: string;
  eventStatus?: DynamicEventStatus;
  mediaType?: 'movie' | 'tv';
  tmdbId?: number;
  inAppUrl?: string;
  relevanceScore: number;

  // Rich BUZZ Culture Hub properties
  contentType?: BuzzContentType;
  isSpeculation?: boolean;
  communitySource?: string;
  videoEmbedUrl?: string;
  videoDuration?: string;
  audioUrl?: string;
  channelTitle?: string;
  rssBlocks?: NewsHubArticleBlock[];
  engagement?: {
    views?: string;
    upvotes?: number;
    comments?: number;
    readTime?: string;
    popularityLabel?: string;
  };
  titleMatch?: {
    tmdbId: number;
    mediaType: 'movie' | 'tv';
    title: string;
    posterUrl?: string;
    backdropUrl?: string;
    year?: number;
  };
}

export interface NewsHubEventContext {
  id: string;
  title: string;
  subtitle: string;
  category: DynamicEventCategory | string;
  status: DynamicEventStatus;
  countdownLabel: string;
  releaseDate: string | null;
  accentColor: string;
  backdropUrl: string;
  posterUrl: string;
  mediaType?: 'movie' | 'tv';
  tmdbId?: number;
  articleCount: number;
}

export interface NewsHubSourceHealth {
  name: string;
  count: number;
  status: 'ok' | 'degraded';
}

export interface NewsHubResponse {
  items: NewsHubItem[];
  activeEvents: NewsHubEventContext[];
  sources: NewsHubSourceHealth[];
  lastSyncedAt: string;
  nextRefreshAt: string;
  refreshIntervalMs: number;
  cacheHit: boolean;
}

export type BuzzItem = NewsHubItem;
export type BuzzFeedResponse = NewsHubResponse;

export * from './brands.js';


