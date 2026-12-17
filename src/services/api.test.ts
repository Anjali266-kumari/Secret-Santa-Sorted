import assert from 'node:assert/strict';
import { extractInviteUuid } from './api.ts';
import { assertDevAuthAllowed, FICTIONAL_PERSONAS } from './auth.ts';

assert.equal(
  extractInviteUuid('11111111-1111-4111-8111-111111111111'),
  '11111111-1111-4111-8111-111111111111',
);
assert.equal(
  extractInviteUuid('http://127.0.0.1:5173/join?code=11111111-1111-4111-8111-111111111111'),
  '11111111-1111-4111-8111-111111111111',
);
assert.equal(
  extractInviteUuid('  22222222-2222-4222-8222-222222222222  '),
  '22222222-2222-4222-8222-222222222222',
);

assert.throws(() => assertDevAuthAllowed(true, 'local'), /cannot be enabled in production/i);
assert.throws(() => assertDevAuthAllowed(false, 'cognito'), /disabled/i);
assert.doesNotThrow(() => assertDevAuthAllowed(false, 'local'));

assert.ok(FICTIONAL_PERSONAS.every((p) => p.email.endsWith('@example.com')));

console.log('Frontend API & auth guardrail checks passed.');
