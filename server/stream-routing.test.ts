import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRawAudioMisprobe,
  parseMp4BufferMetadata,
  registerHlsTransmuxTarget,
  resolveHlsTransmuxTarget,
  resolveSafeUpstream,
  sanitizeUrlForLog
} from './stream-transmux';
import { isDirectTokenHubCloudUrl, isHubCloudUrl } from './hubcloud';

test('resolveSafeUpstream strips Referer/Origin and sets Dalvik UA for PenguPlay/Hakunaymatata URLs', () => {
  const res = resolveSafeUpstream(
    'https://bcdn.hakunaymatata.com/resource/abc.mp4?sign=123&t=456'
  );
  assert.ok(res);
  assert.equal(res.isSignedStorage, true);
  assert.equal(res.headers.Referer, undefined);
  assert.equal(res.headers.Origin, undefined);
  assert.match(res.headers['User-Agent'], /Dalvik\/2\.1\.0/);
});

test('resolveSafeUpstream preserves signed R2 query strings verbatim without Referer/Origin', () => {
  const url = 'https://pub-abc.r2.cloudflarestorage.com/movie.mkv?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef';
  const res = resolveSafeUpstream(url);
  assert.ok(res);
  assert.equal(res.candidates[0], url);
  assert.equal(res.isSignedStorage, true);
  assert.equal(res.headers.Referer, undefined);
});

test('resolveSafeUpstream blocks private/loopback SSRF targets', () => {
  assert.equal(resolveSafeUpstream('http://127.0.0.1:3000/secret'), null);
  assert.equal(resolveSafeUpstream('http://192.168.1.1/admin'), null);
  assert.equal(resolveSafeUpstream('http://localhost/etc'), null);
});

test('isHubCloudUrl and isDirectTokenHubCloudUrl classify HubCloud links accurately', () => {
  assert.equal(isHubCloudUrl('https://hubcloud.mov/drive/ormjs1pbzmakhpn'), true);
  assert.equal(isHubCloudUrl('https://gamerxyt.com/hubcloud.php?host=hubcloud&id=abc'), true);
  assert.equal(isHubCloudUrl('https://pengu.uk/play/abc'), false);
  assert.equal(isDirectTokenHubCloudUrl('https://pixel.hubcloud.mov/?id=123'), true);
  assert.equal(isDirectTokenHubCloudUrl('https://hubcloud.mov/drive/ormjs1pbzmakhpn'), false);
});

test('registerHlsTransmuxTarget returns compact sid and round-trips url and headers', () => {
  const longUrl = `https://pengu.uk/play/${'a'.repeat(3000)}.mkv`;
  const headers = { 'User-Agent': 'CustomUA/1.0' };
  const sid = registerHlsTransmuxTarget(longUrl, headers);
  assert.match(sid, /^[a-f0-9]{16}$/);
  // Re-registering identical target yields same handle
  assert.equal(registerHlsTransmuxTarget(longUrl, headers), sid);
  const resolved = resolveHlsTransmuxTarget(sid);
  assert.ok(resolved);
  assert.equal(resolved.rawUrl, longUrl);
  assert.deepEqual(resolved.customHeaders, headers);
  // Different headers yield a distinct handle
  const sidOther = registerHlsTransmuxTarget(longUrl, { 'User-Agent': 'OtherUA/2.0' });
  assert.notEqual(sidOther, sid);
});

test('resolveHlsTransmuxTarget rejects malformed or missing ids', () => {
  assert.equal(resolveHlsTransmuxTarget(undefined), null);
  assert.equal(resolveHlsTransmuxTarget(''), null);
  assert.equal(resolveHlsTransmuxTarget('not-a-hex-id!'), null);
  assert.equal(resolveHlsTransmuxTarget('0123456789abcdef'), null);
});

function mp4Box(type: string, payload: Buffer): Buffer {
  const buf = Buffer.alloc(8 + payload.length);
  buf.writeUInt32BE(buf.length, 0);
  buf.write(type, 4, 4, 'ascii');
  payload.copy(buf, 8);
  return buf;
}

