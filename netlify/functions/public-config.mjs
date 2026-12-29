// GET /api/config
// Returns ONLY public, non-secret runtime configuration for the browser.
// Never exposes SUPABASE_SERVICE_ROLE_KEY, RATE_LIMIT_SALT, or TURNSTILE_SECRET_KEY.

import { handlePreflight, jsonResponse } from './_lib/http.mjs';
import { isBackendConfigured } from './_lib/supabase.mjs';
import { isTurnstileEnabled } from './_lib/turnstile.mjs';

export async function handler(event) {
  const pre = handlePreflight(event);
  if (pre) return pre;
  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { error: 'Method not allowed.' }, event);
  }

  const configured = isBackendConfigured();
  const turnstileSiteKey = isTurnstileEnabled() ? String(process.env.TURNSTILE_SITE_KEY || '').trim() : '';

  return jsonResponse(200, {
    configured,
    supabaseUrl: configured ? String(process.env.SUPABASE_URL).trim() : '',
    supabaseAnonKey: configured ? String(process.env.SUPABASE_ANON_KEY).trim() : '',
    turnstileSiteKey,
    privacyContact: String(process.env.PRIVACY_CONTACT_EMAIL || 'privacy@example.com').trim(),
    sessionWindowMinutes: 30,
    statsCacheSeconds: 15
  }, event, {
    'Cache-Control': 'public, max-age=60'
  });
}
