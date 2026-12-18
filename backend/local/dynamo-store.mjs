import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';
import { assertLocalOnly, LOCAL_CONFIG } from './config.mjs';

assertLocalOnly();

/** Create a DynamoDBClient bound strictly to DynamoDB Local with dummy credentials. */
export function createLocalDynamoClient(endpoint = LOCAL_CONFIG.dynamoEndpoint) {
  assertLocalOnly();
  return new DynamoDBClient({
    endpoint,
    region: LOCAL_CONFIG.region,
    credentials: LOCAL_CONFIG.credentials,
  });
}

/** Ensure the local Exchanges table exists; creates it when missing. */
export async function ensureLocalTable(client, tableName = LOCAL_CONFIG.tableName) {
  assertLocalOnly();
  try {
    await client.send(new DescribeTableCommand({ TableName: tableName }));
    return { created: false, tableName };
  } catch (err) {
    if (err.name !== 'ResourceNotFoundException') throw err;
  }

  await client.send(
    new CreateTableCommand({
      TableName: tableName,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
    }),
  );

  // Poll briefly until DynamoDB Local marks the table ACTIVE.
  for (let i = 0; i < 20; i++) {
    const desc = await client.send(new DescribeTableCommand({ TableName: tableName }));
    if (desc.Table?.TableStatus === 'ACTIVE') {
      return { created: true, tableName };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { created: true, tableName };
}

/**
 * Development-only store adapter implementing the same get/list/create/save
 * contract as backend/src/index.mjs against DynamoDB Local.
 */
export function createLocalDynamoStore({
  client = createLocalDynamoClient(),
  tableName = LOCAL_CONFIG.tableName,
} = {}) {
  assertLocalOnly();
  const doc = DynamoDBDocumentClient.from(client);

  return {
    async get(id) {
      const res = await doc.send(
        new GetCommand({ TableName: tableName, Key: { id }, ConsistentRead: true }),
      );
      return res.Item;
    },

    async list(userId) {
      const events = [];
      let key;
      do {
        const page = await doc.send(
          new ScanCommand({ TableName: tableName, ExclusiveStartKey: key }),
        );
        events.push(
          ...(page.Items || []).filter(
            (e) =>
              e.organiserId === userId ||
              e.participants.some((p) => p.joined && p.id === userId),
          ),
        );
        key = page.LastEvaluatedKey;
      } while (key);
      return events;
    },

    async create(event) {
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: event,
          ConditionExpression: 'attribute_not_exists(id)',
        }),
      );
    },

    async save(event, expectedVersion) {
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: event,
          ConditionExpression: '#v = :v',
          ExpressionAttributeNames: { '#v': 'version' },
          ExpressionAttributeValues: { ':v': expectedVersion },
        }),
      );
    },

    async countAll() {
      const res = await doc.send(new ScanCommand({ TableName: tableName, Select: 'COUNT' }));
      return res.Count ?? 0;
    },

    async listAll() {
      const events = [];
      let key;
      do {
        const page = await doc.send(
          new ScanCommand({ TableName: tableName, ExclusiveStartKey: key }),
        );
        events.push(...(page.Items || []));
        key = page.LastEvaluatedKey;
      } while (key);
      return events;
    },

    async clearAll() {
      let key;
      do {
        const page = await doc.send(
          new ScanCommand({
            TableName: tableName,
            ProjectionExpression: 'id',
            ExclusiveStartKey: key,
          }),
        );
        for (const item of page.Items || []) {
          await doc.send(new DeleteCommand({ TableName: tableName, Key: { id: item.id } }));
        }
        key = page.LastEvaluatedKey;
      } while (key);
    },
  };
}
