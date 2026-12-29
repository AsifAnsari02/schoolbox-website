// Shared HTTP response and request-parsing helpers for Netlify Functions.

const MAX_BODY_BYTES = 64 * 1024; // 64 KB cap for public endpoints
const MAX_ADMIN_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap for admin legacy JSON import

export function getCorsHeaders(event) {
  const configured = (process.env.ALLOWED_ORIGIN || '').trim();
  const reqOrigin = event?.headers?.origin || event?.headers?.Origin || '';
  let allowOrigin = configured || '';

  if (!allowOrigin && reqOrigin) {
    // Allow same-host origins (works for Netlify preview deploys and localhost)
    const host = event?.headers?.host || event?.headers?.Host || '';
    try {
      const parsed = new URL(reqOrigin);
      if (host && parsed.host === host) {
        allowOrigin = reqOrigin;
      }
    } catch {
      allowOrigin = '';
    }
  }

  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin'
  };
  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-SchoolBox-Session';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
  }
  return headers;
}

export function jsonResponse(statusCode, payload, event, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...getCorsHeaders(event),
      ...extraHeaders
    },
    body: JSON.stringify(payload)
  };
}

export function handlePreflight(event) {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: getCorsHeaders(event),
      body: ''
    };
  }
  return null;
}

export function parseJsonBody(event, { allowLarge = false } = {}) {
  const limit = allowLarge ? MAX_ADMIN_BODY_BYTES : MAX_BODY_BYTES;
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : String(event.body || '');

  if (Buffer.byteLength(raw, 'utf8') > limit) {
    return { error: 'Payload too large.', statusCode: 413 };
  }
  if (!raw.trim()) {
    return { data: {} };
  }
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { error: 'JSON body must be an object.', statusCode: 400 };
    }
    return { data };
  } catch {
    return { error: 'Malformed JSON body.', statusCode: 400 };
  }
}

export function getHeader(event, name) {
  const lower = name.toLowerCase();
  const headers = event?.headers || {};
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      return String(headers[key] || '');
    }
  }
  return '';
}
