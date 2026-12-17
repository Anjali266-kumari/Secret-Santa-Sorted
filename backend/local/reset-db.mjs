import { pathToFileURL } from 'node:url';
import { assertLocalOnly, LOCAL_CONFIG } from './config.mjs';
import { createLocalDynamoClient, createLocalDynamoStore, ensureLocalTable } from './dynamo-store.mjs';
import { buildSeedExchanges } from './seed.mjs';

assertLocalOnly();

export async function resetLocalDatabase({
  client = createLocalDynamoClient(),
  tableName = LOCAL_CONFIG.tableName,
} = {}) {
  await ensureLocalTable(client, tableName);
  const store = createLocalDynamoStore({ client, tableName });
  await store.clearAll();
  const seeds = buildSeedExchanges();
  for (const exchange of seeds) {
    await store.create(exchange);
  }
  return { tableName, seeded: seeds.length };
}

if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(process.argv[1]).href.toLowerCase()) {
  resetLocalDatabase()
    .then((res) => {
      console.log(`Demo data reset: "${res.tableName}" restored with ${res.seeded} fictional exchanges.`);
    })
    .catch((err) => {
      console.error(
        `Could not reset DynamoDB Local at ${LOCAL_CONFIG.dynamoEndpoint}. Ensure Docker Desktop and "docker compose up -d" are running.`,
      );
      console.error(err.message);
      process.exitCode = 1;
    });
}
