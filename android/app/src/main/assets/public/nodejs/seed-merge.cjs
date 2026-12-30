'use strict';

function isMeaningfullyEmpty(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}

function mergeOAuthOverrides(existingOAuth, seedOAuth) {
  const base = existingOAuth && typeof existingOAuth === 'object' && !Array.isArray(existingOAuth) ? existingOAuth : {};
  const seed = seedOAuth && typeof seedOAuth === 'object' && !Array.isArray(seedOAuth) ? seedOAuth : {};
  const out = {};
  const services = new Set([...Object.keys(seed), ...Object.keys(base)]);
  let changed = false;

  for (const svc of services) {
    const eSvc = base[svc] && typeof base[svc] === 'object' && !Array.isArray(base[svc]) ? base[svc] : {};
    const sSvc = seed[svc] && typeof seed[svc] === 'object' && !Array.isArray(seed[svc]) ? seed[svc] : {};
    const mergedSvc = { ...eSvc };
    for (const [k, v] of Object.entries(sSvc)) {
      if (isMeaningfullyEmpty(mergedSvc[k]) && !isMeaningfullyEmpty(v)) {
        mergedSvc[k] = v;
        changed = true;
      }
    }
    if (Object.keys(mergedSvc).length > 0) {
      out[svc] = mergedSvc;
    }
  }

  return { merged: out, changed };
}

function unionByKey(existingArr, seedArr, keyFn) {
  const out = [];
  const seen = new Set();
  const existingList = Array.isArray(existingArr) ? existingArr : [];
  const seedList = Array.isArray(seedArr) ? seedArr : [];
  let added = 0;

  for (const item of existingList) {
    if (!item || typeof item !== 'object') continue;
    const keys = keyFn(item).filter(Boolean);
    for (const k of keys) seen.add(k);
    out.push(item);
  }

  for (const item of seedList) {
    if (!item || typeof item !== 'object') continue;
    const keys = keyFn(item).filter(Boolean);
    if (keys.length === 0 || keys.some(k => seen.has(k))) continue;
    for (const k of keys) seen.add(k);
    out.push(item);
    added++;
  }

  return { merged: out, added };
}

function mergeMissingObjectKeys(existingObj, seedObj) {
  const out =
    existingObj && typeof existingObj === 'object' && !Array.isArray(existingObj)
      ? { ...existingObj }
      : {};
  const seed =
    seedObj && typeof seedObj === 'object' && !Array.isArray(seedObj) ? seedObj : {};
  let added = 0;
  for (const [k, v] of Object.entries(seed)) {
    if (!(k in out) || isMeaningfullyEmpty(out[k])) {
      if (!isMeaningfullyEmpty(v)) {
        out[k] = v;
        added++;
      }
    }
  }
  return { merged: out, added };
}

/**
 * Non-destructively merges a newly bundled seed local_db.json into an existing on-device DB.
 * Runs once per unique seedStamp so APK upgrades transfer new posterUrlPattern, addons, keys,
 * OAuth configs, and layouts without overwriting future edits the user makes on-device.
 */
