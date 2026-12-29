// POST /api/helpful
// Atomically toggles a helpful vote on an approved review using an HMAC-hashed
// random anonymous session token (no IP, no account, no identity stored).

import { handlePreflight, jsonResponse, parseJsonBody, getHeader } from './_lib/http.mjs';
import { getSupabaseAdmin } from './_lib/supabase.mjs';
import {
  hmacHash,
  getRateLimitSubjectHash,
  enforceRateLimit,
  sanitizeSessionId
} from './_lib/privacy.mjs';
import { isValidUuid } from './_lib/validation.mjs';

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

  const reviewId = String(parsed.data.reviewId || '').trim();
  if (!isValidUuid(reviewId)) {
    return jsonResponse(400, { error: 'Invalid review ID.' }, event);
  }

  const sessionToken = sanitizeSessionId(getHeader(event, 'x-schoolbox-session') || parsed.data.sessionId);
  if (!sessionToken) {
    return jsonResponse(400, { error: 'Missing anonymous session token.' }, event);
  }

  const subjectHash = getRateLimitSubjectHash(event, sessionToken);
  const rl = await enforceRateLimit(supabase, {
    bucketPrefix: 'helpful',
    subjectHash,
    maxRequests: 30,
    windowSeconds: 60
  });
  if (!rl.allowed) {
    return jsonResponse(429, { error: 'Too many requests. Please slow down.' }, event);
  }

  const voterHash = hmacHash(sessionToken, 'helpful-vote');
  const { data, error } = await supabase.rpc('toggle_review_helpful', {
    p_review_id: reviewId,
    p_voter_hash: voterHash
  });

  if (error) {
    return jsonResponse(404, { error: 'Review not found or unavailable.' }, event);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return jsonResponse(200, {
    ok: true,
    helpfulCount: Number(row?.helpful_count ?? 0),
    voted: Boolean(row?.voted)
  }, event);
}
