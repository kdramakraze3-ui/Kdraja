import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Globe, ShieldCheck, RotateCcw, Check, Sparkles, Sliders, Bug, Plus } from 'lucide-react';
import { api } from '../../services/api.js';
import { getPermanentSettingsSnapshot, savePermanentSettingsPatch } from '../../services/settingsPersistence.js';

interface ContentRegionSettings {
  allowedCountries: string[];
  languageFilterEnabled: boolean;
  allowedLanguages: string[];
  mode: 'only_these' | 'prefer_these';
  showCountryBadge: boolean;
}

const REGION_DISPLAY_NAMES =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

const LANGUAGE_DISPLAY_NAMES =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'language' })
    : null;

const COMMON_REGION_CODES = [
  'IN', 'US', 'GB', 'JP', 'KR', 'CN', 'TW', 'TH', 'HK', 'FR', 'DE', 'CA', 'AU', 'ES', 'IT', 'BR', 'MX', 'SE'
];

const COMMON_LANGUAGE_CODES = [
  'hi', 'en', 'ja', 'zh', 'th', 'ko', 'mr', 'ta', 'te', 'ml', 'kn', 'bn', 'pa', 'fr', 'de', 'es', 'it', 'pt', 'tr', 'ar'
];

function formatRegionLabel(code: string): string {
  const upper = code.trim().toUpperCase();
  try {
    const resolved = REGION_DISPLAY_NAMES?.of(upper);
    if (resolved && resolved !== upper) return `${resolved} (${upper})`;
  } catch {}
  return upper;
}

