import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyWetrakrOAuthError,
  formatEnrollmentCountdown,
  isWetrakrEnrollmentRequired,
  isWetrakrTokenValid,
  shouldShowWetrakrEnrollmentGate,
} from './wetrakrEnrollment.ts';

test('validates WeTrakr access tokens and expiry', () => {
  const now = 1_700_000_000_000;
  assert.equal(isWetrakrTokenValid(null, now), false);
  assert.equal(isWetrakrTokenValid({}, now), false);
  assert.equal(isWetrakrTokenValid({ access_token: '   ' }, now), false);
  assert.equal(isWetrakrTokenValid({ access_token: 'tok_abc' }, now), true);
  assert.equal(isWetrakrTokenValid({ access_token: 'tok_abc', expires_at: now + 60_000 }, now), true);
  assert.equal(isWetrakrTokenValid({ access_token: 'tok_abc', expires_at: now - 1 }, now), false);
  assert.equal(isWetrakrTokenValid({ access_token: 'tok_abc', expires_at: now }, now), false);
});

test('does not make WeTrakr enrollment compulsory by default', () => {
  const now = 1_700_000_000_000;
  assert.equal(isWetrakrEnrollmentRequired(undefined), false);
  assert.equal(isWetrakrEnrollmentRequired({}), false);
  assert.equal(isWetrakrEnrollmentRequired({ requireWetrakrEnrollment: false }), false);
  assert.equal(isWetrakrEnrollmentRequired({ requireWetrakrEnrollment: true }), true);

  assert.equal(shouldShowWetrakrEnrollmentGate({ token: {}, now }), false);
  assert.equal(
    shouldShowWetrakrEnrollmentGate({ token: { access_token: 'tok_old', expires_at: now - 1000 }, now }),
    false
  );
  assert.equal(
    shouldShowWetrakrEnrollmentGate({ token: {}, settings: { requireWetrakrEnrollment: true }, now }),
    true
  );
  assert.equal(
    shouldShowWetrakrEnrollmentGate({
      token: { access_token: 'tok_live', expires_at: now + 1000 },
      settings: { requireWetrakrEnrollment: true },
      now,
    }),
    false
  );
});

test('formats countdowns and classifies OAuth errors cleanly', () => {
  assert.equal(formatEnrollmentCountdown(600), '10:00');
  assert.equal(formatEnrollmentCountdown(65), '01:05');
  assert.equal(formatEnrollmentCountdown(-5), '00:00');

  assert.match(classifyWetrakrOAuthError(429), /too many/i);
  assert.match(classifyWetrakrOAuthError(410, 'expired_token'), /expired/i);
  assert.match(classifyWetrakrOAuthError(418, 'access_denied'), /denied/i);
  assert.match(classifyWetrakrOAuthError(404), /no longer valid/i);
  assert.match(classifyWetrakrOAuthError(0), /reach wetrakr/i);
});
