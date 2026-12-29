// Optional Cloudflare Turnstile verification.
// Active ONLY when TURNSTILE_SECRET_KEY is configured in server env vars.

export function isTurnstileEnabled() {
  const secret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  return Boolean(secret && !secret.includes('REPLACE_WITH_'));
}

export async function verifyTurnstileToken(token) {
  if (!isTurnstileEnabled()) {
    return { ok: true, skipped: true };
  }
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'Please complete the human verification challenge.' };
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', process.env.TURNSTILE_SECRET_KEY.trim());
    form.set('response', cleanToken);
    // Note: Intentionally omitting client IP to minimize data shared with Turnstile.

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });
    if (!res.ok) {
      return { ok: false, error: 'Verification service temporarily unavailable.' };
    }
    const result = await res.json();
    if (!result?.success) {
      return { ok: false, error: 'Verification challenge failed. Please try again.' };
    }
    return { ok: true, skipped: false };
  } catch {
    return { ok: false, error: 'Verification service temporarily unavailable.' };
  }
}
