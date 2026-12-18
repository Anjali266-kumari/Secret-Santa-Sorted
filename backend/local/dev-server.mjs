import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { assertLocalOnly, LOCAL_CONFIG } from './config.mjs';
import { makeHandler } from '../src/api.mjs';
import { createLocalDynamoStore } from './dynamo-store.mjs';
import { initLocalDatabase } from './init-db.mjs';
import { resetLocalDatabase } from './reset-db.mjs';
import { DEMO_PERSONAS } from './seed.mjs';

assertLocalOnly();

/**
 * Parse a development-only bearer token: `Bearer dev.<base64url-json>`.
 * Never logs the token; returns null when missing or malformed.
 */
export function parseDevBearerToken(authHeader) {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer dev.')) {
    return null;
  }
  const encoded = authHeader.slice('Bearer dev.'.length).trim();
  if (!encoded || encoded.length > 2048) return null;
  try {
    const raw = Buffer.from(encoded, 'base64url').toString('utf8');
    const claims = JSON.parse(raw);
    if (
      !claims ||
      typeof claims !== 'object' ||
      typeof claims.sub !== 'string' ||
      !claims.sub.trim() ||
      claims.sub.length > 80 ||
      claims.token_use !== 'access'
    ) {
      return null;
    }
    return {
      sub: claims.sub.trim(),
      name: typeof claims.name === 'string' ? claims.name.slice(0, 80) : 'Santa',
      email: typeof claims.email === 'string' ? claims.email.slice(0, 120) : '',
      token_use: 'access',
    };
  } catch {
    return null;
  }
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function readBody(req, limit = 40000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request body too large'), { status: 400 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function collectDevPersonas(store) {
  const bySub = new Map(DEMO_PERSONAS.map((p) => [p.sub, p]));
  if (typeof store?.listAll === 'function') {
    const events = await store.listAll();
    for (const event of events) {
      for (const p of event.participants || []) {
        if (p?.id && !bySub.has(p.id)) {
          bySub.set(p.id, {
            sub: p.id,
            name: p.name || p.id,
            email: `${p.id}@example.local`,
            city: p.city || '',
          });
        }
      }
      if (event?.organiserId && !bySub.has(event.organiserId)) {
        bySub.set(event.organiserId, {
          sub: event.organiserId,
          name: event.organiserId,
          email: `${event.organiserId}@example.local`,
          city: '',
        });
      }
    }
  }
  return [...bySub.values()];
}

export function createDevHttpServer({
  store,
  onReset = () => resetLocalDatabase(),
  corsOrigin = 'http://127.0.0.1:5173',
} = {}) {
  assertLocalOnly();
  const apiHandler = makeHandler(store);

  return http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const corsHeaders = {
      'access-control-allow-origin':
        origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
          ? origin
          : corsOrigin,
      'access-control-allow-headers': 'Authorization, Content-Type',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const rawPath = url.pathname;

    try {
      if (rawPath === '/__dev/health' && req.method === 'GET') {
        sendJson(
          res,
          200,
          {
            ok: true,
            mode: 'local-dev',
            dynamoEndpoint: LOCAL_CONFIG.dynamoEndpoint,
            tableName: LOCAL_CONFIG.tableName,
          },
          corsHeaders,
        );
        return;
      }

      if (rawPath === '/__dev/personas' && req.method === 'GET') {
        const personas = await collectDevPersonas(store);
        sendJson(res, 200, { mode: 'local-dev', personas }, corsHeaders);
        return;
      }

      if (rawPath === '/__dev/reset' && req.method === 'POST') {
        const result = await onReset();
        sendJson(res, 200, { reset: true, ...result }, corsHeaders);
        return;
      }

      const body =
        req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
      const claims = parseDevBearerToken(req.headers.authorization);

      const response = await apiHandler({
        rawPath,
        isBase64Encoded: false,
        body: body || undefined,
        requestContext: {
          http: { method: req.method || 'GET' },
          authorizer: claims ? { jwt: { claims } } : {},
        },
      });

      res.writeHead(response.statusCode, {
        ...response.headers,
        ...corsHeaders,
      });
      res.end(response.body);
    } catch (err) {
      if (err?.status) {
        sendJson(res, err.status, { message: err.message }, corsHeaders);
        return;
      }
      if (
        err?.name === 'ECONNREFUSED' ||
        err?.code === 'ECONNREFUSED' ||
        err?.cause?.code === 'ECONNREFUSED'
      ) {
        sendJson(
          res,
          503,
          {
            message:
              'DynamoDB Local is not reachable on port 8000. Start Docker Desktop and run "docker compose up -d".',
          },
          corsHeaders,
        );
        return;
      }
      console.error('Local dev server error:', err?.name || err?.message);
      sendJson(res, 500, { message: 'Unexpected local server error' }, corsHeaders);
    }
  });
}

async function main() {
  assertLocalOnly();
  const store = createLocalDynamoStore();

  try {
    const info = await initLocalDatabase();
    console.log(
      `DynamoDB Local connected: table "${info.tableName}" (${info.created ? 'created' : 'ready'}), ${info.seeded} seeded.`,
    );
  } catch (err) {
    console.error(
      `Warning: Could not initialize DynamoDB Local at ${LOCAL_CONFIG.dynamoEndpoint}: ${err.message}`,
    );
    console.error('Start Docker Desktop and run "docker compose up -d", then run "npm --prefix backend run db:init".');
  }

  const server = createDevHttpServer({ store });
  server.listen(LOCAL_CONFIG.port, LOCAL_CONFIG.host, () => {
    console.log(
      `Local dev API listening on http://${LOCAL_CONFIG.host}:${LOCAL_CONFIG.port} (dev-only auth enabled)`,
    );
  });
}

if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(process.argv[1]).href.toLowerCase()) {
  main();
}
