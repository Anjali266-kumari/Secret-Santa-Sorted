import { pathToFileURL } from 'node:url';
import { assertLocalOnly, LOCAL_CONFIG } from './config.mjs';
import { createLocalDynamoClient, createLocalDynamoStore, ensureLocalTable } from './dynamo-store.mjs';
import { buildSeedExchanges } from './seed.mjs';

assertLocalOnly();

export async function initLocalDatabase({
  client = createLocalDynamoClient(),
  tableName = LOCAL_CONFIG.tableName,
  seedIfEmpty = true,
} = {}) {
  const tableInfo = await ensureLocalTable(client, tableName);
  const store = createLocalDynamoStore({ client, tableName });
  let seeded = 0;

  if (seedIfEmpty) {
    const existingCount = await store.countAll();
    if (existingCount === 0) {
      for (const exchange of buildSeedExchanges()) {
        await store.create(exchange);
        seeded++;
      }
    }
  }

  return { ...tableInfo, seeded };
}

if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(process.argv[1]).href.toLowerCase()) {
  initLocalDatabase()
    .then((res) => {
      console.log(
        `DynamoDB Local ready: table "${res.tableName}" (${res.created ? 'created' : 'already exists'}), seeded ${res.seeded} demo exchanges.`,
      );
    })
    .catch((err) => {
      console.error(
        `Could not connect to DynamoDB Local at ${LOCAL_CONFIG.dynamoEndpoint}. Ensure Docker Desktop and "docker compose up -d" are running.`,
      );
      console.error(err.message);
      process.exitCode = 1;
    });
}