function mergeLocalDbWithSeed(existingRaw, seedRaw, seedStamp) {
  const existing = existingRaw && typeof existingRaw === 'object' ? { ...existingRaw } : {};
  const seed = seedRaw && typeof seedRaw === 'object' ? seedRaw : {};

  if (seedStamp && existing.__seedStamp === seedStamp) {
    return { changed: false, db: existing, summary: { skipped: true } };
  }

  let settingsFilled = 0;
  const existingSettings =
    existing.settings && typeof existing.settings === 'object' && !Array.isArray(existing.settings)
      ? { ...existing.settings }
      : {};
  const seedSettings =
    seed.settings && typeof seed.settings === 'object' && !Array.isArray(seed.settings)
      ? seed.settings
      : {};

  for (const [key, seedVal] of Object.entries(seedSettings)) {
    if (key === 'oauthOverrides') continue;
    if (isMeaningfullyEmpty(existingSettings[key]) && !isMeaningfullyEmpty(seedVal)) {
      existingSettings[key] = seedVal;
      settingsFilled++;
    }
  }

  const oauthMerge = mergeOAuthOverrides(existingSettings.oauthOverrides, seedSettings.oauthOverrides);
  if (Object.keys(oauthMerge.merged).length > 0) {
    existingSettings.oauthOverrides = oauthMerge.merged;
    if (oauthMerge.changed) settingsFilled++;
  }

  const addonsMerge = unionByKey(existing.installedAddons, seed.installedAddons, a => [
    a.id ? `id:${String(a.id).trim().toLowerCase()}` : '',
    a.manifestUrl ? `url:${String(a.manifestUrl).trim().toLowerCase()}` : '',
  ]);

  const profilesMerge = unionByKey(existing.profiles, seed.profiles, p => [
    p.id ? `id:${String(p.id)}` : '',
  ]);
  const trackingMerge = unionByKey(existing.tracking, seed.tracking, t => [
    t.mediaId ? `mid:${String(t.mediaId)}` : '',
    t.id ? `id:${String(t.id)}` : '',
  ]);
  const cwMerge = unionByKey(existing.continueWatching, seed.continueWatching, c => [
    c.mediaId ? `mid:${String(c.mediaId)}` : '',
    c.id ? `id:${String(c.id)}` : '',
  ]);
  const historyMerge = unionByKey(existing.watchHistory, seed.watchHistory, h => [
    h.id ? `id:${String(h.id)}` : '',
    h.mediaId && (h.watchedAt || h.timestamp) ? `hist:${h.mediaId}:${h.watchedAt || h.timestamp}` : '',
  ]);
  const listsMerge = unionByKey(existing.lists, seed.lists, l => [
    l.id ? `id:${String(l.id)}` : '',
  ]);
  const manualRowsMerge = unionByKey(existing.manualHomeRows, seed.manualHomeRows, r => [
    r.id ? `id:${String(r.id)}` : '',
  ]);
  const idMappingsInput = Array.isArray(existing.idMappings)
    ? existing.idMappings
    : existing.idMappings && typeof existing.idMappings === 'object'
    ? Object.values(existing.idMappings)
    : [];
  const seedIdMappingsInput = Array.isArray(seed.idMappings)
    ? seed.idMappings
    : seed.idMappings && typeof seed.idMappings === 'object'
    ? Object.values(seed.idMappings)
    : [];
  const idMappingsMerge = unionByKey(idMappingsInput, seedIdMappingsInput, m => [
    m.internalId ? `in:${String(m.internalId)}` : '',
    m.tmdbId ? `tmdb:${String(m.mediaType || '')}:${String(m.tmdbId)}` : '',
    m.imdbId ? `imdb:${String(m.imdbId)}` : '',
  ]);

  const pageLayoutsMerge = mergeMissingObjectKeys(existing.pageLayouts, seed.pageLayouts);
  const brandListsMerge = mergeMissingObjectKeys(existing.brandListsConfig, seed.brandListsConfig);
  const editorialMerge = mergeMissingObjectKeys(existing.editorialCodes, seed.editorialCodes);
  const permanentQuotesMerge = mergeMissingObjectKeys(existing.permanentQuotes, seed.permanentQuotes);
  const quoteSelectionsMerge = mergeMissingObjectKeys(existing.quoteSelections, seed.quoteSelections);

  const merged = {
    ...existing,
    settings: existingSettings,
    installedAddons: addonsMerge.merged,
    profiles: profilesMerge.merged,
    currentProfileId: existing.currentProfileId || seed.currentProfileId || 'profile-pineapple',
    tracking: trackingMerge.merged,
    continueWatching: cwMerge.merged,
    watchHistory: historyMerge.merged,
    lists: listsMerge.merged,
    manualHomeRows: manualRowsMerge.merged,
    idMappings: idMappingsMerge.merged,
    pageLayouts: pageLayoutsMerge.merged,
    brandListsConfig: brandListsMerge.merged,
    editorialCodes: editorialMerge.merged,
    permanentQuotes: permanentQuotesMerge.merged,
    quoteSelections: quoteSelectionsMerge.merged,
    ownerVault: existing.ownerVault || seed.ownerVault || null,
    sessions:
      existing.sessions && typeof existing.sessions === 'object' && !Array.isArray(existing.sessions)
        ? existing.sessions
        : {},
    __seedStamp: seedStamp || existing.__seedStamp || '',
  };

  return {
    changed: true,
    db: merged,
    summary: {
      skipped: false,
      settingsFilled,
      addonsAdded: addonsMerge.added,
      totalAddons: addonsMerge.merged.length,
      trackingAdded: trackingMerge.added,
      cwAdded: cwMerge.added,
      layoutsAdded: pageLayoutsMerge.added,
    },
  };
}

module.exports = {
  isMeaningfullyEmpty,
  mergeLocalDbWithSeed,
};
