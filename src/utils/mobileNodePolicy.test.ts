import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOBILE_NODE_MUTATION_WAIT_MS,
  MOBILE_NODE_READ_WAIT_MS,
  getMobileNodePollDelayMs,
  getMobileNodeWaitBudgetMs,
  isLongLivedApiPath,
  shouldMarkMobileNodeError,
  shouldRetryMobileNodeFetch,
} from './mobileNodePolicy';

test('adaptive poll backoff ramps up gently during Android cold start', () => {
  assert.equal(getMobileNodePollDelayMs(0), 150);
  assert.equal(getMobileNodePollDelayMs(4), 150);
  assert.equal(getMobileNodePollDelayMs(5), 250);
  assert.equal(getMobileNodePollDelayMs(11), 400);
  assert.equal(getMobileNodePollDelayMs(25), 600);
});

test('read-only GET falls back quickly during cold boot while mutations wait longer', () => {
  assert.equal(
    getMobileNodeWaitBudgetMs({
      method: 'GET',
      isAuthOrMutation: false,
      mobileNodeStage: 'starting',
      mobileNodeReady: false,
    }),
    MOBILE_NODE_READ_WAIT_MS
  );
  assert.equal(
    getMobileNodeWaitBudgetMs({
      method: 'POST',
      isAuthOrMutation: true,
      mobileNodeStage: 'starting',
      mobileNodeReady: false,
    }),
    MOBILE_NODE_MUTATION_WAIT_MS
  );
  assert.equal(
    getMobileNodeWaitBudgetMs({
      method: 'GET',
      isAuthOrMutation: false,
      mobileNodeStage: 'error',
      mobileNodeReady: false,
    }),
    0
  );
  assert.equal(
    getMobileNodeWaitBudgetMs({
      method: 'POST',
      isAuthOrMutation: true,
      mobileNodeStage: 'ready',
      mobileNodeReady: true,
    }),
    0
  );
});

test('long-lived streaming and proxy paths skip short request timeouts', () => {
  assert.equal(isLongLivedApiPath('/api/proxy/hls?url=https://example.com'), true);
  assert.equal(isLongLivedApiPath('/api/proxy/video?url=abc'), true);
  assert.equal(isLongLivedApiPath('/api/torrents/stream/hash/0'), true);
  assert.equal(isLongLivedApiPath('/api/trending'), false);
  assert.equal(isLongLivedApiPath('/api/health'), false);
});

test('shouldMarkMobileNodeError never clobbers an in-flight boot or ready state', () => {
  assert.equal(shouldMarkMobileNodeError({ mobileNodeReady: true, bootInFlight: false }), false);
  assert.equal(shouldMarkMobileNodeError({ mobileNodeReady: false, bootInFlight: true }), false);
  assert.equal(shouldMarkMobileNodeError({ mobileNodeReady: false, bootInFlight: false }), true);
});

test('shouldRetryMobileNodeFetch retries idempotent GET timeouts/resets only when caller did not abort', () => {
  assert.equal(
    shouldRetryMobileNodeFetch({
      method: 'GET',
      apiPath: '/api/trending',
      error: { name: 'AbortError', message: 'aborted' },
      callerAborted: false,
    }),
    true
  );
  assert.equal(
    shouldRetryMobileNodeFetch({
      method: 'GET',
      apiPath: '/api/trending',
      error: new Error('Failed to fetch'),
      callerAborted: true,
    }),
    false
  );
  assert.equal(
    shouldRetryMobileNodeFetch({
      method: 'POST',
      apiPath: '/api/tracking',
      error: new Error('Failed to fetch'),
      callerAborted: false,
    }),
    false
  );
  assert.equal(
    shouldRetryMobileNodeFetch({
      method: 'GET',
      apiPath: '/api/proxy/hls?url=x',
      error: new Error('Failed to fetch'),
      callerAborted: false,
    }),
    false
  );
});