function formatLanguageName(codeOrName: string): string {
  const clean = codeOrName.trim();
  if (!clean) return '';
  if (/^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(clean)) {
    try {
      const resolved = LANGUAGE_DISPLAY_NAMES?.of(clean.toLowerCase());
      if (resolved && resolved.toLowerCase() !== 'root') {
        return resolved.charAt(0).toUpperCase() + resolved.slice(1);
      }
    } catch {}
  }
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export const ContentRegionsPanel: React.FC = () => {
  const [settings, setSettings] = useState<ContentRegionSettings>({
    allowedCountries: ['IN', 'US', 'GB', 'JP', 'CN', 'TW', 'TH', 'KR', 'HK'],
    languageFilterEnabled: false,
    allowedLanguages: [],
    mode: 'only_these',
    showCountryBadge: false
  });
  const [customCountryInput, setCustomCountryInput] = useState('');
  const [customLanguageInput, setCustomLanguageInput] = useState('');
  const [debugStats, setDebugStats] = useState<Record<string, any>>({});
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const displayedRegionCodes = useMemo(() => {
    return Array.from(new Set([...COMMON_REGION_CODES, ...settings.allowedCountries.map(c => c.toUpperCase())]));
  }, [settings.allowedCountries]);

  const displayedLanguages = useMemo(() => {
    const base = COMMON_LANGUAGE_CODES.map(code => formatLanguageName(code)).filter(Boolean);
    return Array.from(new Set([...base, ...settings.allowedLanguages]));
  }, [settings.allowedLanguages]);

  const loadData = useCallback(async () => {
    const cached = getPermanentSettingsSnapshot().contentRegions;
    if (cached) {
      setSettings(cached);
    }
    try {
      const s = await api.getSettings();
      if (s && (s as any).contentRegions) {
        setSettings((s as any).contentRegions);
        savePermanentSettingsPatch({ contentRegions: (s as any).contentRegions });
      }
      const stats = await api.getContentRegionStats().catch(() => ({}));
      setDebugStats(stats);
    } catch (err) {
      console.error('Failed to load content region settings:', err);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const saveSettings = async (newSettings: ContentRegionSettings) => {
    setSettings(newSettings);
    savePermanentSettingsPatch({ contentRegions: newSettings });
    setIsSaving(true);
    setSaveMessage(null);
    try {
      await api.updateSettings({ contentRegions: newSettings });
      setSaveMessage('Content region settings saved successfully.');
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err: any) {
      setSaveMessage(`Error: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const toggleCountry = (code: string) => {
    const current = new Set(settings.allowedCountries);
    if (current.has(code)) {
      if (current.size === 1) return; // Keep at least one
      current.delete(code);
    } else {
      current.add(code);
    }
    void saveSettings({ ...settings, allowedCountries: Array.from(current) });
  };

  const toggleLanguage = (lang: string) => {
    const current = new Set(settings.allowedLanguages);
    if (current.has(lang)) {
      current.delete(lang);
    } else {
      current.add(lang);
    }
    void saveSettings({ ...settings, allowedLanguages: Array.from(current) });
  };

  const handleAddCustomCountry = (e: React.FormEvent) => {
    e.preventDefault();
    const code = customCountryInput.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) return;
    setCustomCountryInput('');
    if (!settings.allowedCountries.includes(code)) {
      void saveSettings({ ...settings, allowedCountries: [...settings.allowedCountries, code] });
    }
  };

  const handleAddCustomLanguage = (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = formatLanguageName(customLanguageInput);
    if (!formatted) return;
    setCustomLanguageInput('');
    if (!settings.allowedLanguages.includes(formatted)) {
      void saveSettings({ ...settings, allowedLanguages: [...settings.allowedLanguages, formatted] });
    }
  };

  const applyPreset = (preset: 'indian_us_asia' | 'anime' | 'everything') => {
    let allowedCountries: string[];
    let allowedLanguages: string[];
    let langEnabled = settings.languageFilterEnabled;

    if (preset === 'indian_us_asia') {
      allowedCountries = ['IN', 'US', 'GB', 'JP', 'KR', 'CN', 'TW', 'TH', 'HK'];
      allowedLanguages = ['hi', 'en', 'ja', 'zh', 'th', 'ko', 'mr', 'ta', 'te'].map(formatLanguageName);
    } else if (preset === 'anime') {
      allowedCountries = ['JP'];
      allowedLanguages = ['ja', 'en'].map(formatLanguageName);
      langEnabled = true;
    } else {
      allowedCountries = displayedRegionCodes;
      allowedLanguages = displayedLanguages;
    }

    void saveSettings({
      ...settings,
      allowedCountries,
      allowedLanguages,
      languageFilterEnabled: langEnabled
    });
  };

  const resetDefaults = () => {
    void saveSettings({
      allowedCountries: ['IN', 'US', 'GB', 'JP', 'CN', 'TW', 'TH', 'KR', 'HK'],
      languageFilterEnabled: false,
      allowedLanguages: [],
      mode: 'only_these',
      showCountryBadge: false
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Description */}
      <div className="p-5 rounded-2xl bg-[#08140e] border border-emerald-500/20 flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 text-amber-400 border border-amber-400/30 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold font-display text-white">
              Content Region &amp; Origin Filter
            </h2>
            <p className="text-xs text-zinc-400">
              Limit what appears based on where titles were made (origin country &amp; language), not where they stream. Applies across OTT hubs, brand pages, categories, and search.
            </p>
          </div>
        </div>

        {saveMessage && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-300">
            {saveMessage}
          </div>
        )}
      </div>

      {/* Presets & Mode */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Presets Card */}
        <div className="p-5 rounded-2xl bg-[#131510] border border-white/10 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Quick Presets</span>
            </div>
            <button
              type="button"
              onClick={resetDefaults}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => applyPreset('indian_us_asia')}
              className="p-3 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 text-left flex flex-col gap-1 transition-all cursor-pointer"
            >
              <span className="text-xs font-bold text-white">Indian + US + Asia</span>
              <span className="text-[10px] text-zinc-400">IN, US, GB, JP, KR, CN</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset('anime')}
              className="p-3 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 text-left flex flex-col gap-1 transition-all cursor-pointer"
            >
              <span className="text-xs font-bold text-amber-300">Anime Only</span>
              <span className="text-[10px] text-zinc-400">Japan origin + JP audio</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset('everything')}
              className="p-3 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 text-left flex flex-col gap-1 transition-all cursor-pointer"
            >
              <span className="text-xs font-bold text-zinc-200">Everything</span>
              <span className="text-[10px] text-zinc-400">All allowed regions</span>
            </button>
          </div>
        </div>

        {/* Mode Switch Card */}
        <div className="p-5 rounded-2xl bg-[#131510] border border-white/10 flex flex-col gap-4">
          <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
            <Sliders className="w-4 h-4 text-emerald-400" />
            <span>Filtering Mode</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void saveSettings({ ...settings, mode: 'only_these' })}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                settings.mode === 'only_these'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
                  : 'bg-black/40 border-white/10 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className="text-xs font-bold">Only These Regions</span>
              <span className="text-[10px] text-zinc-400">Hide titles from unselected countries</span>
            </button>
            <button
              type="button"
              onClick={() => void saveSettings({ ...settings, mode: 'prefer_these' })}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                settings.mode === 'prefer_these'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
                  : 'bg-black/40 border-white/10 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className="text-xs font-bold">Prefer These Regions</span>
              <span className="text-[10px] text-zinc-400">Show all, but rank allowed countries first</span>
            </button>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-white/10">
            <span className="text-xs text-zinc-300">Show tiny country code badges on cards</span>
            <button
              type="button"
              onClick={() => void saveSettings({ ...settings, showCountryBadge: !settings.showCountryBadge })}
              className={`w-10 h-6 rounded-full transition-colors p-1 cursor-pointer ${
                settings.showCountryBadge ? 'bg-emerald-500' : 'bg-zinc-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.showCountryBadge ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Allowed Countries Selection */}
      <div className="p-5 rounded-2xl bg-[#131510] border border-white/10 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>Allowed Origin Countries ({settings.allowedCountries.length} selected)</span>
          </div>
          <span className="text-[11px] font-mono text-zinc-500">ISO 3166-1 alpha-2</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
          {displayedRegionCodes.map(code => {
            const isSelected = settings.allowedCountries.includes(code);
            return (
              <button
                key={code}
                type="button"
                onClick={() => toggleCountry(code)}
                className={`p-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-white'
                    : 'bg-black/40 border-white/10 text-zinc-400 hover:border-white/20'
                }`}
              >
                <span className="truncate">{formatRegionLabel(code)}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[var(--accent-pineapple)] shrink-0" />}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAddCustomCountry} className="flex items-center gap-2 pt-2 border-t border-white/10">
          <input
            type="text"
            value={customCountryInput}
            onChange={e => setCustomCountryInput(e.target.value.toUpperCase().slice(0, 2))}
            placeholder="Add ISO country code (e.g. NO, PL, AR)"
            className="flex-1 max-w-xs px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)] font-mono"
          />
          <button
            type="submit"
            disabled={customCountryInput.trim().length !== 2}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Region</span>
          </button>
        </form>
      </div>

      {/* Language Filter */}
      <div className="p-5 rounded-2xl bg-[#131510] border border-white/10 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
            <Globe className="w-4 h-4 text-emerald-400" />
            <span>Optional Language Filter</span>
          </div>
          <button
            type="button"
            onClick={() => void saveSettings({ ...settings, languageFilterEnabled: !settings.languageFilterEnabled })}
            className={`w-10 h-6 rounded-full transition-colors p-1 cursor-pointer ${
              settings.languageFilterEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full bg-white transition-transform ${
                settings.languageFilterEnabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {settings.languageFilterEnabled && (
          <div className="flex flex-col gap-3 pt-2 border-t border-white/10">
            <span className="text-xs text-zinc-400">
              Allowed original languages ({settings.allowedLanguages.length} active):
            </span>
            <div className="flex flex-wrap gap-2">
              {displayedLanguages.map(lang => {
                const isSelected = settings.allowedLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLanguage(lang)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-amber-400/20 border-amber-400/40 text-amber-300'
                        : 'bg-black/40 border-white/10 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleAddCustomLanguage} className="flex items-center gap-2 pt-2 border-t border-white/10">
              <input
                type="text"
                value={customLanguageInput}
                onChange={e => setCustomLanguageInput(e.target.value)}
                placeholder="Add any language or ISO code (e.g. sv, pl, Russian)"
                className="flex-1 max-w-xs px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
              />
              <button
                type="submit"
                disabled={!customLanguageInput.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Language</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Debug Metrics */}
      <div className="p-5 rounded-2xl bg-[#131510] border border-white/10 flex flex-col gap-4">
        <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
          <Bug className="w-4 h-4 text-amber-400" />
          <span>Region Filter Metrics &amp; Debug Inspector</span>
        </div>

        {Object.keys(debugStats).length === 0 ? (
          <div className="p-4 rounded-xl bg-black/40 border border-white/5 text-xs text-zinc-500 font-mono">
            No active filtering stats recorded yet. Browse OTT hubs, brand pages, or search to populate metrics.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.entries(debugStats).map(([key, stat]: [string, any]) => (
              <div key={key} className="p-3.5 rounded-xl bg-black/45 border border-white/10 flex flex-col gap-2 font-mono text-xs">
                <div className="flex items-center justify-between text-white font-bold">
                  <span className="truncate">{key}</span>
                  <span className="text-emerald-400">{stat.passed} / {stat.fetched} passed</span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                  <span>Hidden: <strong className="text-amber-400">{stat.hidden}</strong></span>
                  <span>Unknown: <strong className="text-amber-300">{stat.unknown}</strong></span>
                </div>
                {stat.hiddenSamples && stat.hiddenSamples.length > 0 && (
                  <div className="text-[10px] text-zinc-500 pt-1 border-t border-white/5">
                    <span className="text-zinc-400 block mb-0.5">Hidden samples:</span>
                    {stat.hiddenSamples.map((s: any, i: number) => (
                      <div key={i} className="truncate">
                        • {s.title} ({s.countries.join(', ')})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
