import { GoogleGenAI } from '@google/genai';

const BLOCKED_WIKI_DOMAINS = [
  'wikipedia.org',
  'wikiquote.org',
  'wikimedia.org',
  'wikidata.org',
  'wiktionary.org',
  'wikinews.org',
  'wikibooks.org',
  'wikiversity.org',
  'wikivoyage.org',
  'wikisource.org'
];

export function isBlockedWikiUrlOrDomain(input?: string): boolean {
  if (!input) return false;
  const raw = input.trim().toLowerCase();
  if (!raw) return false;
  if (
    raw.includes('wikipedia.org') ||
    raw.includes('wikiquote.org') ||
    raw.includes('wikimedia.org') ||
    raw.includes('wikidata.org')
  ) {
    return true;
  }
  let host = raw;
  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    host = raw.replace(/^https?:\/\/(?:www\.)?/i, '').split('/')[0].toLowerCase();
  }
  return BLOCKED_WIKI_DOMAINS.some(d => host === d || host.endsWith(`.${d}`));
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return cachedClient;
}

