export interface ParsedAssStyle {
  name: string;
  fontName: string;
  fontSize: number;
  primaryColorHex: string;
  outlineColorHex: string;
  outlineWidth: number;
  shadow: number;
  bold: boolean;
  italic: boolean;
  alignment: number;
}

export interface ParsedAssCue {
  startSec: number;
  endSec: number;
  layer: number;
  style: string;
  text: string;
  alignment?: number;
  bold?: boolean;
  italic?: boolean;
}

export interface ParsedAssScript {
  title: string;
  playResX: number;
  playResY: number;
  styles: ParsedAssStyle[];
  eventsCount: number;
  cues: ParsedAssCue[];
}

export function parseAssTimestamp(raw: string): number {
  const m = String(raw || '').trim().match(/^(\d+):(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/);
  if (!m) return 0;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const fracRaw = m[4];
  const frac = fracRaw.length === 1 ? Number(fracRaw) * 100 : fracRaw.length === 2 ? Number(fracRaw) * 10 : Number(fracRaw);
  return h * 3600 + min * 60 + s + frac / 1000;
}

export function assColorToHex(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/^&H/i, '').replace(/&$/, '');
  if (!/^[0-9a-f]{6,8}$/i.test(cleaned)) return '#ffffff';
  const padded = cleaned.length === 6 ? `00${cleaned}` : cleaned;
  // ASS colors are AABBGGRR
  const bb = padded.slice(2, 4);
  const gg = padded.slice(4, 6);
  const rr = padded.slice(6, 8);
  return `#${rr}${gg}${bb}`.toLowerCase();
}

export function parseAssScript(rawText: string, maxCues = 500): ParsedAssScript {
  const lines = String(rawText || '').split(/\r?\n/);
  let section = '';
  let title = '';
  let playResX = 0;
  let playResY = 0;
  const styles: ParsedAssStyle[] = [];
  let styleFields: string[] = [];
  let eventFields: string[] = [];
  let eventsCount = 0;
  const cues: ParsedAssCue[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim().toLowerCase();
      continue;
    }

    if (section === 'script info') {
      const colon = line.indexOf(':');
      if (colon > 0) {
        const key = line.slice(0, colon).trim().toLowerCase();
        const val = line.slice(colon + 1).trim();
        if (key === 'title') title = val;
        else if (key === 'playresx') playResX = parseInt(val, 10) || 0;
        else if (key === 'playresy') playResY = parseInt(val, 10) || 0;
      }
      continue;
    }

    if (section === 'v4+ styles' || section === 'v4 styles') {
      if (line.toLowerCase().startsWith('format:')) {
        styleFields = line.slice(7).split(',').map(f => f.trim().toLowerCase());
        continue;
      }
      if (line.toLowerCase().startsWith('style:')) {
        const cols = line.slice(6).split(',').map(c => c.trim());
        const field = (name: string, fallback = '') => {
          const idx = styleFields.indexOf(name);
          return idx >= 0 && cols[idx] !== undefined ? cols[idx] : fallback;
        };
        styles.push({
          name: field('name', 'Default'),
          fontName: field('fontname', 'sans-serif'),
          fontSize: parseFloat(field('fontsize', '20')) || 20,
          primaryColorHex: assColorToHex(field('primarycolour', '&H00FFFFFF')),
          outlineColorHex: assColorToHex(field('outlinecolour', '&H00000000')),
          outlineWidth: parseFloat(field('outline', '2')) || 0,
          shadow: parseFloat(field('shadow', '0')) || 0,
          bold: Number(field('bold', '0')) !== 0,
          italic: Number(field('italic', '0')) !== 0,
          alignment: parseInt(field('alignment', '2'), 10) || 2
        });
      }
      continue;
    }

    if (section === 'events') {
      if (line.toLowerCase().startsWith('format:')) {
        eventFields = line.slice(7).split(',').map(f => f.trim().toLowerCase());
        continue;
      }
      if (line.toLowerCase().startsWith('dialogue:')) {
        eventsCount += 1;
        if (cues.length >= maxCues) continue;
        const body = line.slice(9).trimStart();
        const colsCount = eventFields.length > 0 ? eventFields.length : 10;
        const parts: string[] = [];
        let cursor = 0;
        for (let i = 0; i < colsCount - 1; i++) {
          const comma = body.indexOf(',', cursor);
          if (comma < 0) break;
          parts.push(body.slice(cursor, comma).trim());
          cursor = comma + 1;
        }
        parts.push(body.slice(cursor));
        const getField = (name: string, fallbackIdx: number) => {
          const idx = eventFields.length > 0 ? eventFields.indexOf(name) : fallbackIdx;
          return idx >= 0 && parts[idx] !== undefined ? parts[idx] : '';
        };
        const rawDialogue = getField('text', 9);
        const alignMatch = rawDialogue.match(/\\an([1-9])/);
        const boldMatch = rawDialogue.match(/\\b([01])/);
        const italicMatch = rawDialogue.match(/\\i([01])/);
        const cleanText = rawDialogue
          .replace(/\{[^}]*\}/g, '')
          .replace(/\\N/g, '\n')
          .replace(/\\n/g, '\n')
          .replace(/\\h/g, ' ')
          .trim();
        if (!cleanText) continue;
        cues.push({
          startSec: parseAssTimestamp(getField('start', 1)),
          endSec: parseAssTimestamp(getField('end', 2)),
          layer: parseInt(getField('layer', 0), 10) || 0,
          style: getField('style', 3) || 'Default',
          text: cleanText,
          ...(alignMatch ? { alignment: Number(alignMatch[1]) } : {}),
          ...(boldMatch ? { bold: boldMatch[1] === '1' } : {}),
          ...(italicMatch ? { italic: italicMatch[1] === '1' } : {})
        });
      }
    }
  }

  return { title, playResX, playResY, styles, eventsCount, cues };
}

