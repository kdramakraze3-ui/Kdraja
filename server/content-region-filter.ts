import fs from 'fs';
import path from 'path';
import { db } from './db.js';
import { NormalizedMediaStub } from './types.js';
import { cinemetaCatalog } from './cinemeta-catalog.js';

export interface ContentRegionSettings {
  allowedCountries: string[];
  languageFilterEnabled: boolean;
  allowedLanguages: string[];
  mode: 'only_these' | 'prefer_these';
  showCountryBadge: boolean;
}

export const DEFAULT_CONTENT_REGION_SETTINGS: ContentRegionSettings = {
  allowedCountries: ['IN', 'US', 'GB', 'JP', 'CN', 'TW', 'TH', 'KR', 'HK'],
  languageFilterEnabled: false,
  allowedLanguages: ['Hindi', 'English', 'Japanese', 'Mandarin', 'Thai', 'Korean', 'Marathi', 'Tamil', 'Telugu'],
  mode: 'only_these',
  showCountryBadge: false
};

const COUNTRY_CACHE_PATH = path.resolve(process.cwd(), 'data', 'content_region_cache.json');
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

interface CachedCountryMeta {
  countries: string[];
  language?: string;
  updatedAt: number;
}

class ContentRegionFilterService {
  private cache: Record<string, CachedCountryMeta> = {};
  private cacheDirty = false;
  private cinemetaInFlight = new Map<string, Promise<any>>();
  private debugStats: Record<string, { fetched: number; passed: number; hidden: number; unknown: number; hiddenSamples: Array<{ title: string; countries: string[] }> }> = {};

  constructor() {
    this.loadCache();
  }

  private loadCache() {
    try {
      if (fs.existsSync(COUNTRY_CACHE_PATH)) {
        const raw = fs.readFileSync(COUNTRY_CACHE_PATH, 'utf-8');
        this.cache = JSON.parse(raw);
      }
    } catch {
      this.cache = {};
    }
  }