test('parseMp4BufferMetadata detects Dolby Vision (dvh1), E-AC-3 (ec-3), and TrueHD (mlpa) streams', () => {
  const mvhdPayload = Buffer.alloc(24);
  mvhdPayload.writeUInt32BE(1000, 12);
  mvhdPayload.writeUInt32BE(120_000, 16);

  const buildStsdEntry = (fourcc: string, width = 0, height = 0, channels = 0) => {
    const entry = Buffer.alloc(52);
    entry.writeUInt32BE(52, 0);
    entry.write(fourcc, 4, 4, 'ascii');
    if (width) entry.writeUInt16BE(width, 24);
    if (height) entry.writeUInt16BE(height, 26);
    if (channels) entry.writeUInt16BE(channels, 16);
    const stsdHeader = Buffer.alloc(8);
    stsdHeader.writeUInt32BE(1, 4);
    return mp4Box('stsd', Buffer.concat([stsdHeader, entry]));
  };

  const buildTrak = (handler: string, fourcc: string, dims: { w?: number; h?: number; ch?: number }) => {
    const hdlrPayload = Buffer.alloc(16);
    hdlrPayload.write(handler, 8, 4, 'ascii');
    const mdhdPayload = Buffer.alloc(20);
    mdhdPayload.writeUInt16BE((5 << 10) | (14 << 5) | 7, 16); // 'eng'
    const stbl = mp4Box('stbl', buildStsdEntry(fourcc, dims.w || 0, dims.h || 0, dims.ch || 0));
    const minf = mp4Box('minf', stbl);
    const mdia = mp4Box('mdia', Buffer.concat([mp4Box('mdhd', mdhdPayload), mp4Box('hdlr', hdlrPayload), minf]));
    return mp4Box('trak', mdia);
  };

  const moov = mp4Box(
    'moov',
    Buffer.concat([
      mp4Box('mvhd', mvhdPayload),
      buildTrak('vide', 'dvh1', { w: 3840, h: 2160 }),
      buildTrak('soun', 'ec-3', { ch: 6 }),
      buildTrak('soun', 'mlpa', { ch: 8 })
    ])
  );

  const parsed = parseMp4BufferMetadata(moov, 1024);
  assert.ok(parsed);
  assert.equal(parsed.format.duration, '120');
  assert.equal(parsed.streams.length, 3);
  assert.equal(parsed.streams[0].codec_name, 'hevc');
  assert.equal(parsed.streams[0].isDolbyVision, true);
  assert.equal(parsed.streams[0].width, 3840);
  assert.equal(parsed.streams[1].codec_name, 'eac3');
  assert.equal(parsed.streams[1].channels, 6);
  assert.equal(parsed.streams[2].codec_name, 'truehd');
  assert.equal(parsed.streams[2].channels, 8);
});

test('sanitizeUrlForLog truncates oversized encrypted PenguPlay path tokens', () => {
  const longUrl = `https://pengu.uk/play/${'K'.repeat(900)}?token=secret`;
  const sanitized = sanitizeUrlForLog(longUrl);
  assert.ok(sanitized.startsWith('https://pengu.uk/play/'));
  assert.ok(sanitized.includes('chars]'));
  assert.ok(sanitized.includes('?[signed/query]'));
  assert.ok(sanitized.length < 180);
});

test('isRawAudioMisprobe rejects inflated raw elementary audio durations when no video stream is detected', () => {
  assert.equal(isRawAudioMisprobe('eac3', undefined, 46120.43), true);
  assert.equal(isRawAudioMisprobe('ac3', undefined, 30000), true);
  assert.equal(isRawAudioMisprobe('eac3', 0, 46120.43), false);
  assert.equal(isRawAudioMisprobe('matroska,webm', undefined, 46120.43), false);
  assert.equal(isRawAudioMisprobe('eac3', undefined, 3600), false);
});

