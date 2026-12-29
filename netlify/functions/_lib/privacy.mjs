// Privacy-preserving helpers: HMAC hashing (no raw IP storage), bot detection,
// coarse device/browser categorization, URL/referrer sanitization, DB rate limiting.

import crypto from 'node:crypto';
import { getHeader } from './http.mjs';

const FALLBACK_SALT = crypto.randomBytes(32).toString('hex');

function getSalt() {
  const envSalt = (process.env.RATE_LIMIT_SALT || '').trim();
  if (envSalt && !envSalt.includes('REPLACE_WITH_')) return envSalt;
  return FALLBACK_SALT;
}

export function hmacHash(value, purpose = 'generic') {
  return crypto
    .createHmac('sha256', getSalt())
    .update(`${purpose}:${String(value || '')}`)
    .digest('hex');
}

export function getRateLimitSubjectHash(event, sessionToken = '') {
  // Uses Netlify/standard edge IP transiently ONLY to compute an expiring HMAC bucket key.
  // The raw IP address is NEVER logged, returned, or stored in the database.
  const forwarded = getHeader(event, 'x-nf-client-connection-ip') ||
                    getHeader(event, 'x-forwarded-for').split(',')[0].trim() ||
                    getHeader(event, 'x-real-ip') ||
                    '';
  const basis = forwarded || sessionToken || 'anonymous-fallback';
  return hmacHash(basis, 'rate-limit');
}

export async function enforceRateLimit(supabase, { bucketPrefix, subjectHash, maxRequests, windowSeconds }) {
  const bucketKey = `${bucketPrefix}:${subjectHash.slice(0, 40)}`;
  const { data, error } = await supabase.rpc('check_and_increment_rate_limit', {
    p_bucket_key: bucketKey,
    p_max_requests: maxRequests,
    p_window_seconds: windowSeconds
  });

  if (error) {
    // Fail closed for abuse-sensitive writes if DB check errors unexpectedly
    return { allowed: false, remaining: 0, resetAt: null, error: 'Rate limit service unavailable.' };
  }
  const row = Array.isArray(data) ? data[0] : data;
  return {
    allowed: Boolean(row?.allowed),
    remaining: Number(row?.remaining ?? 0),
    resetAt: row?.reset_at || null
  };
}

export function isLikelyBot(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua || ua.length < 8) return true;
  return /\b(bot|crawler|spider|slurp|bingpreview|lighthouse|pingdom|uptime|headlesschrome|puppeteer|playwright|python-requests|curl\/|wget\/|go-http-client|scrapy|semrush|ahrefs|mj12bot|yandexbot|bytespider|petalbot)\b/.test(ua);
}

export function detectDeviceCategory(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua) return 'unknown';
  if (/(ipad|tablet|playbook|silk)|(android(?!.*mobile))/.test(ua)) return 'tablet';
  if (/(mobi|iphone|ipod|android|blackberry|iemobile|opera mini)/.test(ua)) return 'mobile';
  return 'desktop';
}

export function detectBrowserCategory(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua) return 'unknown';
  if (ua.includes('edg/')) return 'edge';
  if (ua.includes('firefox/')) return 'firefox';
  if (ua.includes('chrome/') && !ua.includes('chromium')) return 'chrome';
  if (ua.includes('safari/') && !ua.includes('chrome/')) return 'safari';
  return 'other';
}

export function sanitizePagePath(rawPath) {
  const s = String(rawPath || '/').trim();
  // Strip query strings and fragments to prevent leaking tokens/search terms
  const noQuery = s.split('?')[0].split('#')[0];
  const normalized = noQuery.startsWith('/') ? noQuery : `/${noQuery}`;
  const cleaned = normalized.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 120);
  return cleaned || '/';
}

export function sanitizeReferrerDomain(rawReferrer) {
  if (!rawReferrer) return null;
  try {
    const parsed = new URL(String(rawReferrer).trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').slice(0, 120);
    return /^[a-z0-9.-]+$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

export function sanitizeSessionId(raw) {
  const s = String(raw || '').trim();
  // Accepts client-generated random UUID or alphanumeric token (no emails/spaces/PII)
  if (/^[a-zA-Z0-9_-]{12,64}$/.test(s)) return s;
  return null;
}

export function detectCountryCode(event) {
  // Uses optional coarse edge country headers (Vercel or Netlify) only if provided
  const raw = (
    getHeader(event, 'x-vercel-ip-country') ||
    getHeader(event, 'x-country') ||
    ''
  ).trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(raw)) return raw;
  try {
    const nfGeo = getHeader(event, 'x-nf-geo');
    if (nfGeo) {
      const parsed = JSON.parse(Buffer.from(nfGeo, 'base64').toString('utf8'));
      const code = String(parsed?.country?.code || '').toUpperCase();
      if (/^[A-Z]{2}$/.test(code)) return code;
    }
  } catch {
    // Ignore malformed geo header
  }
  return null;
}
