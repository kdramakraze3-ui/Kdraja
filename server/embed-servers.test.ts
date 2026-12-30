import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmbedServerStreams,
  EMBED_SERVER_DEFINITIONS,
  EMBED_SERVER_IDS,
  getEmbedServersCatalog,
  isEmbedServerStream,
} from '../src/utils/embedServers.ts';

test('embed server definitions are unique and non-empty', () => {
  assert.ok(EMBED_SERVER_DEFINITIONS.length >= 6);
  const ids = new Set(EMBED_SERVER_DEFINITIONS.map(d => d.id));
  const hosts = new Set(EMBED_SERVER_DEFINITIONS.map(d => d.host));
  assert.equal(ids.size, EMBED_SERVER_DEFINITIONS.length);
  assert.equal(hosts.size, EMBED_SERVER_DEFINITIONS.length);
  assert.deepEqual(EMBED_SERVER_IDS, EMBED_SERVER_DEFINITIONS.map(d => d.id));
});

test('buildEmbedServerStreams builds unique non-duplicate URLs for TMDB movie', () => {
  const streams = buildEmbedServerStreams({
    mediaType: 'movie',
    tmdbId: 27205,
    imdbId: 'tt1375666',
    title: 'Inception',
  });

  assert.equal(streams.length, EMBED_SERVER_DEFINITIONS.length);
  const urls = new Set(streams.map(s => s.embedUrl));
  assert.equal(urls.size, streams.length, 'Every embed server must have a distinct embed URL');

  for (const s of streams) {
    assert.equal(s.format, 'iframe');
    assert.equal(s.sourceType, 'embed');
    assert.equal(s.isBrowserPlayable, true);
    assert.equal(s.playbackStatus, 'playable');
    assert.equal(isEmbedServerStream(s), true);
  }

  const autoembed = streams.find(s => s.id === 'server-autoembed');
  assert.equal(autoembed?.embedUrl, 'https://autoembed.me/movie/tmdb/27205');

  const vidsrc = streams.find(s => s.id === 'server-vidsrc');
  assert.equal(vidsrc?.embedUrl, 'https://vidsrc.sh/embed/movie?tmdb=27205');

  const smashy = streams.find(s => s.id === 'server-smashystream');
  assert.equal(smashy?.embedUrl, 'https://anyembed.xyz/embed/tmdb-movie-27205');
});

test('buildEmbedServerStreams supports IMDb-only TV dramas without falling back to wrong TMDB ID', () => {
  const streams = buildEmbedServerStreams({
    mediaType: 'tv',
    imdbId: 'tt35685457',
    season: 1,
    episode: 2,
    title: 'Tantara',
  });

  // IMDb-capable providers only (VidFast, AutoEmbed, VidSrc, 2Embed, NontonGo, SmashyStream)
  assert.equal(streams.length, 6);
  assert.ok(!streams.some(s => s.id === 'server-vidlink'));
  assert.ok(!streams.some(s => s.id === 'server-vidnest'));

  const autoembed = streams.find(s => s.id === 'server-autoembed');
  assert.equal(autoembed?.embedUrl, 'https://autoembed.me/tv/imdb/tt35685457-1-2');

  const twoEmbed = streams.find(s => s.id === 'server-2embed');
  assert.equal(twoEmbed?.embedUrl, 'https://www.2embed.cc/embedtv/tt35685457&s=1&e=2');

  const nontongo = streams.find(s => s.id === 'server-nontongo');
  assert.equal(nontongo?.embedUrl, 'https://nontongo.win/embed/tv/tt35685457/1/2');
});

test('buildEmbedServerStreams returns empty array when neither TMDB nor IMDb ID exists', () => {
  const streams = buildEmbedServerStreams({
    mediaType: 'tv',
    season: 1,
    episode: 1,
    title: 'Unknown',
  });
  assert.equal(streams.length, 0);
});

test('getEmbedServersCatalog omits buildUrl functions and exposes clean metadata', () => {
  const catalog = getEmbedServersCatalog();
  assert.equal(catalog.length, EMBED_SERVER_DEFINITIONS.length);
  for (const item of catalog) {
    assert.ok(item.id.startsWith('server-'));
    assert.ok(item.host.includes('.'));
    assert.equal('buildUrl' in item, false);
  }
});
