import { db } from './db.js';

export interface TitleEditorialPayload {
  key: string;
  mediaType: 'movie' | 'tv';
  title: string;
  status: 'ready' | 'unavailable';
  tagline: string;
  observation?: string;
  synopsis: string;
  seasons: Array<{
    seasonNumber: number;
    name: string;
    tagline: string;
    overview: string;
    posterUrl?: string;
  }>;
  characters: Array<{
    name: string;
    actor?: string;
    imageUrl?: string;
    insight: string;
  }>;
  generatedAt: string;
}

function sanitizeEditorialText(raw: string): string {
  if (!raw) return '';
  let clean = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, ' ')
    .replace(/^(?:tagline|editorial tagline|observation|note|insight)\s*[:\-–]\s*/i, '')
    .replace(/^["“”'‘’`]+|["“”'‘’`]+$/g, '')
    .replace(/["“”]/g, '')
    .replace(/\s*[—–-]{1,2}\s*[A-Z][a-zA-Z\s.'-]{1,32}$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Strip wrapping quotes again if trailing attribution removal exposed one
  clean = clean.replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim();
  return clean;
}

function parseJsonResponse<T = any>(raw: string): T | null {
  if (!raw) return null;
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const unfenced = withoutThink.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1)) as T;
      } catch {}
    }
  }
  return null;
}

function isSynopsisDuplicate(candidate: string, synopsis: string): boolean {
  if (!candidate || !synopsis) return false;
  const a = candidate.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  const b = synopsis.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length > 24 && b.includes(a)) return true;
  return false;
}

