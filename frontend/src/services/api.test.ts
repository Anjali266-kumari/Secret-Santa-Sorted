import assert from 'node:assert/strict';
import { extractInviteUuid } from './api.ts';
import { assertDevAuthAllowed, FICTIONAL_PERSONAS, localDevAuth } from './auth.ts';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

Object.assign(globalThis, {
  window: {
    sessionStorage: makeMemoryStorage(),
    localStorage: makeMemoryStorage(),
  },
});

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

// Custom demo account persists across persona switches and keeps exact sub
const custom = await localDevAuth.signUp('anjali', 'anjali@example.com', 'Secret123!');
assert.equal(custom.sub, 'user-anjali-example-com');
assert.ok(localDevAuth.getPersonas().some((p) => p.sub === custom.sub && p.name === 'anjali'));
localDevAuth.switchPersona('user-alex');
assert.equal(localDevAuth.getCurrentUser()?.sub, 'user-alex');
const restored = localDevAuth.switchPersona(custom.sub);
assert.equal(restored.sub, 'user-anjali-example-com');
assert.equal(restored.name, 'anjali');

// Server-discovered custom accounts merge into selectable personas
const merged = localDevAuth.syncServerPersonas([
  { sub: 'user-anjali-gmail-com', name: 'anjali', email: 'user-anjali-gmail-com@example.local', city: '' },
]);
assert.ok(merged.some((p) => p.sub === 'user-anjali-gmail-com' && p.name === 'anjali'));
const switchedServer = localDevAuth.switchPersona('user-anjali-gmail-com');
assert.equal(switchedServer.sub, 'user-anjali-gmail-com');

console.log('Frontend API & auth guardrail checks passed.');
