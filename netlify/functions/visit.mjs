// POST /api/visit
// Atomically increments the persistent total visit counter once per qualifying
// session (30-minute inactivity window), with basic bot filtering & rate limiting.

import { handlePreflight, jsonResponse, parseJsonBody, getHeader } from './_lib/http.mjs';
import { getSupabaseAdmin } from './_lib/supabase.mjs';
import {
  hmacHash,
  getRateLimitSubjectHash,
  enforceRateLimit,
  isLikelyBot,
  sanitizeSessionId
} from './_lib/privacy.mjs';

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

  const parsed = parseJsonBody(event);
  if (parsed.error) return jsonResponse(parsed.statusCode, { error: parsed.error }, event);

  const userAgent = getHeader(event, 'user-agent');
  if (isLikelyBot(userAgent)) {
    const { data: stats } = await supabase
      .from('public_site_stats')
      .select('total_visits')
      .maybeSingle();
    return jsonResponse(200, {
      ok: true,
      totalVisits: Number(stats?.total_visits ?? 0),
      counted: false,
      filtered: 'bot'
    }, event);
  }

  const sessionToken = sanitizeSessionId(getHeader(event, 'x-schoolbox-session') || parsed.data.sessionId);
  if (!sessionToken) {
    return jsonResponse(400, { error: 'Invalid anonymous session token.' }, event);
  }

  const subjectHash = getRateLimitSubjectHash(event, sessionToken);
  const rl = await enforceRateLimit(supabase, {
    bucketPrefix: 'visit',
    subjectHash,
    maxRequests: 12,
    windowSeconds: 60
  });
  if (!rl.allowed) {
    return jsonResponse(429, { error: 'Too many requests.' }, event);
  }

  const sessionHash = hmacHash(sessionToken, 'site-visit-session');
  const { data, error } = await supabase.rpc('record_site_visit', {
    p_session_hash: sessionHash,
    p_inactivity_minutes: 30
  });

  if (error) {
    return jsonResponse(500, { error: 'Could not update visit counter.' }, event);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return jsonResponse(200, {
    ok: true,
    totalVisits: Number(row?.total_visits ?? 0),
    counted: Boolean(row?.counted),
    sessionWindowMinutes: 30
  }, event);
}
