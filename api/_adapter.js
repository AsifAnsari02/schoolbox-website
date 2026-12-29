// Shared Node (req, res) -> Netlify handler(event) adapter for Vercel Serverless Functions.
// Reuses the exact validated, rate-limited handlers under ../netlify/functions/ so
// Vercel and Netlify behavior stay 100% identical with zero duplicated logic.

const MAX_READ_BYTES = 2 * 1024 * 1024 + 1024; // Safety cap (per-endpoint limit enforced in handler)

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_READ_BYTES) {
        req.destroy();
        resolve({ tooLarge: true, raw: '' });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      resolve({ tooLarge: false, raw: Buffer.concat(chunks).toString('utf8') });
    });
    req.on('error', err => reject(err));
  });
}

function buildQueryParams(req) {
  if (req.query && typeof req.query === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(req.query)) {
      out[k] = Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
    }
    return out;
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return Object.fromEntries(url.searchParams.entries());
  } catch {
    return {};
  }
}

export function toVercelHandler(netlifyHandler) {
  return async function vercelHandler(req, res) {
    let rawBody = '';
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      if (typeof req.body === 'string') {
        rawBody = req.body;
      } else if (Buffer.isBuffer(req.body)) {
        rawBody = req.body.toString('utf8');
      } else if (req.body && typeof req.body === 'object') {
        rawBody = JSON.stringify(req.body);
      } else {
        const read = await readRawBody(req);
        if (read.tooLarge) {
          res.statusCode = 413;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Payload too large.' }));
          return;
        }
        rawBody = read.raw;
      }
    }

    const event = {
      httpMethod: req.method || 'GET',
      path: (req.url || '/').split('?')[0],
      headers: req.headers || {},
      queryStringParameters: buildQueryParams(req),
      body: rawBody,
      isBase64Encoded: false
    };

    const result = await netlifyHandler(event);
    res.statusCode = result.statusCode || 200;

    if (result.headers) {
      for (const [key, value] of Object.entries(result.headers)) {
        if (value !== undefined && value !== null) {
          res.setHeader(key, String(value));
        }
      }
    }
    res.end(result.body || '');
  };
}
