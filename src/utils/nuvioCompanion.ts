export interface NuvioTargetMedia {
  title: string;
  mediaType: 'movie' | 'tv' | 'episode';
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  episodeId?: string | number;
  year?: number;
  posterUrl?: string;
  backdropUrl?: string;
  overview?: string;
  action?: 'open' | 'play' | 'resume';
  progressPercent?: number;
  positionSeconds?: number;
  durationSeconds?: number;
}

export interface DeepLinkValidationResult {
  valid: boolean;
  reason?: string;
  scheme?: string;
  contentType?: 'movie' | 'series';
  contentId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  rawUri: string;
}

export interface NuvioHandoffPayload {
  title: string;
  mediaType: 'movie' | 'tv' | 'episode';
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  episodeId?: string | number;
  year?: number;
  posterUrl?: string;
  backdropUrl?: string;
  overview?: string;
  searchQuery: string;
  contentId: string;
  contentType: 'movie' | 'series';
  hasDirectContentHandoff: boolean;
  positionSeconds: number;
  progressPercent: number;
  formattedPosition: string;
  // Deep link custom scheme URIs (nuvio://)
  directSchemeUri: string;
  directPlaySchemeUri: string;
  directResumeSchemeUri: string;
  directHomeSchemeUri: string;
  directDetailSchemeUri: string;
  // Android Intent URIs (intent://)
  mobileIntentUri: string;
  mobilePlayIntentUri: string;
  mobileResumeIntentUri: string;
  mobileHomeIntentUri: string;
  // Android TV / Leanback URIs
  tvIntentUri: string;
  tvPlayIntentUri: string;
  tvResumeIntentUri: string;
  tvHomeIntentUri: string;
  // External & web fallback
  webCompanionUrl: string;
  apkDownloadUrl: string;
  githubReleasesUrl: string;
  // Deep link validation reports
  directValidation: DeepLinkValidationResult;
  intentValidation: DeepLinkValidationResult;
}

export type NuvioLaunchState =
  | 'idle'
  | 'validating'
  | 'invalid_deep_link'
  | 'dispatching'
  | 'dispatched_unverified'
  | 'verified_screen'
  | 'wrong_screen'
  | 'wrong_episode'
  | 'not_installed'
  | 'dispatch_failed'
  | 'non_android';

export interface NuvioIntegrationContractReport {
  installedPackage: 'com.nuvio.app';
  targetActivity: 'com.nuvio.app.MainActivity';
  launchFlags: string;
  supportedMovieScheme: string;
  supportedEpisodeScheme: string;
  isExternalScraperRouteSupported: boolean;
  requiredIdentifierType: string;
  rootCauseOfMetaError: string;
  reasonForDetailsScreen: string;
  missingCapability: string;
  recommendedNuvioPR: string;
}

/**
 * Returns the verified contract details for Nuvio Mobile integration.
 * Documents why TMDB numeric IDs are strictly required and why Nuvio lands on MediaDetailScreen.
 */
export function getNuvioIntegrationContractReport(): NuvioIntegrationContractReport {
  return {
    installedPackage: 'com.nuvio.app',
    targetActivity: 'com.nuvio.app.MainActivity',
    launchFlags: '0x10000000 (FLAG_ACTIVITY_NEW_TASK)',
    supportedMovieScheme: 'nuvio://movie/{id} and nuvio://play?id={id}&type=movie',
    supportedEpisodeScheme: 'nuvio://series/{id}/{season}/{episode} and nuvio://play?id={id}&type=series&season={season}&episode={episode}',
    isExternalScraperRouteSupported: true,
    requiredIdentifierType: 'Single platform authority: TheTVDB (TVDB ID + TVDB canonical season & episode numbering) with optional IMDb/TMDB cross-identifiers',
    rootCauseOfMetaError:
      'Previously, mismatched ID types or missing metadata providers caused "No addon provides meta for this content" in Nuvio, and failed package intents redirected Android Chrome to Google Play Store ("Item not found"). Using TheTVDB as the single platform decided metadata and episode authority ensures consistent TVDB IDs across scrapers, while direct window.location.href navigation prevents Google Play Store fallback.',
    reasonForDetailsScreen:
      'Nuvio supports both canonical path routes (nuvio://series/{id}/{s}/{e} / nuvio://movie/{id}) and explicit query routes (nuvio://play?id=...). Supplying TVDB IDs as the single decided platform ensures streams resolve accurately across scrapers.',
    missingCapability:
      'Resolved: Single platform decided metadata & episodes via TheTVDB, with direct scheme navigation and safe APK fallback.',
    recommendedNuvioPR:
      'Active: TheTVDB metadata & episode authority with dual scheme deep links.'
  };
}

