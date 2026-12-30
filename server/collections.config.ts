import fs from 'fs';
import path from 'path';

export interface CollectionConfigItem {
  id: string;
  title: string;
  type: 'home' | 'ott' | 'brand' | 'category' | 'genre' | 'system';
  route: string;
  sidebarGroup?: 'Browse' | 'Catalogs' | 'Regions' | 'Studios & Platforms' | 'Library' | 'System';
  countryCode?: string;
  order: number;
  hidden?: boolean;
}

const LOCK_FILE_PATH = path.resolve(process.cwd(), 'server', 'collections.lock.json');
const CONFIG_FILE_PATH = path.resolve(process.cwd(), 'data', 'collections.config.json');

function loadLockItems(): CollectionConfigItem[] {
  try {
    if (fs.existsSync(LOCK_FILE_PATH)) {
      return JSON.parse(fs.readFileSync(LOCK_FILE_PATH, 'utf-8'));
    }
  } catch (err) {
    console.error('[CollectionsConfig] Failed to read lock file:', err);
  }
  return [];
}

class CollectionsConfigService {
  private items: CollectionConfigItem[] = [];

  constructor() {
    this.init();
  }

  private init() {
    try {
      if (fs.existsSync(CONFIG_FILE_PATH)) {
        this.items = JSON.parse(fs.readFileSync(CONFIG_FILE_PATH, 'utf-8'));
      }
    } catch {}

    if (!this.items || this.items.length === 0) {
      this.restoreFromLock();
    }
  }

  saveConfig() {
    try {
      const dir = path.dirname(CONFIG_FILE_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(this.items, null, 2), 'utf-8');
    } catch (err) {
      console.error('[CollectionsConfig] Failed to save config:', err);
    }
  }

  restoreFromLock(): CollectionConfigItem[] {
    const locked = loadLockItems();
    this.items = locked.map(item => ({ ...item }));
    this.saveConfig();
    return this.items;
  }

  getAllCollections(): CollectionConfigItem[] {
    if (!this.items || this.items.length === 0) {
      this.restoreFromLock();
    }
    return [...this.items].sort((a, b) => a.order - b.order);
  }

  getSidebarCollections(allowedCountries?: string[]): CollectionConfigItem[] {
    const allowedSet = allowedCountries && allowedCountries.length > 0
      ? new Set(allowedCountries.map(c => c.toUpperCase()))
      : null;

    return this.getAllCollections().filter(item => {
      if (item.hidden) return false;
      if (!item.sidebarGroup) return false;
      if (item.sidebarGroup === 'Regions' && item.countryCode && allowedSet) {
        if (!allowedSet.has(item.countryCode.toUpperCase())) {
          return false;
        }
      }
      return true;
    });
  }

  validateAgainstLock(): {
    checkedAt: string;
    totalRequired: number;
    passed: number;
    failed: number;
    allPassed: boolean;
    results: Array<{ id: string; title: string; route: string; status: 'PASS' | 'FAIL'; reason?: string }>;
  } {
    const locked = loadLockItems();
    const currentMap = new Map(this.items.map(i => [i.id, i]));
    
    const results = locked.map(req => {
      const existing = currentMap.get(req.id);
      if (!existing) {
        return {
          id: req.id,
          title: req.title,
          route: req.route,
          status: 'FAIL' as const,
          reason: `Missing collection id "${req.id}" in active config`
        };
      }
      return {
        id: req.id,
        title: req.title,
        route: req.route,
        status: 'PASS' as const
      };
    });

    const passed = results.filter(r => r.status === 'PASS').length;
    const failed = results.filter(r => r.status === 'FAIL').length;

    return {
      checkedAt: new Date().toISOString(),
      totalRequired: locked.length,
      passed,
      failed,
      allPassed: failed === 0,
      results
    };
  }
}

export const collectionsConfig = new CollectionsConfigService();