function cleanCharacterDisplayName(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\s*\((?:voice|uncredited|archive footage|cameo|self|himself|herself)[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

class EditorialEngine {
  private cacheVersion = 'editorial-v3:';
  private inFlight = new Map<string, Promise<TitleEditorialPayload>>();

  public async getOrGenerateEditorial(params: {
    mediaId: string;
    imdbId?: string;
    title: string;
    mediaType: 'movie' | 'tv';
    year?: number;
    genres?: string[];
    overview?: string;
    seasons?: Array<{ seasonNumber: number; name: string; overview?: string; posterUrl?: string }>;
    cast?: Array<{ name: string; character?: string; profilePath?: string; profileUrl?: string }>;
    forceRefreshSection?: 'tagline' | 'observation' | 'season' | 'character' | 'all';
    targetSeasonNumber?: number;
    targetCharacterName?: string;
  }): Promise<TitleEditorialPayload> {
    const mediaType = params.mediaType === 'tv' ? 'tv' : 'movie';
    const cacheKey = `${this.cacheVersion}${mediaType}:${params.mediaId}`;
    const flightKey = `${cacheKey}:${params.forceRefreshSection || 'init'}:${params.targetSeasonNumber ?? ''}:${params.targetCharacterName ?? ''}`;

    const pending = this.inFlight.get(flightKey);
    if (pending) return pending;

    const task = this._resolveEditorial(params, mediaType, cacheKey).finally(() => {
      this.inFlight.delete(flightKey);
    });
    this.inFlight.set(flightKey, task);
    return task;
  }

  private async _resolveEditorial(
    params: {
      mediaId: string;
      imdbId?: string;
      title: string;
      mediaType: 'movie' | 'tv';
      year?: number;
      genres?: string[];
      overview?: string;
      seasons?: Array<{ seasonNumber: number; name: string; overview?: string; posterUrl?: string }>;
      cast?: Array<{ name: string; character?: string; profilePath?: string; profileUrl?: string }>;
      forceRefreshSection?: 'tagline' | 'observation' | 'season' | 'character' | 'all';
      targetSeasonNumber?: number;
      targetCharacterName?: string;
    },
    mediaType: 'movie' | 'tv',
    cacheKey: string
  ): Promise<TitleEditorialPayload> {
    let existing: TitleEditorialPayload | null = null;

    if (params.forceRefreshSection !== 'all') {
      const saved = db.getEditorialCode(cacheKey);
      if (saved?.code || saved?.value) {
        try {
          const parsed = JSON.parse(saved.code || saved.value) as TitleEditorialPayload;
          if (parsed && parsed.key === cacheKey && parsed.mediaType === mediaType) {
            existing = parsed;
          }
        } catch {}
      }
    }

    const inputSeasons = (params.seasons || []).filter(s => s && s.seasonNumber > 0);
    const inputCast = (params.cast || [])
      .filter(c => c && c.character && cleanCharacterDisplayName(c.character))
      .slice(0, 6);

    // Reuse persisted editorial immediately when already generated (zero AI calls on refresh)
    if (existing && existing.status === 'ready' && existing.tagline && !params.forceRefreshSection) {
      const missingSeasons =
        mediaType === 'tv' &&
        inputSeasons.length > 0 &&
        existing.seasons.length === 0;
      const missingChars =
        inputCast.length > 0 &&
        existing.characters.length === 0;

      if (!missingSeasons && !missingChars) {
        return existing;
      }
    }

    const title = params.title || existing?.title || 'Untitled';
    const synopsis = (params.overview || existing?.synopsis || '').trim();
    const genreLabel = (params.genres || []).slice(0, 4).join(', ');
    const metaContext = [params.year ? String(params.year) : '', genreLabel].filter(Boolean).join(' · ');

    let tagline = params.forceRefreshSection === 'all' ? '' : (existing?.tagline || '');
    let observation = params.forceRefreshSection === 'all' ? '' : (existing?.observation || '');
    let seasons = params.forceRefreshSection === 'all' ? [] : (existing?.seasons || []);
    let characters = params.forceRefreshSection === 'all' ? [] : (existing?.characters || []);

    // 1. Main Tagline & Observation (from persisted editorial cache when present)
    if (params.forceRefreshSection === 'all') {
      tagline = '';
      observation = '';
    }

    // 2. Season Editorials for TV (preserved from metadata/persisted cache)
    if (mediaType === 'tv' && inputSeasons.length > 0) {
      if (params.forceRefreshSection === 'all' || (!params.forceRefreshSection && seasons.length === 0)) {
        seasons = inputSeasons.map(s => {
          const prev = seasons.find(x => x.seasonNumber === s.seasonNumber);
          return {
            seasonNumber: s.seasonNumber,
            name: s.name || `Season ${s.seasonNumber}`,
            tagline: prev?.tagline || '',
            overview: (s.overview || prev?.overview || '').trim(),
            posterUrl: s.posterUrl || prev?.posterUrl
          };
        });
      }
    }

    // 3. Character profiles where supported by cast
    if (inputCast.length > 0) {
      if (params.forceRefreshSection === 'all' || (!params.forceRefreshSection && characters.length === 0)) {
        characters = inputCast.map(c => {
          const charName = cleanCharacterDisplayName(c.character);
          const prev = characters.find(x => x.name.toLowerCase() === charName.toLowerCase());
          return {
            name: charName,
            actor: c.name,
            imageUrl: c.profilePath || c.profileUrl || prev?.imageUrl,
            insight: prev?.insight || ''
          };
        });
      }
    }

    const status: 'ready' | 'unavailable' = tagline ? 'ready' : 'unavailable';

    const payload: TitleEditorialPayload = {
      key: cacheKey,
      mediaType,
      title,
      status,
      tagline,
      observation: observation || undefined,
      synopsis,
      seasons,
      characters,
      generatedAt: new Date().toISOString()
    };

    // Only persist valid generated editorial content so failed/unavailable runs are never cached
    if (status === 'ready') {
      db.saveEditorialCode(cacheKey, JSON.stringify(payload), 'pineapple-editorial');
    }

    return payload;
  }

}

export const editorialEngine = new EditorialEngine();