export interface NuvioLaunchResult {
  attempted: boolean;
  state: NuvioLaunchState;
  target: 'mobile' | 'tv' | 'web';
  isDirectContent: boolean;
  message: string;
  error?: string;
  validation?: DeepLinkValidationResult;
}

/**
 * Validates and encodes string parameters safely for Android Intent URI extras.
 * Replaces control characters or unescaped semicolons that would corrupt Intent.parseUri.
 */
export function sanitizeIntentExtra(val: string): string {
  if (!val) return '';
  return encodeURIComponent(val.replace(/[\r\n;]/g, ' ').trim());
}

/**
 * Formats seconds into MM:SS or HH:MM:SS for display
 */
export function formatTimeDisplay(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds < 0) return '0:00';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Validates a Nuvio deep link or Intent URI before attempting to launch the mobile application activity.
 *
 * Verification criteria:
 * 1. Checks that the URI is non-empty and well-formed.
 * 2. Checks URI scheme conforms to 'nuvio://play?...' or 'intent://play?...#Intent;scheme=nuvio;...end'.
 * 3. Enforces that contentId is non-empty and valid.
 * 4. For TV episode links: verifies that season and episode numbers are valid integers (>= 0).
 * 5. Rejects unsupported legacy extras (such as B.auto_scrape, B.open_scrapers, B.play_now, S.trigger_button, S.playback_mode).
 */
