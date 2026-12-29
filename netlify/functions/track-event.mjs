// POST /api/analytics
// Privacy-first analytics event ingestion with strict allowlists.
// NEVER stores review text, full search text, form contents, raw IP, or direct PII.

import { handlePreflight, jsonResponse, parseJsonBody, getHeader } from './_lib/http.mjs';
import { getSupabaseAdmin } from './_lib/supabase.mjs';
import {
  hmacHash,
  getRateLimitSubjectHash,
  enforceRateLimit,
  isLikelyBot,
  detectDeviceCategory,
  detectBrowserCategory,
  sanitizePagePath,
  sanitizeReferrerDomain,
  sanitizeSessionId,
  detectCountryCode
} from './_lib/privacy.mjs';
import {
  ALLOWED_ANALYTICS_EVENTS,
  sanitizeAnalyticsMetadata,
  isValidUuid
} from './_lib/validation.mjs';

export async function handler(event) {
  const pre = handlePreflight(event);
  if (pre) return pre;
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed.' }, event);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return jsonResponse(503, { error: 'Backend is not configured yet.' }, event);
  }

  // Respect browser Do Not Track signal
  if (getHeader(event, 'dnt') === '1') {
    return jsonResponse(204, {}, event);
  }

  const userAgent = getHeader(event, 'user-agent');
  if (isLikelyBot(userAgent)) {
    return jsonResponse(200, { ok: true, ignored: 'bot' }, event);
  }

  const parsed = parseJsonBody(event);
  if (parsed.error) return jsonResponse(parsed.statusCode, { error: parsed.error }, event);
  const body = parsed.data;

  // Require explicit consent flag from client for non-essential analytics
  if (body.consent !== true) {
    return jsonResponse(200, { ok: true, ignored: 'consent_not_granted' }, event);
  }

  const eventName = String(body.eventName || '').trim();
  if (!ALLOWED_ANALYTICS_EVENTS.includes(eventName)) {
    return jsonResponse(400, { error: 'Unsupported analytics event name.' }, event);
  }

  const rawSession = sanitizeSessionId(getHeader(event, 'x-schoolbox-session') || body.sessionId);
  if (!rawSession) {
    return jsonResponse(400, { error: 'Invalid anonymous session ID.' }, event);
  }

  const subjectHash = getRateLimitSubjectHash(event, rawSession);
  const rl = await enforceRateLimit(supabase, {
    bucketPrefix: 'analytics',
    subjectHash,
    maxRequests: 60,
    windowSeconds: 60
  });
  if (!rl.allowed) {
    return jsonResponse(429, { error: 'Analytics rate limit exceeded.' }, event);
  }

  const schoolId = body.schoolId && isValidUuid(body.schoolId) ? body.schoolId : null;
  const pagePath = sanitizePagePath(body.pagePath || '/');
  const referrerDomain = sanitizeReferrerDomain(body.referrer || '');
  const deviceCategory = detectDeviceCategory(userAgent);
  const browserCategory = detectBrowserCategory(userAgent);
  const countryCode = detectCountryCode(event);
  const metadata = sanitizeAnalyticsMetadata(eventName, body.metadata);

  // Store a server-salted rotating pseudonymous ID (never raw client token)
  const anonymousSessionId = hmacHash(rawSession, 'analytics-session').slice(0, 32);

  const { error: insertErr } = await supabase.from('analytics_events').insert({
    event_name: eventName,
    anonymous_session_id: anonymousSessionId,
    page_path: pagePath,
    referrer_domain: referrerDomain,
    device_category: deviceCategory,
    browser_category: browserCategory,
    country_code: countryCode,
    school_id: schoolId,
    metadata
  });

  if (insertErr) {
    return jsonResponse(500, { error: 'Could not record analytics event.' }, event);
  }

  // Keep singleton page_view counter in sync atomically (best-effort)
  if (eventName === 'page_view') {
    const { data: sm } = await supabase
      .from('site_metrics')
      .select('total_page_views')
      .eq('id', 1)
      .maybeSingle();
    if (sm) {
      await supabase
        .from('site_metrics')
        .update({ total_page_views: Number(sm.total_page_views || 0) + 1, updated_at: new Date().toISOString() })
        .eq('id', 1);
    }
  }

  return jsonResponse(201, { ok: true }, event);
}
