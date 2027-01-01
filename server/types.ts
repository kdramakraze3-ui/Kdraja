export type MediaType = 'movie' | 'tv' | 'episode';

export type WatchStatus = 'watching' | 'watched' | 'plan_to_watch' | 'on_hold' | 'dropped' | 'untracked';

export type WatchSource = 'nuvio' | 'local' | 'imported' | 'supabase' | 'trakt' | 'simkl';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  passwordHash?: string;
  passwordSalt?: string;
  avatar: string;
  createdAt: string;
  lastLogin: string;
  authProvider?: 'local' | 'google' | 'supabase';
  googleId?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseAccessToken?: string;
  supabaseRefreshToken?: string;
}

export interface Profile {
  id: string;
  name: string;
  avatar: string;
  isKids: boolean;
  pin?: string;
  hasPin?: boolean;
  pinHash?: string;
  pinSalt?: string;
  createdAt: string;
  lastActive: string;
  contentRegions?: any;
}

export interface NormalizedMedia {
  id: string;
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  traktId?: number;
  nuvioId?: string;
  title: string;
  originalTitle?: string;
  mediaType: 'movie' | 'tv';
  metadataAuthority?: 'tvdb' | 'tmdb' | 'xperience';
  seasonAuthority?: 'xperience' | 'tmdb' | 'tvdb';
  overview: string;
  editorialCode?: string;
  quoteType?: 'quote' | 'generated' | 'none';
  quoteCharacter?: string;
  quoteEpisodeNumber?: number;
  quoteEpisodeTitle?: string;
  tagline?: string;
  releaseDate?: string;
  year?: number;
  runtime?: number;
  genres: string[];
  voteAverage: number;
  voteCount: number;
  posterUrl: string;
  nativePosterUrl?: string;
  backdropUrl: string;
  nativeBackdropUrl?: string;
  logoUrl?: string;
  fallbackPosterSvg?: string;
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
  tvmazeId?: number;
  airingNow?: boolean;
  latestSeason?: number;
  latestEpisodeDate?: string;
  showStatus?: string;
  addonRank?: number;
  rankReason?: string;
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
  credits: PersonCredit[]; // Chronologically sorted from latest to oldest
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
  releaseDate?: string;
  voteAverage: number;
  posterUrl: string;
  nativePosterUrl?: string;
  backdropUrl: string;
  nativeBackdropUrl?: string;
  logoUrl?: string;
  overview?: string;
  genres?: string[];
  rank?: number; // 1 to 10 for Top 10 Netflix-style rows
  canonicalOrder?: number;
  isCoreCollection?: boolean;
  tvmazeId?: number;
  airingNow?: boolean;
  latestSeason?: number;
  latestEpisodeDate?: string;
  showStatus?: string;
  addonRank?: number;
  rankReason?: string;
  country?: string;
  originalLanguage?: string;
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
  };
  lastWatchedAt: string;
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

export interface ProviderSettings {
  tmdbApiKey: string;
  tmdbReadAccessToken: string;
  tvdbApiKey: string;
  nuvioApiUrl: string;
  nuvioAccessToken: string;
  nuvioProfileId?: string;
  nuvioEmail?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  mdblistApiKey: string;
  traktClientId: string;
  traktClientSecret: string;
  traktAccessToken?: string;
  traktUsername?: string;
  traktLastSync?: string;
  traktConnected?: boolean;
  preferredArtworkProvider: 'tvdb_episodes_tmdb_movies' | 'tmdb_only' | 'tvdb_only';
  autoSyncNuvio: boolean;
  animePrimaryProvider?: 'tvdb' | 'tmdb' | 'kitsu' | 'mal';
  animeIdMappingImdb?: boolean;
  animeSeasonOrdering?: 'aired' | 'absolute' | 'dvd';
  animeAniSyncConnected?: boolean;
  animeFillerWarnings?: boolean;
  animePreferredAudioLanguage?: 'japanese_sub' | 'english_dub' | 'dual_audio' | 'auto';
  contentRegions?: import('./content-region-filter.js').ContentRegionSettings;
  showQuotes?: boolean;
  maskStrongLanguage?: boolean;
  homeRowOrder?: string[];
  homeRowVisibility?: Record<string, boolean>;
  posterUrlPattern?: string;
  posterOrientation?: 'portrait' | 'landscape';
}

export interface IdMapping {
  internalId: string;
  title: string;
  year?: number;
  mediaType: 'movie' | 'tv';
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  traktId?: number;
  nuvioId?: string;
  confidenceScore: number;
  resolvedAt: string;
}

export interface RecommendationItem extends NormalizedMediaStub {
  matchScore: number;
  reason: string;
  source: 'simkl' | 'trakt' | 'mdblist' | 'taste_affinity' | 'director_actor' | 'similar_seed';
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
  // 4K and Multi-Audio metadata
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
  fansubGroup?: string;
  detectedAudioTracks?: Array<{ id: number | string; name: string; lang?: string; isDefault?: boolean }>;
  detectedSubtitleTracks?: Array<{ id: number | string; name: string; lang?: string; isDefault?: boolean; type?: string; uri?: string; url?: string }>;
  detectedQualityVariants?: Array<{ id: number; label: string; height?: number; bitrate?: number }>;
  finalUrl?: string;
}

export interface MdbListScoreBreakdown {
  brandMatch: number;
  mediaTypeMatch: number;
  likesScore: number;
  itemCountScore: number;
  recencyScore: number;
  intentMatch: number;
  penalty: number;
  total: number;
}

export interface MdbListRejectedCandidate {
  listId: number;
  listName: string;
  userName?: string;
  mediaType: string;
  items: number;
  likes: number;
  score: number;
  reason: string;
  queryMatched?: string;
}

export interface BrandListRowMapping {
  brandId: string;
  mediaType: 'movie' | 'tv';
  rowType: 'popular' | 'top' | 'recent';
  listIdentifier: string;
  listId?: number;
  listName: string;
  userName?: string;
  slug?: string;
  mediaKind?: 'movie' | 'show' | 'mixed';
  itemsCount?: number;
  likes?: number;
  updatedAt?: string;
  configuredAt: string;
  selectionMode?: 'auto' | 'manual';
  score?: number;
  scoreBreakdown?: MdbListScoreBreakdown;
  reason?: string;
  rejectedCandidates?: MdbListRejectedCandidate[];
  expiresAt?: string;
  lastFailedAt?: string;
  failureReason?: string;
}

export interface MdbListQuotaStatus {
  configured: boolean;
  dailyLimit: number | null;
  remaining: number | null;
  used: number | null;
  resetAt: string | null;
  plan?: string | null;
  username?: string | null;
  lastCheckedAt: string | null;
  rateLimited: boolean;
  lastError?: string | null;
}

export interface MdbListPublicListInfo {
  id: number;
  userId?: number;
  userName: string;
  name: string;
  slug: string;
  description: string;
  mediaType: 'movie' | 'show' | 'mixed';
  items: number;
  likes: number;
  updatedAt?: string | null;
  listIdentifier: string;
  autoSuggestScore?: number;
  isSuggested?: boolean;
  suggestReason?: string;
}