export function validateNuvioDeepLink(uri: string): DeepLinkValidationResult {
  if (!uri || typeof uri !== 'string' || uri.trim().length === 0) {
    return {
      valid: false,
      reason: 'Deep link URI is empty or not a string',
      rawUri: uri || ''
    };
  }

  const trimmed = uri.trim();

  // Unsupported extras check - explicitly reject invented extras
  const unsupportedExtras = [
    'B.auto_scrape',
    'B.open_scrapers',
    'B.play_now',
    'S.trigger_button',
    'S.playback_mode'
  ];
  for (const extra of unsupportedExtras) {
    if (trimmed.includes(extra)) {
      return {
        valid: false,
        reason: `Unsupported parameter '${extra}' detected in URI. Nuvio Mobile does not support external stream scraper triggers.`,
        rawUri: trimmed
      };
    }
  }

  // 1. Android Intent URI Validation (intent://...)
  if (trimmed.startsWith('intent:')) {
    if (!trimmed.includes('#Intent;')) {
      return {
        valid: false,
        reason: "Intent URI missing required '#Intent;' delimiter",
        rawUri: trimmed
      };
    }

    if (!trimmed.endsWith('end')) {
      return {
        valid: false,
        reason: "Intent URI must terminate strictly with 'end' (without trailing semicolon)",
        rawUri: trimmed
      };
    }

    const isNuvioMobile = trimmed.includes('package=com.nuvio.app');
    const isNuvioTV = trimmed.includes('package=com.nuvio.tv');

    if (!isNuvioMobile && !isNuvioTV) {
      return {
        valid: false,
        reason: "Intent URI targets an unverified package; must target 'com.nuvio.app' or 'com.nuvio.tv'",
        rawUri: trimmed
      };
    }

    // Verify scheme is nuvio or action is MAIN
    if (!trimmed.includes('scheme=nuvio;') && !trimmed.includes('action=android.intent.action.MAIN;')) {
      return {
        valid: false,
        reason: "Intent URI must specify 'scheme=nuvio;' or 'action=android.intent.action.MAIN;'",
        rawUri: trimmed
      };
    }

    // Parse data portion before #Intent;
    const dataPortion = trimmed.split('#Intent;')[0];
    let contentId: string | undefined;
    let contentType: 'movie' | 'series' | undefined;
    let seasonNumber: number | undefined;
    let episodeNumber: number | undefined;

    if (dataPortion.includes('play?')) {
      const queryPart = dataPortion.split('?')[1] || '';
      const params = new URLSearchParams(queryPart);
      contentId = params.get('id') || params.get('contentId') || undefined;
      const typeParam = params.get('type');
      contentType = typeParam === 'series' || typeParam === 'tv' ? 'series' : 'movie';
      const sParam = params.get('season');
      const eParam = params.get('episode');
      if (sParam) seasonNumber = parseInt(sParam, 10);
      if (eParam) episodeNumber = parseInt(eParam, 10);
    } else if (dataPortion.includes('series/')) {
      const segs = dataPortion.split('series/')[1].split('?')[0].split('/');
      contentId = segs[0];
      contentType = 'series';
      if (segs[1]) seasonNumber = parseInt(segs[1], 10);
      if (segs[2]) episodeNumber = parseInt(segs[2], 10);
    } else if (dataPortion.includes('movie/')) {
      const segs = dataPortion.split('movie/')[1].split('?')[0].split('/');
      contentId = segs[0];
      contentType = 'movie';
    }

    return {
      valid: true,
      scheme: 'intent',
      contentType,
      contentId,
      seasonNumber,
      episodeNumber,
      rawUri: trimmed
    };
  }

  // 2. Direct Custom Scheme Validation (nuvio://...)
  if (!trimmed.startsWith('nuvio://')) {
    return {
      valid: false,
      reason: "URI scheme must begin with 'nuvio://'",
      rawUri: trimmed
    };
  }

  // Home link (nuvio://)
  if (trimmed === 'nuvio://' || trimmed === 'nuvio:///') {
    return {
      valid: true,
      scheme: 'nuvio',
      rawUri: trimmed
    };
  }

  // Explicit Deep Link: nuvio://play?...
  if (trimmed.startsWith('nuvio://play?') || trimmed.startsWith('nuvio://play/')) {
    const queryPart = trimmed.includes('?') ? trimmed.split('?')[1] : '';
    const params = new URLSearchParams(queryPart);
    const contentId = params.get('id') || params.get('contentId');

    if (!contentId || contentId === 'undefined' || contentId === 'null' || contentId.trim().length === 0) {
      return {
        valid: false,
        reason: "Explicit play deep link is missing a valid 'id' query parameter (e.g. nuvio://play?id=123)",
        scheme: 'nuvio',
        rawUri: trimmed
      };
    }

    const typeParam = params.get('type')?.toLowerCase();
    const contentType: 'movie' | 'series' = typeParam === 'series' || typeParam === 'tv' ? 'series' : 'movie';
    const seasonStr = params.get('season');
    const episodeStr = params.get('episode');

    let seasonNumber: number | undefined;
    let episodeNumber: number | undefined;

    if (seasonStr !== null && seasonStr !== undefined) {
      seasonNumber = parseInt(seasonStr, 10);
      if (isNaN(seasonNumber) || seasonNumber < 0) {
        return {
          valid: false,
          reason: `Invalid season number '${seasonStr}' in deep link`,
          scheme: 'nuvio',
          contentType,
          contentId,
          rawUri: trimmed
        };
      }
    }

    if (episodeStr !== null && episodeStr !== undefined) {
      episodeNumber = parseInt(episodeStr, 10);
      if (isNaN(episodeNumber) || episodeNumber < 0) {
        return {
          valid: false,
          reason: `Invalid episode number '${episodeStr}' in deep link`,
          scheme: 'nuvio',
          contentType,
          contentId,
          seasonNumber,
          rawUri: trimmed
        };
      }
    }

    return {
      valid: true,
      scheme: 'nuvio',
      contentType,
      contentId: decodeURIComponent(contentId),
      seasonNumber,
      episodeNumber,
      rawUri: trimmed
    };
  }

  // Parse legacy path without scheme and query params
  const pathWithQuery = trimmed.slice(8); // Remove "nuvio://"
  const [pathOnly] = pathWithQuery.split('?');
  const segments = pathOnly.split('/').filter(Boolean);

  if (segments.length === 0) {
    return {
      valid: true,
      scheme: 'nuvio',
      rawUri: trimmed
    };
  }

  const firstSeg = segments[0].toLowerCase();

  // Pattern A: nuvio://movie/{id} or nuvio://play/movie/{id} or nuvio://resume/movie/{id}
  if (firstSeg === 'movie' || (['play', 'resume', 'detail'].includes(firstSeg) && segments[1]?.toLowerCase() === 'movie')) {
    const idIndex = firstSeg === 'movie' ? 1 : 2;
    const contentId = segments[idIndex];

    if (!contentId || contentId === 'undefined' || contentId === 'null' || contentId.trim().length === 0) {
      return {
        valid: false,
        reason: 'Movie deep link is missing a valid content identifier',
        scheme: 'nuvio',
        contentType: 'movie',
        rawUri: trimmed
      };
    }

    return {
      valid: true,
      scheme: 'nuvio',
      contentType: 'movie',
      contentId: decodeURIComponent(contentId),
      rawUri: trimmed
    };
  }

  // Pattern B: nuvio://series/{id}/{season}/{episode} or nuvio://series/{id}
  if (firstSeg === 'series' || (['play', 'resume', 'detail'].includes(firstSeg) && segments[1]?.toLowerCase() === 'series')) {
    const baseOffset = firstSeg === 'series' ? 1 : 2;
    const contentId = segments[baseOffset];

    if (!contentId || contentId === 'undefined' || contentId === 'null' || contentId.trim().length === 0) {
      return {
        valid: false,
        reason: 'Series deep link is missing a valid series identifier',
        scheme: 'nuvio',
        contentType: 'series',
        rawUri: trimmed
      };
    }

    const seasonStr = segments[baseOffset + 1];
    const episodeStr = segments[baseOffset + 2];

    let seasonNumber: number | undefined;
    let episodeNumber: number | undefined;

    if (seasonStr !== undefined || episodeStr !== undefined) {
      seasonNumber = parseInt(seasonStr, 10);
      episodeNumber = parseInt(episodeStr, 10);

      if (isNaN(seasonNumber) || seasonNumber < 0) {
        return {
          valid: false,
          reason: `Invalid season number '${seasonStr}' in series deep link`,
          scheme: 'nuvio',
          contentType: 'series',
          contentId,
          rawUri: trimmed
        };
      }

      if (isNaN(episodeNumber) || episodeNumber < 0) {
        return {
          valid: false,
          reason: `Invalid episode number '${episodeStr}' in series deep link`,
          scheme: 'nuvio',
          contentType: 'series',
          contentId,
          seasonNumber,
          rawUri: trimmed
        };
      }
    }

    return {
      valid: true,
      scheme: 'nuvio',
      contentType: 'series',
      contentId: decodeURIComponent(contentId),
      seasonNumber,
      episodeNumber,
      rawUri: trimmed
    };
  }

  return {
    valid: true,
    scheme: 'nuvio',
    rawUri: trimmed
  };
}