export interface ParsedNzbSegment {
  number: number;
  bytes: number;
  messageId: string;
}

export interface ParsedNzbFile {
  subject: string;
  poster: string;
  groups: string[];
  totalBytes: number;
  segments: ParsedNzbSegment[];
}

export interface ParsedNzb {
  fileCount: number;
  totalBytes: number;
  files: ParsedNzbFile[];
}

function unescapeXml(str: string): string {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function parseNzbXml(xmlText: string): ParsedNzb {
  const src = String(xmlText || '');
  const files: ParsedNzbFile[] = [];
  const fileRegex = /<file\b([^>]*)>([\s\S]*?)<\/file>/gi;
  let fileMatch: RegExpExecArray | null;

  while ((fileMatch = fileRegex.exec(src)) !== null) {
    const attrs = fileMatch[1] || '';
    const body = fileMatch[2] || '';
    const subjectMatch = attrs.match(/subject="([^"]*)"/i);
    const posterMatch = attrs.match(/poster="([^"]*)"/i);

    const groups: string[] = [];
    const groupRegex = /<group>([\s\S]*?)<\/group>/gi;
    let gm: RegExpExecArray | null;
    while ((gm = groupRegex.exec(body)) !== null) {
      const g = unescapeXml(gm[1]).trim();
      if (g) groups.push(g);
    }

    const segments: ParsedNzbSegment[] = [];
    const segRegex = /<segment\b([^>]*)>([\s\S]*?)<\/segment>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = segRegex.exec(body)) !== null) {
      const sAttrs = sm[1] || '';
      const bytesMatch = sAttrs.match(/bytes="(\d+)"/i);
      const numMatch = sAttrs.match(/number="(\d+)"/i);
      const msgId = unescapeXml(sm[2]).trim().replace(/^<|>$/g, '');
      if (!msgId) continue;
      segments.push({
        number: numMatch ? parseInt(numMatch[1], 10) : segments.length + 1,
        bytes: bytesMatch ? parseInt(bytesMatch[1], 10) : 0,
        messageId: `<${msgId}>`
      });
    }

    segments.sort((a, b) => a.number - b.number);
    const totalBytes = segments.reduce((sum, s) => sum + s.bytes, 0);
    files.push({
      subject: unescapeXml(subjectMatch?.[1] || 'Untitled'),
      poster: unescapeXml(posterMatch?.[1] || ''),
      groups,
      totalBytes,
      segments
    });
  }

  return {
    fileCount: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.totalBytes, 0),
    files
  };
}

export function formatTransferBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatTransferSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 KB/s';
  return `${formatTransferBytes(bytesPerSec)}/s`;
}

export function formatBluRayDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function selectMainFeaturePlaylist<T extends { playlist: string; durationSec: number }>(
  playlists: T[]
): T | null {
  if (!Array.isArray(playlists) || playlists.length === 0) return null;
  const sorted = [...playlists].sort((a, b) => b.durationSec - a.durationSec);
  return sorted[0] || null;
}

export function validateNntpConfig(cfg: {
  host: string;
  port: number;
  ssl: boolean;
}): { ok: boolean; error?: string } {
  const host = String(cfg.host || '').trim();
  if (!host || /\s/.test(host) || host.includes('://')) {
    return { ok: false, error: 'Enter a valid NNTP hostname (without protocol).' };
  }
  if (!Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65535) {
    return { ok: false, error: 'Port must be between 1 and 65535 (563 for TLS, 119 for plain).' };
  }
  return { ok: true };
}