  private saveCache() {
    if (!this.cacheDirty) return;
    this.cacheDirty = false;
    try {
      const dir = path.dirname(COUNTRY_CACHE_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(COUNTRY_CACHE_PATH, JSON.stringify(this.cache, null, 2), 'utf-8');
    } catch {}
  }

  normalizeCountryToIso(raw: string): string {
    if (!raw) return 'XX';
    const clean = raw.trim().toUpperCase();
    if (clean.length === 2) return clean;
    const map: Record<string, string> = {
      'UNITED STATES': 'US', 'USA': 'US', 'AMERICA': 'US',
      'UNITED KINGDOM': 'GB', 'UK': 'GB', 'BRITAIN': 'GB', 'ENGLAND': 'GB',
      'INDIA': 'IN', 'BHARAT': 'IN',
      'JAPAN': 'JP',
      'CHINA': 'CN',
      'TAIWAN': 'TW',
      'THAILAND': 'TH',
      'SOUTH KOREA': 'KR', 'KOREA': 'KR', 'REPUBLIC OF KOREA': 'KR',
      'HONG KONG': 'HK',
      'FRANCE': 'FR', 'GERMANY': 'DE', 'SPAIN': 'ES', 'ITALY': 'IT', 'CANADA': 'CA', 'AUSTRALIA': 'AU'
    };
    return map[clean] || clean.slice(0, 2);
  }

  async resolveItemCountryMeta(
    item: NormalizedMediaStub,
    deferSave: boolean = false
  ): Promise<{ countries: string[]; language?: string }> {
    const imdbId = item.imdbId || (item.id && item.id.startsWith('tt') ? item.id : undefined);
    const now = Date.now();

    if (imdbId && this.cache[imdbId] && (now - this.cache[imdbId].updatedAt < THIRTY_DAYS_MS)) {
      return this.cache[imdbId];
    }

    let countries: string[] = [];
    let language: string | undefined = (item as any).originalLanguage || (item as any).language;

    if ((item as any).country) {
      const c = (item as any).country;
      if (Array.isArray(c)) countries.push(...c.map(x => this.normalizeCountryToIso(String(x))));
      else if (typeof c === 'string') countries.push(this.normalizeCountryToIso(c));
    }
    if ((item as any).productionCountries) {
      const pc = (item as any).productionCountries;
      if (Array.isArray(pc)) countries.push(...pc.map(x => this.normalizeCountryToIso(typeof x === 'string' ? x : x.iso_3166_1 || x.name)));
    }

    if (countries.length === 0 && imdbId) {
      try {
        const mediaType = item.mediaType || 'tv';
        const inflightKey = `${mediaType}:${imdbId}`;
        let p = this.cinemetaInFlight.get(inflightKey);
        if (!p) {
          p = cinemetaCatalog
            .fetchCinemetaMeta(mediaType, imdbId)
            .catch(() => null)
            .finally(() => {
              this.cinemetaInFlight.delete(inflightKey);
            });
          this.cinemetaInFlight.set(inflightKey, p);
        }
        const meta = await p;
        if (meta) {
          if (meta.country) {
            const mc = meta.country;
            if (Array.isArray(mc)) countries.push(...mc.map((x: any) => this.normalizeCountryToIso(String(x))));
            else if (typeof mc === 'string') countries.push(...mc.split(',').map(x => this.normalizeCountryToIso(x)));
          }
          if (meta.language && !language) language = meta.language;
        }
      } catch {}
    }

    if (countries.length === 0) {
      countries = ['XX'];
    }

    const res: CachedCountryMeta = {
      countries,
      language,
      updatedAt: now
    };

    if (imdbId) {
      this.cache[imdbId] = res;
      this.cacheDirty = true;
      if (!deferSave) {
        this.saveCache();
      }
    }

    return res;
  }

  async enrichBatch(items: NormalizedMediaStub[]): Promise<Array<NormalizedMediaStub & { resolvedCountries: string[]; resolvedLanguage?: string }>> {
    const results: Array<NormalizedMediaStub & { resolvedCountries: string[]; resolvedLanguage?: string }> = [];
    const batchSize = 10;
    for (let i = 0; i < items.length; i += batchSize) {
      const chunk = items.slice(i, i + batchSize);
      const enrichedChunk = await Promise.all(
        chunk.map(async item => {
          const meta = await this.resolveItemCountryMeta(item, true);
          return {
            ...item,
            resolvedCountries: meta.countries,
            resolvedLanguage: meta.language
          };
        })
      );
      results.push(...enrichedChunk);
    }
    this.saveCache();
    return results;
  }

  async filterAndRankRows(
    rowKey: string,
    items: NormalizedMediaStub[],
    settings: ContentRegionSettings,
    sessionShowAll: boolean = false
  ): Promise<{ items: NormalizedMediaStub[]; stats: { fetched: number; passed: number; hidden: number; unknown: number; hiddenSamples: Array<{ title: string; countries: string[] }> } }> {
    const fetched = items.length;
    if (sessionShowAll || !settings) {
      return {
        items,
        stats: { fetched, passed: fetched, hidden: 0, unknown: 0, hiddenSamples: [] }
      };
    }

    const enriched = await this.enrichBatch(items);
    const allowedSet = new Set(settings.allowedCountries.map(c => c.toUpperCase()));
    const allowedLangs = new Set(settings.allowedLanguages.map(l => l.toLowerCase()));

    const passedItems: NormalizedMediaStub[] = [];
    const unknownItems: NormalizedMediaStub[] = [];
    const hiddenSamples: Array<{ title: string; countries: string[] }> = [];

    let hiddenCount = 0;
    let unknownCount = 0;

    for (const item of enriched) {
      const countries = item.resolvedCountries || ['XX'];
      const isUnknown = countries.length === 1 && countries[0] === 'XX';
      if (isUnknown) unknownCount++;

      const matchesCountry = isUnknown ? true : countries.some(c => allowedSet.has(c));
      const matchesLang = !settings.languageFilterEnabled || !item.resolvedLanguage || allowedLangs.has(item.resolvedLanguage.toLowerCase());

      const passes = matchesCountry && matchesLang;

      if (settings.mode === 'only_these') {
        if (passes) {
          if (isUnknown) unknownItems.push(item);
          else passedItems.push(item);
        } else {
          hiddenCount++;
          if (hiddenSamples.length < 5) {
            hiddenSamples.push({ title: item.title, countries });
          }
        }
      } else {
        if (passes && !isUnknown) {
          passedItems.push(item);
        } else if (isUnknown) {
          unknownItems.push(item);
        } else {
          passedItems.push(item);
        }
      }
    }

    const finalItems = [...passedItems, ...unknownItems];
    const passed = finalItems.length;

    const stats = {
      fetched,
      passed,
      hidden: hiddenCount,
      unknown: unknownCount,
      hiddenSamples
    };

    this.debugStats[rowKey] = stats;
    return { items: finalItems, stats };
  }

  getDebugStats() {
    return this.debugStats;
  }

  async applyFilter(
    rowKey: string,
    items: NormalizedMediaStub[],
    sessionShowAll: boolean = false,
    settings?: ContentRegionSettings
  ): Promise<{ items: NormalizedMediaStub[]; stats: any }> {
    const activeSettings = settings || db.getSettings().contentRegions || DEFAULT_CONTENT_REGION_SETTINGS;
    return this.filterAndRankRows(rowKey, items, activeSettings, sessionShowAll);
  }

  async applyFilterWithTopUp(
    rowKey: string,
    initialItems: NormalizedMediaStub[],
    fetchMoreFn?: (page: number) => Promise<NormalizedMediaStub[]>,
    minItems: number = 10,
    maxPages: number = 5,
    sessionShowAll: boolean = false,
    settings?: ContentRegionSettings
  ): Promise<{ items: NormalizedMediaStub[]; stats: any }> {
    const activeSettings = settings || db.getSettings().contentRegions || DEFAULT_CONTENT_REGION_SETTINGS;
    let currentItems = [...initialItems];
    let page = 1;

    let filtered = await this.filterAndRankRows(rowKey, currentItems, activeSettings, sessionShowAll);

    while (
      !sessionShowAll &&
      activeSettings.mode === 'only_these' &&
      filtered.items.length < minItems &&
      fetchMoreFn &&
      page < maxPages
    ) {
      page++;
      try {
        const more = await fetchMoreFn(page);
        if (!more || more.length === 0) break;
        const existingIds = new Set(currentItems.map(i => i.id || i.imdbId));
        const newUnique = more.filter(i => !existingIds.has(i.id || i.imdbId));
        if (newUnique.length === 0) break;
        currentItems.push(...newUnique);
        filtered = await this.filterAndRankRows(rowKey, currentItems, activeSettings, sessionShowAll);
      } catch {
        break;
      }
    }

    return filtered;
  }
}

export const contentRegionFilter = new ContentRegionFilterService();