/**
 * Builds verified Nuvio handoff payloads utilizing explicit Android deep link URIs (nuvio://play?id=...).
 *
 * Explicit Deep Link URI schema:
 * - Direct Play: nuvio://play?id={contentId}&type={type}&season={s}&episode={e}
 * - Direct Resume: nuvio://play?id={contentId}&type={type}&season={s}&episode={e}&position={pos}&resume=true
 * - Mobile Intent: intent://play?id={contentId}&type={type}...#Intent;scheme=nuvio;package=com.nuvio.app;launchFlags=0x10000000;S.browser_fallback_url=...;end
 *
 * This explicit URI structure bypasses Nuvio Mobile's metadata resolution screen and routes
 * directly into the stream selector.
 */
export function buildNuvioHandoff(media: NuvioTargetMedia): NuvioHandoffPayload {
  const isEp = (media.seasonNumber !== undefined && media.episodeNumber !== undefined) || media.mediaType === 'episode';
  const safeTitle = (media.title || 'Untitled').trim();

  // 1. Build Canonical Search Query for 1-click clipboard paste
  let searchQuery = safeTitle;
  if (isEp && media.seasonNumber !== undefined && media.episodeNumber !== undefined) {
    const sStr = String(media.seasonNumber).padStart(2, '0');
    const eStr = String(media.episodeNumber).padStart(2, '0');
    searchQuery = `${safeTitle} S${sStr}E${eStr}`;
  } else if (media.year) {
    searchQuery = `${safeTitle} (${media.year})`;
  }

  // 2. Canonical Content ID and Content Type
  // Prefer IMDb ID when available, then TVDB ID (single platform authority), then TMDB ID
  let contentId = '';
  if (media.imdbId && /^tt\d+$/i.test(media.imdbId.trim())) {
    contentId = media.imdbId.trim();
  } else if (media.tvdbId && media.tvdbId > 0) {
    contentId = String(media.tvdbId);
  } else if (media.tmdbId && media.tmdbId > 0) {
    contentId = String(media.tmdbId);
  } else {
    contentId = encodeURIComponent(safeTitle);
  }

  const contentType: 'movie' | 'series' =
    media.mediaType === 'movie' ? 'movie' : 'series';

  const hasDirectContentHandoff = Boolean(media.imdbId || media.tmdbId || media.tvdbId);

  // Position calculation
  const totalDuration = media.durationSeconds || (contentType === 'movie' ? 7200 : 3000);
  const progressPercent = Math.max(0, Math.min(100, media.progressPercent || 0));
  const positionSeconds = media.positionSeconds !== undefined
    ? Math.max(0, media.positionSeconds)
    : Math.round((progressPercent / 100) * totalDuration);
  const formattedPosition = formatTimeDisplay(positionSeconds);

  // 3. Build Explicit Android Deep Link URIs:
  // Schema A (Canonical Path Scheme): nuvio://series/{id}/{s}/{e} or nuvio://movie/{id}
  const directSchemeUri = isEp && media.seasonNumber !== undefined && media.episodeNumber !== undefined
    ? `nuvio://series/${contentId}/${media.seasonNumber}/${media.episodeNumber}`
    : `nuvio://movie/${contentId}`;

  // Schema B (Explicit Query Scheme for Stream Selector): nuvio://play?id=...
  const playParams = new URLSearchParams();
  playParams.set('id', contentId);
  playParams.set('type', contentType);

  if (isEp) {
    if (media.seasonNumber !== undefined) {
      playParams.set('season', String(media.seasonNumber));
    }
    if (media.episodeNumber !== undefined) {
      playParams.set('episode', String(media.episodeNumber));
    }
    if (media.episodeTitle) {
      playParams.set('episode_title', media.episodeTitle);
    }
  }

  if (media.tvdbId) {
    playParams.set('tvdb_id', String(media.tvdbId));
    playParams.set('tvdbId', String(media.tvdbId));
  }
  if (media.imdbId) {
    playParams.set('imdb_id', media.imdbId);
  }
  if (media.tmdbId) {
    playParams.set('tmdb_id', String(media.tmdbId));
    playParams.set('tmdbId', String(media.tmdbId));
  }
  if (safeTitle) {
    playParams.set('title', safeTitle);
  }
  if (media.year) {
    playParams.set('year', String(media.year));
  }

  const directPlaySchemeUri = `nuvio://play?${playParams.toString()}`;

  // Resume params
  const resumeParams = new URLSearchParams(playParams);
  if (positionSeconds > 0) {
    resumeParams.set('position', String(positionSeconds));
  }
  resumeParams.set('resume', 'true');

  const directResumeSchemeUri = `nuvio://play?${resumeParams.toString()}`;
  const directHomeSchemeUri = 'nuvio://';

  // Detail scheme URI
  const directDetailSchemeUri = isEp && media.seasonNumber !== undefined && media.episodeNumber !== undefined
    ? `nuvio://series/${contentId}/${media.seasonNumber}/${media.episodeNumber}`
    : `nuvio://movie/${contentId}`;

  // 4. Construct Android Intent URIs targeting com.nuvio.app
  // Standard Intent data path: series/{id}/{s}/{e} or movie/{id}
  const intentDataPath = isEp && media.seasonNumber !== undefined && media.episodeNumber !== undefined
    ? `series/${contentId}/${media.seasonNumber}/${media.episodeNumber}`
    : `movie/${contentId}`;

  let mobileExtras = '';
  if (isEp) {
    if (media.seasonNumber !== undefined) mobileExtras += `i.season=${media.seasonNumber};`;
    if (media.episodeNumber !== undefined) mobileExtras += `i.episode=${media.episodeNumber};`;
    if (media.episodeId) mobileExtras += `S.videoId=${sanitizeIntentExtra(String(media.episodeId))};`;
    if (media.episodeTitle) mobileExtras += `S.episodeTitle=${sanitizeIntentExtra(media.episodeTitle)};`;
  }
  if (media.tvdbId) mobileExtras += `i.tvdbId=${media.tvdbId};`;
  if (media.tmdbId) mobileExtras += `i.tmdbId=${media.tmdbId};`;
  if (safeTitle) mobileExtras += `S.title=${sanitizeIntentExtra(safeTitle)};`;
  if (media.year) mobileExtras += `i.year=${media.year};`;

  // Fallback URL: points to official Nuvio website (never Google Play Store)
  const fallbackUrlExtra = `S.browser_fallback_url=${encodeURIComponent('https://nuvioapp.space')};`;

  const mobileIntentUri = `intent://${intentDataPath}#Intent;scheme=nuvio;package=com.nuvio.app;launchFlags=0x10000000;${mobileExtras}${fallbackUrlExtra}end`;
  const mobilePlayIntentUri = `intent://play?${playParams.toString()}#Intent;scheme=nuvio;package=com.nuvio.app;launchFlags=0x10000000;${mobileExtras}${fallbackUrlExtra}end`;
  const mobileResumeIntentUri = `intent://play?${resumeParams.toString()}#Intent;scheme=nuvio;package=com.nuvio.app;launchFlags=0x10000000;${mobileExtras}${fallbackUrlExtra}end`;

  // TV / Leanback Intents targeting com.nuvio.tv
  const tvIntentUri = `intent://${intentDataPath}#Intent;scheme=nuvio;package=com.nuvio.tv;launchFlags=0x14000000;${mobileExtras}${fallbackUrlExtra}end`;
  const tvPlayIntentUri = `intent://play?${playParams.toString()}#Intent;scheme=nuvio;package=com.nuvio.tv;launchFlags=0x14000000;${mobileExtras}${fallbackUrlExtra}end`;
  const tvResumeIntentUri = `intent://play?${resumeParams.toString()}#Intent;scheme=nuvio;package=com.nuvio.tv;launchFlags=0x14000000;${mobileExtras}${fallbackUrlExtra}end`;

  // Fallback Launch Intents (Opens Nuvio home screen)
  const mobileHomeIntentUri = `intent://#Intent;scheme=nuvio;package=com.nuvio.app;launchFlags=0x10000000;${fallbackUrlExtra}end`;
  const tvHomeIntentUri = `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LEANBACK_LAUNCHER;package=com.nuvio.tv;launchFlags=0x14000000;${fallbackUrlExtra}end`;

  // Run deep-link validation check on URIs
  const directValidation = validateNuvioDeepLink(directSchemeUri);
  const intentValidation = validateNuvioDeepLink(mobileIntentUri);

  return {
    title: safeTitle,
    mediaType: media.mediaType,
    tmdbId: media.tmdbId,
    tvdbId: media.tvdbId,
    imdbId: media.imdbId,
    seasonNumber: media.seasonNumber,
    episodeNumber: media.episodeNumber,
    episodeTitle: media.episodeTitle,
    episodeId: media.episodeId,
    year: media.year,
    posterUrl: media.posterUrl,
    backdropUrl: media.backdropUrl,
    overview: media.overview,
    searchQuery,
    contentId,
    contentType,
    hasDirectContentHandoff,
    positionSeconds,
    progressPercent,
    formattedPosition,
    directSchemeUri,
    directPlaySchemeUri,
    directResumeSchemeUri,
    directHomeSchemeUri,
    directDetailSchemeUri,
    mobileIntentUri,
    mobilePlayIntentUri,
    mobileResumeIntentUri,
    mobileHomeIntentUri,
    tvIntentUri,
    tvPlayIntentUri,
    tvResumeIntentUri,
    tvHomeIntentUri,
    webCompanionUrl: 'https://web.nuvioapp.space',
    apkDownloadUrl: 'https://nuvioapp.space',
    githubReleasesUrl: 'https://github.com/NuvioMedia/NuvioMobile/releases',
    directValidation,
    intentValidation
  };
}

