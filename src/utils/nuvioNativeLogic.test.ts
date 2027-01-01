import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assColorToHex,
  formatBluRayDuration,
  formatTransferBytes,
  formatTransferSpeed,
  parseAssScript,
  parseAssTimestamp,
  parseNzbXml,
  selectMainFeaturePlaylist,
  validateNntpConfig
} from './nuvioNativeLogic.js';

describe('nuvioNativeLogic', () => {
  it('converts ASS timestamps and BGR colors accurately', () => {
    assert.equal(parseAssTimestamp('0:01:02.50'), 62.5);
    assert.equal(parseAssTimestamp('1:00:00.25'), 3600.25);
    assert.equal(assColorToHex('&H0000FFFF'), '#ffff00');
    assert.equal(assColorToHex('&H00FF8800&'), '#0088ff');
    assert.equal(assColorToHex('invalid'), '#ffffff');
  });

  it('parses ASS/SSA script info, styles, and dialogue cues cleanly', () => {
    const sample = `[Script Info]
Title: Test Anime
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment
Style: Default,Noto Sans,42,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:04.50,Default,,0,0,0,,{\\an8\\b1}Hello\\NWorld!
`;
    const parsed = parseAssScript(sample);
    assert.equal(parsed.title, 'Test Anime');
    assert.equal(parsed.playResX, 1920);
    assert.equal(parsed.playResY, 1080);
    assert.equal(parsed.styles.length, 1);
    assert.equal(parsed.styles[0].fontName, 'Noto Sans');
    assert.equal(parsed.styles[0].outlineWidth, 3);
    assert.equal(parsed.styles[0].bold, true);
    assert.equal(parsed.eventsCount, 1);
    assert.equal(parsed.cues[0].text, 'Hello\nWorld!');
    assert.equal(parsed.cues[0].alignment, 8);
    assert.equal(parsed.cues[0].bold, true);
  });

  it('parses NZB XML files and sorts segments by number', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb">
  <file poster="user@example.com" subject="Movie.1080p.mkv [01/02]">
    <groups><group>alt.binaries.movies</group></groups>
    <segments>
      <segment bytes="716800" number="2">part2@example.com</segment>
      <segment bytes="716800" number="1">&lt;part1@example.com&gt;</segment>
    </segments>
  </file>
</nzb>`;
    const parsed = parseNzbXml(xml);
    assert.equal(parsed.fileCount, 1);
    assert.equal(parsed.totalBytes, 1433600);
    assert.equal(parsed.files[0].groups[0], 'alt.binaries.movies');
    assert.equal(parsed.files[0].segments[0].number, 1);
    assert.equal(parsed.files[0].segments[0].messageId, '<part1@example.com>');
    assert.equal(parsed.files[0].segments[1].messageId, '<part2@example.com>');
  });

  it('formats transfer bytes, speed, and Blu-ray duration', () => {
    assert.equal(formatTransferBytes(0), '0 B');
    assert.equal(formatTransferBytes(2048), '2.0 KB');
    assert.equal(formatTransferBytes(5 * 1024 * 1024), '5.0 MB');
    assert.equal(formatTransferSpeed(1024 * 1024 * 3.5), '3.5 MB/s');
    assert.equal(formatBluRayDuration(7542), '2h 05m 42s');
    assert.equal(formatBluRayDuration(125), '2m 05s');
  });

  it('selects longest Blu-ray playlist and validates NNTP settings', () => {
    const main = selectMainFeaturePlaylist([
      { playlist: '00001.mpls', durationSec: 45 },
      { playlist: '00800.mpls', durationSec: 7420 },
      { playlist: '00010.mpls', durationSec: 320 }
    ]);
    assert.equal(main?.playlist, '00800.mpls');
    assert.equal(selectMainFeaturePlaylist([]), null);

    assert.equal(validateNntpConfig({ host: 'news.example.com', port: 563, ssl: true }).ok, true);
    assert.equal(validateNntpConfig({ host: 'nntps://bad.host', port: 563, ssl: true }).ok, false);
    assert.equal(validateNntpConfig({ host: 'news.example.com', port: 0, ssl: false }).ok, false);
  });
});
