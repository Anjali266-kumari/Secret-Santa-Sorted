import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createDevHttpServer, parseDevBearerToken } from '../local/dev-server.mjs';
import { buildSeedExchanges, DEMO_PERSONAS, SEED_EXCHANGE_IDS } from '../local/seed.mjs';

function makeMemoryStore(initial = []) {
  const data = new Map(initial.map((e) => [e.id, structuredClone(e)]));
  const clone = (x) => structuredClone(x);
  return {
    get: async (id) => clone(data.get(id)),
    listAll: async () => [...data.values()].map(clone),
    list: async (userId) =>
      [...data.values()]
        .filter(
          (e) =>
            e.organiserId === userId ||
            e.participants.some((p) => p.joined && p.id === userId),
        )
        .map(clone),
    create: async (e) => {
      if (data.has(e.id)) {
        const err = new Error('Duplicate');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      data.set(e.id, clone(e));
    },
    save: async (e, expected) => {
      if (data.get(e.id)?.version !== expected) {
        const err = new Error('Version mismatch');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      data.set(e.id, clone(e));
    },
    reset: (next) => {
      data.clear();
      for (const e of next) data.set(e.id, clone(e));
    },
  };
}

function devToken(persona) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: persona.sub,
      name: persona.name,
      email: persona.email,
      token_use: 'access',
    }),
    'utf8',
  ).toString('base64url');
  return `Bearer dev.${payload}`;
}

test('parseDevBearerToken rejects invalid, missing, and non-access tokens', () => {
  assert.equal(parseDevBearerToken(undefined), null);
  assert.equal(parseDevBearerToken('Bearer real-jwt-token'), null);
  assert.equal(parseDevBearerToken('Bearer dev.not-valid-base64'), null);
  const idToken = Buffer.from(JSON.stringify({ sub: 'u1', token_use: 'id' })).toString('base64url');
  assert.equal(parseDevBearerToken(`Bearer dev.${idToken}`), null);
  const valid = parseDevBearerToken(devToken(DEMO_PERSONAS[0]));
  assert.equal(valid?.sub, 'user-alex');
  assert.equal(valid?.token_use, 'access');
});

test('local HTTP dev server enforces auth, privacy, seed reset, and UUID invite flow', async () => {
  const store = makeMemoryStore(buildSeedExchanges());
  const server = createDevHttpServer({
    store,
    onReset: async () => {
      const seeds = buildSeedExchanges();
      store.reset(seeds);
      return { tableName: 'test-table', seeded: seeds.length };
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Unauthenticated requests are rejected
    const unauth = await fetch(`${base}/events`);
    assert.equal(unauth.status, 401);

    // Personas endpoint works in dev mode and includes custom participants/organisers
    await store.create({
      id: '99999999-9999-4999-8999-999999999999',
      organiserId: 'user-custom-host',
      name: 'Custom Host Test',
      description: '',
      budget: 20,
      currency: 'USD',
      date: '2099-12-25',
      deadline: '2099-12-20',
      participants: [{ id: 'user-custom-host', name: 'customhost', city: 'Pune', joined: true, wishes: [], delivery: '', giftStatus: 'Not started', assignmentVersion: 0 }],
      restrictions: [],
      assignments: null,
      status: 'OPEN',
      version: 1,
    });
    const personasRes = await fetch(`${base}/__dev/personas`);
    assert.equal(personasRes.status, 200);
    const personasJson = await personasRes.json();
    assert.equal(personasJson.personas.length, 7);
    assert.ok(personasJson.personas.some((p) => p.sub === 'user-custom-host' && p.name === 'customhost'));

    // Alex sees seeded exchanges without any assignments map leaked
    const alex = DEMO_PERSONAS[0];
    const emma = DEMO_PERSONAS[5];
    const listRes = await fetch(`${base}/events`, {
      headers: { authorization: devToken(alex) },
    });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.events.length, 3);
    assert.equal(JSON.stringify(listJson).includes('assignments'), false);

    // Emma joins The Winter Circle via UUID
    const joinRes = await fetch(`${base}/events/${SEED_EXCHANGE_IDS.winter}/join`, {
      method: 'POST',
      headers: {
        authorization: devToken(emma),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: emma.name, city: emma.city }),
    });
    assert.equal(joinRes.status, 200);
    const joined = await joinRes.json();
    assert.equal(joined.participants.length, 6);

    // Reset restores original seed state
    const resetRes = await fetch(`${base}/__dev/reset`, { method: 'POST' });
    assert.equal(resetRes.status, 200);
    const afterReset = await fetch(`${base}/events/${SEED_EXCHANGE_IDS.winter}`, {
      headers: { authorization: devToken(alex) },
    });
    const winterAfter = await afterReset.json();
    assert.equal(winterAfter.participants.length, 5);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('seed exchanges have valid future deadlines and non-leaking structure', () => {
  const seeds = buildSeedExchanges();
  const today = new Date().toISOString().slice(0, 10);
  const open = seeds.find((e) => e.status === 'OPEN');
  assert.ok(open);
  assert.ok(open.deadline >= today);
  assert.ok(open.date >= open.deadline);
});

test('local adapters refuse to load when NODE_ENV=production or AWS_LAMBDA_FUNCTION_NAME is set', () => {
  assert.throws(() => {
    execFileSync(process.execPath, ['-e', "import('./local/config.mjs').then(m => m.assertLocalOnly())"], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'pipe',
    });
  });
  assert.throws(() => {
    execFileSync(process.execPath, ['-e', "import('./local/config.mjs').then(m => m.assertLocalOnly())"], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, AWS_LAMBDA_FUNCTION_NAME: 'secret-santa-prod' },
      stdio: 'pipe',
    });
  });
});
