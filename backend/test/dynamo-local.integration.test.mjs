import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalDynamoClient, createLocalDynamoStore } from '../local/dynamo-store.mjs';
import { initLocalDatabase } from '../local/init-db.mjs';
import { resetLocalDatabase } from '../local/reset-db.mjs';
import { createDevHttpServer } from '../local/dev-server.mjs';
import { DEMO_PERSONAS, SEED_EXCHANGE_IDS } from '../local/seed.mjs';

const TEST_TABLE = 'secret-santa-integration-test';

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

test('DynamoDB Local end-to-end: table init, persistence, privacy, draw, impossible draw, dropout recovery, reset', async () => {
  const client = createLocalDynamoClient();
  const store = createLocalDynamoStore({ client, tableName: TEST_TABLE });

  await initLocalDatabase({ client, tableName: TEST_TABLE, seedIfEmpty: true });
  await resetLocalDatabase({ client, tableName: TEST_TABLE });

  const server = createDevHttpServer({
    store,
    onReset: () => resetLocalDatabase({ client, tableName: TEST_TABLE }),
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const alex = DEMO_PERSONAS[0];
    const sophie = DEMO_PERSONAS[1];
    const james = DEMO_PERSONAS[2];
    const emma = DEMO_PERSONAS[5];

    // Non-participant cannot read Winter Circle before joining
    const forbiddenBeforeJoin = await fetch(`${base}/events/${SEED_EXCHANGE_IDS.winter}`, {
      headers: { authorization: devToken(emma) },
    });
    assert.equal(forbiddenBeforeJoin.status, 404);

    // Emma joins via UUID
    const joinRes = await fetch(`${base}/events/${SEED_EXCHANGE_IDS.winter}/join`, {
      method: 'POST',
      headers: { authorization: devToken(emma), 'content-type': 'application/json' },
      body: JSON.stringify({ name: emma.name, city: emma.city }),
    });
    assert.equal(joinRes.status, 200);

    // Verify persistence via fresh store read
    const persisted = await store.get(SEED_EXCHANGE_IDS.winter);
    assert.equal(persisted.participants.length, 6);

    // Organiser cannot read assignments on GET /events/:id
    const overview = await fetch(`${base}/events/${SEED_EXCHANGE_IDS.winter}`, {
      headers: { authorization: devToken(alex) },
    });
    const overviewJson = await overview.json();
    assert.equal(JSON.stringify(overviewJson).includes('assignments'), false);

    // Create tiny 2-person exchange with mutual restriction -> impossible draw (422)
    const today = new Date().toISOString().slice(0, 10);
    const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const createRes = await fetch(`${base}/events`, {
      method: 'POST',
      headers: { authorization: devToken(alex), 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Impossible Pair Test',
        budget: 25,
        currency: 'USD',
        date: future,
        deadline: today,
        participate: true,
        participantName: alex.name,
        city: alex.city,
      }),
    });
    assert.equal(createRes.status, 201);
    const tiny = await createRes.json();

    await fetch(`${base}/events/${tiny.id}/join`, {
      method: 'POST',
      headers: { authorization: devToken(sophie), 'content-type': 'application/json' },
      body: JSON.stringify({ name: sophie.name, city: sophie.city }),
    });
    await fetch(`${base}/events/${tiny.id}/restrictions`, {
      method: 'PUT',
      headers: { authorization: devToken(alex), 'content-type': 'application/json' },
      body: JSON.stringify({ pairs: [[alex.sub, sophie.sub]] }),
    });
    const impossibleDraw = await fetch(`${base}/events/${tiny.id}/draw`, {
      method: 'POST',
      headers: { authorization: devToken(alex) },
    });
    assert.equal(impossibleDraw.status, 422);

    // Post-draw dropout recovery on seeded Friendsmas exchange
    const previewRes = await fetch(`${base}/events/${SEED_EXCHANGE_IDS.friends}/recovery-preview`, {
      method: 'POST',
      headers: { authorization: devToken(sophie), 'content-type': 'application/json' },
      body: JSON.stringify({ participantId: james.sub }),
    });
    assert.equal(previewRes.status, 200);
    const preview = await previewRes.json();
    assert.equal(preview.participants, 4);

    const dropoutRes = await fetch(`${base}/events/${SEED_EXCHANGE_IDS.friends}/dropout`, {
      method: 'POST',
      headers: { authorization: devToken(sophie), 'content-type': 'application/json' },
      body: JSON.stringify({ participantId: james.sub, version: preview.version }),
    });
    assert.equal(dropoutRes.status, 200);

    // Reset restores clean seed data
    const resetRes = await fetch(`${base}/__dev/reset`, { method: 'POST' });
    assert.equal(resetRes.status, 200);
    const winterAfterReset = await store.get(SEED_EXCHANGE_IDS.winter);
    assert.equal(winterAfterReset.participants.length, 5);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