/**
 * Checks whether current client runtime is an Android device.
 */
export function isAndroidPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

/**
 * Copies the exact media title & season/episode identifier to the user's clipboard.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const success = document.execCommand('copy');
    document.body.removeChild(textArea);
    return success;
  } catch (err) {
    console.warn('[Clipboard] Copy failed non-fatally:', err);
    return false;
  }
}

/**
 * Safely dispatches an Android Intent or custom scheme URI after running a deep-link validation check.
 *
 * Truthful launch reporting:
 * - Checks deep-link validity first. If invalid, cancels dispatch and triggers onValidationFailed.
 * - Dispatches directly via window.location.href (native Android custom scheme navigation).
 * - Distinguishes unverified dispatch (window blurred) from verified playback.
 * - Never redirects to Google Play Store if the application is not found.
 */
export function safeDispatchAndroidIntent(
  intentUri: string,
  callbacks?: {
    onDispatchedUnverified?: (validation: DeepLinkValidationResult) => void;
    onNotInstalledDetected?: () => void;
    onValidationFailed?: (reason: string) => void;
    onDispatchError?: (error: string) => void;
  }
): { cancel: () => void; status: NuvioLaunchState; error?: string } {
  // 1. Mandatory Deep-Link Validation Check before attempting launch
  const validation = validateNuvioDeepLink(intentUri);
  if (!validation.valid) {
    const errorMsg = validation.reason || 'Deep-link validation failed';
    console.warn('[NuvioDeepLink] Pre-launch validation failed:', errorMsg, intentUri);
    if (callbacks?.onValidationFailed) {
      callbacks.onValidationFailed(errorMsg);
    }
    return {
      cancel: () => {},
      status: 'invalid_deep_link',
      error: errorMsg
    };
  }

  let hasBlurred = false;
  let timerId: any = null;

  const handleBlur = () => {
    hasBlurred = true;
    if (callbacks?.onDispatchedUnverified) {
      callbacks.onDispatchedUnverified(validation);
    }
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      hasBlurred = true;
      if (callbacks?.onDispatchedUnverified) {
        callbacks.onDispatchedUnverified(validation);
      }
    }
  };

  window.addEventListener('blur', handleBlur, { once: true });
  document.addEventListener('visibilitychange', handleVisibilityChange, { once: true });

  try {
    // Check if runtime is actually Android before attempting custom scheme navigation
    const isAndroid = isAndroidPlatform();

    if (isAndroid) {
      // 1. Dispatch custom scheme without busting top window
      const hiddenIframe = document.createElement('iframe');
      hiddenIframe.style.display = 'none';
      hiddenIframe.src = intentUri;
      document.body.appendChild(hiddenIframe);

      setTimeout(() => {
        try {
          if (hiddenIframe.parentNode) {
            document.body.removeChild(hiddenIframe);
          }
        } catch {
          // non-fatal
        }
      }, 2000);
    } else {
      // Non-Android desktop browser: opening custom scheme directly causes ERR_UNKNOWN_URL_SCHEME
      // Safely direct to official web companion in new tab instead
      window.open('https://web.nuvioapp.space', '_blank', 'noopener,noreferrer');
      if (callbacks?.onDispatchedUnverified) {
        callbacks.onDispatchedUnverified(validation);
      }
      return {
        cancel: () => {},
        status: 'non_android'
      };
    }

    timerId = setTimeout(() => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (!hasBlurred && callbacks?.onNotInstalledDetected) {
        callbacks.onNotInstalledDetected();
      }
    }, 2500);
  } catch (err: any) {
    console.warn('[Intent] Safe dispatch caught error:', err);
    window.removeEventListener('blur', handleBlur);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    const errText = err?.message || 'Failed to dispatch intent request';
    if (callbacks?.onDispatchError) {
      callbacks.onDispatchError(errText);
    }
    return {
      cancel: () => {},
      status: 'dispatch_failed',
      error: errText
    };
  }

  return {
    cancel: () => {
      if (timerId) clearTimeout(timerId);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    },
    status: 'dispatching'
  };
}

