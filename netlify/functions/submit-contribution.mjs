// POST /api/submit
// Handles anonymous public submissions for: review, salary, interview, school, report.
// All submissions default to status = 'pending' (reports: 'open') and require moderation.

import { handlePreflight, jsonResponse, parseJsonBody, getHeader } from './_lib/http.mjs';
import { getSupabaseAdmin } from './_lib/supabase.mjs';
import {
  hmacHash,
  getRateLimitSubjectHash,
  enforceRateLimit,
  sanitizeSessionId
} from './_lib/privacy.mjs';
import {
  validateReviewInput,
  validateSalaryInput,
  validateInterviewInput,
  validateSchoolInput,
  validateReportInput
} from './_lib/validation.mjs';
import { verifyTurnstileToken } from './_lib/turnstile.mjs';

const TABLE_MAP = {
  review: 'reviews',
  salary: 'salary_submissions',
  interview: 'interview_submissions',
  school: 'schools',
  report: 'content_reports'
};

const VALIDATOR_MAP = {
  review: validateReviewInput,
  salary: validateSalaryInput,
  interview: validateInterviewInput,
  school: validateSchoolInput,
  report: validateReportInput
};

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
  if (parsed.error) {
    return jsonResponse(parsed.statusCode, { error: parsed.error }, event);
  }
  const body = parsed.data;

  // Silent honeypot check for automated spam bots
  if (body.websiteUrl || body.website_url) {
    return jsonResponse(200, {
      ok: true,
      status: 'pending',
      message: 'Submission received and queued for review.'
    }, event);
  }

  const type = String(body.type || '').trim();
  const table = TABLE_MAP[type];
  const validator = VALIDATOR_MAP[type];
  if (!table || !validator) {
    return jsonResponse(400, { error: 'Invalid contribution type.' }, event);
  }

  // Optional Turnstile verification (active only when TURNSTILE_SECRET_KEY is set)
  const turnstile = await verifyTurnstileToken(body.turnstileToken);
  if (!turnstile.ok) {
    return jsonResponse(400, { error: turnstile.error }, event);
  }

  const sessionToken = sanitizeSessionId(getHeader(event, 'x-schoolbox-session') || body.sessionId);
  const subjectHash = getRateLimitSubjectHash(event, sessionToken || '');

  // Rate limit: max 8 contributions per 15 minutes per ephemeral bucket
  const rl = await enforceRateLimit(supabase, {
    bucketPrefix: `submit:${type}`,
    subjectHash,
    maxRequests: type === 'report' ? 10 : 6,
    windowSeconds: 15 * 60
  });
  if (!rl.allowed) {
    return jsonResponse(429, {
      error: rl.error || 'Too many submissions in a short period. Please wait a few minutes and try again.'
    }, event);
  }

  const validated = validator(body);
  if (validated.error) {
    return jsonResponse(400, { error: validated.error }, event);
  }

  // Verify referenced school exists and is approved for child contributions
  if (type === 'review' || type === 'salary' || type === 'interview') {
    const { data: schoolRow, error: schErr } = await supabase
      .from('schools')
      .select('id, status')
      .eq('id', validated.data.school_id)
      .maybeSingle();

    if (schErr || !schoolRow || schoolRow.status !== 'approved') {
      return jsonResponse(400, { error: 'Selected school is not available for contributions.' }, event);
    }
  }

  // Pseudonymous abuse-prevention hash (HMAC of random token or subject hash; never raw IP/email)
  const submissionTokenHash = sessionToken
    ? hmacHash(sessionToken, `submission:${type}`)
    : hmacHash(subjectHash, `submission-fallback:${type}`);

  // Rapid duplicate suppression (same pseudonymous token + same type within 60 seconds)
  const duplicateSince = new Date(Date.now() - 60 * 1000).toISOString();
  const { count: recentDup } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('submission_token_hash', submissionTokenHash)
    .gte('created_at', duplicateSince);

  if ((recentDup || 0) >= 1) {
    return jsonResponse(429, {
      error: 'Duplicate rapid submission detected. Please wait a minute before submitting again.'
    }, event);
  }

  const insertRow = {
    ...validated.data,
    submission_token_hash: submissionTokenHash,
    status: type === 'report' ? 'open' : 'pending'
  };
  if (type !== 'report') {
    insertRow.is_sample = false;
  }

  const { data: created, error: insertErr } = await supabase
    .from(table)
    .insert(insertRow)
    .select('id, status')
    .single();

  if (insertErr) {
    return jsonResponse(500, { error: 'Could not save your submission right now. Please try again.' }, event);
  }

  return jsonResponse(201, {
    ok: true,
    id: created.id,
    status: created.status,
    message: type === 'report'
      ? 'Report received. Our moderators will review this item.'
      : 'Submitted anonymously! It is pending moderation and will appear publicly once approved.'
  }, event);
}
