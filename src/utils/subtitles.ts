/**
 * Pineapple Plus - Subtitle Normalizer & WebVTT Converter
 *
 * Converts external SubRip (.srt) subtitles to standard WebVTT format,
 * fixes character encoding quirks, normalizes timestamp delimiters,
 * strips problematic HTML tags, and supports real-time subtitle sync offset.
 */

export interface SubtitleCue {
  id?: string;
  startTime: number; // in seconds
  endTime: number; // in seconds
  text: string;
}

/**
 * Converts timestamp string (00:01:23,456 or 00:01:23.456) into seconds
 */
export function parseTimestampToSeconds(timestamp: string): number {
  if (!timestamp) return 0;
  const parts = timestamp.trim().replace(',', '.').split(':');
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]) || 0;
    const minutes = parseFloat(parts[1]) || 0;
    const seconds = parseFloat(parts[2]) || 0;
    return hours * 3600 + minutes * 60 + seconds;
  } else if (parts.length === 2) {
    const minutes = parseFloat(parts[0]) || 0;
    const seconds = parseFloat(parts[1]) || 0;
    return minutes * 60 + seconds;
  }
  return parseFloat(timestamp) || 0;
}

/**
 * Formats seconds into WebVTT timestamp string (HH:MM:SS.mmm)
 */
export function formatSecondsToVtt(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = Math.floor(safe % 60);
  const millis = Math.floor((safe % 1) * 1000);

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const mmm = String(millis).padStart(3, '0');

  return `${hh}:${mm}:${ss}.${mmm}`;
}

/**
 * Converts raw SRT text to standards-compliant WebVTT text.
 * Applies an optional offset (in seconds) to shift subtitles forward or backward.
 */
export function convertSrtToVtt(srtText: string, offsetSeconds: number = 0): string {
  if (!srtText || typeof srtText !== 'string') {
    return 'WEBVTT\n\n';
  }

  // Normalize line endings
  const normalized = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

  // If already WebVTT and no offset is needed, return normalized
  if (normalized.startsWith('WEBVTT') && offsetSeconds === 0) {
    return normalized;
  }

  // Parse blocks
  const blocks = normalized.split(/\n\s*\n/);
  const vttBlocks: string[] = ['WEBVTT\n\nNOTE Converted and calibrated for Pineapple Plus Web Player\n'];

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    // Find the timestamp line (e.g. "00:00:20,000 --> 00:00:24,400")
    let timestampLineIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('-->')) {
        timestampLineIndex = i;
        break;
      }
    }

    if (timestampLineIndex === -1) continue;

    const timeLine = lines[timestampLineIndex];
    const match = timeLine.match(
      /(\d{1,2}:\d{2}:\d{2}(?:[,\.]\d{1,3})?|\d{2}:\d{2}(?:[,\.]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}:\d{2}(?:[,\.]\d{1,3})?|\d{2}:\d{2}(?:[,\.]\d{1,3})?)/
    );
    if (!match) continue;

    const startSec = parseTimestampToSeconds(match[1]) + offsetSeconds;
    const endSec = parseTimestampToSeconds(match[2]) + offsetSeconds;

    // Ignore cues that end before time zero
    if (endSec <= 0) continue;

    const vttStart = formatSecondsToVtt(Math.max(0, startSec));
    const vttEnd = formatSecondsToVtt(Math.max(0, endSec));

    // Remaining lines are subtitle text
    const textLines = lines.slice(timestampLineIndex + 1);
    if (textLines.length === 0) continue;

    // Clean text lines: remove font color tags or invalid markup while keeping <i> and <b>
    const cleanText = textLines
      .join('\n')
      .replace(/<font[^>]*>/gi, '')
      .replace(/<\/font>/gi, '')
      .replace(/\{[^}]+\}/g, ''); // strip ASS/SSA style tags like {\an8}

    vttBlocks.push(`${vttStart} --> ${vttEnd}\n${cleanText}\n`);
  }

  return vttBlocks.join('\n');
}

/**
 * Creates an in-memory Object URL Blob from subtitle text (either SRT or VTT).
 * Enables direct loading into `<track src={blobUrl}>` without CORS errors.
 */
export function createSubtitleBlobUrl(content: string, offsetSeconds: number = 0): string {
  const vtt = convertSrtToVtt(content, offsetSeconds);
  const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
  return URL.createObjectURL(blob);
}

/**
 * Parses RFC 8216 `X-TIMESTAMP-MAP=MPEGTS:<90kHz>,LOCAL:<VTT timestamp>` header offset
 * into seconds relative to `videoPtsOriginSec` (defaults to 0).
 */
export function parseXTimestampMapOffset(rawText: string, videoPtsOriginSec = 0): number {
  if (!rawText) return 0;
  const lineMatch = rawText.match(/^X-TIMESTAMP-MAP=([^\r\n]+)/im);
  if (!lineMatch) return 0;
  const header = lineMatch[1];
  const mpegtsMatch = header.match(/MPEGTS:(\d+)/i);
  const localMatch = header.match(/LOCAL:((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)/i);
  if (!mpegtsMatch && !localMatch) return 0;

  const mpegtsSec = mpegtsMatch ? (parseInt(mpegtsMatch[1], 10) || 0) / 90000 : 0;
  const localSec = localMatch ? parseTimestampToSeconds(localMatch[1]) : 0;
  const ptsOrigin = Number.isFinite(videoPtsOriginSec) && videoPtsOriginSec > 0 ? videoPtsOriginSec : 0;
  const delta = mpegtsSec - localSec - ptsOrigin;
  return Number.isFinite(delta) ? delta : 0;
}

const decodeVttEntities = (s: string) =>
  s
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');

/**
 * Parses WebVTT (or SRT) text into normalized cue objects, automatically applying any
 * `X-TIMESTAMP-MAP` PTS shift and cleaning HTML/ASS inline styling tags.
 */
export function parseWebVttCues(
  rawText: string,
  options?: { videoPtsOriginSec?: number }
): Array<{ start: number; end: number; text: string }> {
  if (!rawText || typeof rawText !== 'string') return [];
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const mapOffset = parseXTimestampMapOffset(normalized, options?.videoPtsOriginSec ?? 0);
  const lines = normalized.split('\n');
  const cues: Array<{ start: number; end: number; text: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.includes('-->')) continue;
    const m = line.match(
      /((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})/
    );
    if (!m) continue;
    const rawStart = parseTimestampToSeconds(m[1]) + mapOffset;
    const rawEnd = parseTimestampToSeconds(m[2]) + mapOffset;
    i++;
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() !== '') {
      const cleaned = decodeVttEntities(lines[i].replace(/<[^>]+>/g, '').replace(/\{[^}]+\}/g, '')).trim();
      if (cleaned) buf.push(cleaned);
      i++;
    }
    if (buf.length > 0 && rawEnd >= rawStart && rawEnd >= 0) {
      cues.push({
        start: Math.max(0, rawStart),
        end: Math.max(0, rawEnd),
        text: buf.join('\n')
      });
    }
  }
  return cues;
}

