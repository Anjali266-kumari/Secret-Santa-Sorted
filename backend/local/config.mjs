/**
 * Development-only configuration for DynamoDB Local and local auth simulation.
 * Refuses to load in production or inside an AWS Lambda runtime.
 */
export function assertLocalOnly() {
  if (process.env.NODE_ENV === 'production' || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    throw new Error('Development-only local adapter cannot run in production or AWS Lambda.');
  }
}

export const LOCAL_CONFIG = {
  port: Number(process.env.LOCAL_API_PORT || 3001),
  host: process.env.LOCAL_API_HOST || '127.0.0.1',
  dynamoEndpoint: process.env.DYNAMODB_ENDPOINT || 'http://127.0.0.1:8000',
  tableName: process.env.LOCAL_TABLE_NAME || 'secret-santa-local-exchanges',
  region: 'us-east-1',
  // Explicit dummy credentials so AWS SDK never reads ~/.aws or environment credentials.
  credentials: {
    accessKeyId: 'local',
    secretAccessKey: 'local',
  },
};