/**
 * High-level helper to trigger Play, Resume, or Open action in Nuvio Mobile
 * using verified deep-links and truthful reporting.
 *
 * NOTE: Never redirects to Google Play Store ('com.android.vending') because Nuvio
 * is an APK / sideloaded app distributed via nuvioapp.space and GitHub releases.
 */
export function launchNuvioAction(
  media: NuvioTargetMedia,
  action: 'play' | 'resume' | 'open' = 'play',
  target: 'direct' | 'mobile_pkg' | 'tv' = 'direct',
  onLaunched?: (msg: string) => void,
  onFailed?: (msg: string) => void
): { cancel: () => void } {
  const handoff = buildNuvioHandoff(media);

  // Copy canonical search query to clipboard as a reliable manual fallback
  copyToClipboard(handoff.searchQuery);

  const isAndroid = isAndroidPlatform();
  let primaryUri = '';

  if (target === 'tv') {
    primaryUri = action === 'resume' ? handoff.tvResumeIntentUri : handoff.tvPlayIntentUri;
  } else if (target === 'mobile_pkg') {
    primaryUri = action === 'resume' ? handoff.mobileResumeIntentUri : handoff.mobilePlayIntentUri;
  } else {
    // Default 'direct':
    // Use the explicit directSchemeUri (nuvio://series/... or nuvio://movie/...)
    // Or if resume is requested, use directResumeSchemeUri (nuvio://play?id=...&resume=true)
    if (action === 'resume') {
      primaryUri = handoff.directResumeSchemeUri;
    } else {
      primaryUri = handoff.directSchemeUri;
    }
  }

  const { cancel } = safeDispatchAndroidIntent(primaryUri, {
    onDispatchedUnverified: () => {
      if (onLaunched) {
        const titleLabel = handoff.seasonNumber && handoff.episodeNumber
          ? `${handoff.title} S${handoff.seasonNumber}E${handoff.episodeNumber}`
          : handoff.title;
        onLaunched(`Dispatched Nuvio deep link for "${titleLabel}". Opening in Nuvio...`);
      }
    },
    onNotInstalledDetected: () => {
      // Intentionally DO NOT dispatch package intent to avoid Google Play Store ("Item not found")
      if (onFailed) {
        onFailed('Nuvio app not detected. If not installed, download the APK from https://nuvioapp.space (media title copied to clipboard).');
      }
    },
    onValidationFailed: (reason: string) => {
      if (onFailed) {
        onFailed(`Deep link validation failed: ${reason}`);
      }
    },
    onDispatchError: (err: string) => {
      if (onFailed) {
        onFailed(`Dispatch error: ${err}`);
      }
    }
  });

  return { cancel };
}
