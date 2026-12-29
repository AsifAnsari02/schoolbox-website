# SchoolBox Privacy Policy

> **Status: Operational Draft — Legal Review Required Before Public Launch.**
> This document describes how SchoolBox handles data as implemented in this codebase. It is not a legal compliance certification. Before public launch, the site operator must review this policy against applicable Indian privacy laws, including the **Digital Personal Data Protection (DPDP) Act** and rules in force at launch.

**Last updated:** 2026-12-29  
**Operator contact (placeholder):** `privacy@example.com` (configure via `PRIVACY_CONTACT_EMAIL`)

---

## 1. Data We Collect

1. **Voluntary Anonymous Contributions**
   - Reviews (school, role, tenure label, title, numeric ratings, pros, cons, optional advice, recommendation flag).
   - Salary submissions (school, role, years of experience, annual CTC in INR Lakhs, optional perks).
   - Interview experiences (school, role, difficulty, outcome, process summary, questions asked).
   - Missing-school suggestions (name, city, state, board, school type, student-teacher ratio, fee tier).
   - Content reports (target item ID/type, reason, optional short details).
2. **Essential Operational Counters**
   - **Total visits (sessions):** Incremented server-side once per qualifying session (30-minute inactivity window) using a server-salted HMAC hash of a random browser-generated token.
   - **Live visitors (approximate):** Powered by ephemeral **Supabase Realtime Presence** using a random per-tab key that expires on tab close/disconnect and is never stored permanently or displayed publicly.
3. **Optional Privacy-First Analytics (Consent-Based)**
   - Sent **only** after the visitor clicks *Allow Analytics* and when the browser does not send `DNT: 1`.
   - Includes event type (allowlisted), UTC timestamp, sanitized page path (query strings and fragments removed), optional referrer domain (hostname only), coarse device/browser category, optional 2-letter edge country code (if supplied by Netlify), school ID for school-related events, strictly allowlisted non-identifying metadata, and a rotating server-salted pseudonymous session hash.
4. **Abuse-Prevention & Security Data**
   - Temporary expiring rate-limit bucket keys computed via server-salted HMAC-SHA256 (raw IP addresses are **not** stored in the database or analytics tables).
   - Temporary submission token hashes used to suppress rapid duplicate submissions (60-second window) and helpful-vote hashes to deduplicate votes.
5. **Moderator / Admin Accounts Only**
   - Email and password managed by Supabase Auth exclusively for authorized moderators/admins listed in `public.admin_users`. Public reviewers never register or sign in.

## 2. Data We Deliberately Do Not Collect

- No public reviewer accounts, names, emails, phone numbers, or social profiles.
- No raw IP addresses written to application or analytics tables.
- No device fingerprinting, cross-site tracking, advertising pixels, or sale/sharing of visitor data for marketing.
- No precise GPS or street-level geolocation.
- No keystrokes, full search query strings, form contents, passwords, or review prose inside analytics events.

## 3. How Anonymous Submissions Work — And Their Limitations

"Anonymous" on SchoolBox means we do not ask contributors for identifying profile fields and we do not publish a reviewer identity.

However, **no internet service can guarantee absolute anonymity**:
- **Infrastructure logs:** Netlify (frontend & serverless functions) and Supabase (PostgreSQL & Realtime) may process IP addresses, TLS metadata, and standard request headers inside their routine platform/security logs under their own privacy policies.
- **Optional bot protection:** If the site operator enables **Cloudflare Turnstile** (`TURNSTILE_SECRET_KEY`), Turnstile evaluates browser signals to distinguish automated bots from humans (our server intentionally omits the client IP from the `siteverify` call).
- **Self-disclosed content:** If a contributor includes their own name, phone number, exact timetable, or uniquely identifiable incident inside free-text review fields, readers could infer who wrote it.

## 4. Browser Storage Used

| Key | Purpose | Type |
| --- | --- | --- |
| `schoolbox_prefs_v1` | Bookmarked schools (`savedIds`), compare list (`compareIds`), UI helpful-vote hint | Personal UI preference (local only) |
| `schoolbox_consent_v1` | Stores `"granted"` or `"denied"` for optional analytics | Consent choice |
| `schoolbox_session_v1` | Random UUID rotating after 30-min inactivity or 24 hours max | Non-identifying ephemeral session token |

No shared schools, reviews, salaries, or interviews are stored in `localStorage` as the source of truth after backend setup.

## 5. Third-Party Providers

- **Netlify** — Static hosting, CDN, edge security headers, and serverless Functions (`/api/*`).
- **Supabase** — Managed PostgreSQL database, Row Level Security, Supabase Auth (admins only), and ephemeral Realtime Presence.
- **Cloudflare Turnstile (optional, disabled unless configured)** — Privacy-conscious anti-abuse challenge on submission forms.
- **CDNs loaded in browser** — Tailwind CSS, Chart.js, Lucide Icons, Google Fonts (`Inter`), and `@supabase/supabase-js`.

## 6. Retention & Deletion Policy

- **Rate-limit buckets (`rate_limits`):** Expire within 1–15 minutes and are cleared by retention purge.
- **Visit session hashes (`analytics_sessions`):** Purged after **7 days** of inactivity.
- **Submission token hashes (`submission_token_hash`):** Cleared (`NULL`) after **30 days** via `purge_expired_privacy_data`.
- **Raw analytics events (`analytics_events`):** Retained for up to **365 days**, then deleted via retention purge.
- **Daily aggregates (`daily_site_metrics`):** Aggregate non-identifying counts retained for long-term trend analysis.
- **Content removal requests:** Any visitor or school representative may flag a submission using the in-app **Report** button or email `privacy@example.com` (operator placeholder) to request moderation review or deletion.
- **Consent withdrawal:** Visitors may click **Analytics Consent** in the footer at any time to switch to *Decline Optional*.
