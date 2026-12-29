# SchoolBox — Implementation Plan & Architecture

This document records the audit of the existing static SchoolBox website and defines the architecture, database schema, security/privacy model, migration path, deployment requirements, and testing plan for converting it into a multi-user web application backed by **Supabase (PostgreSQL)** and **Netlify**.

---

## 1. Existing Architecture Audit

### 1.1 Files Present (Baseline)
| File | Size | Purpose |
| --- | --- | --- |
| `index.html` | ~590 KB | Single-file application (HTML, CSS, vanilla JS, and 4 base64-encoded campus/hero images). |
| `netlify.toml` | 199 B | Static publish (`publish = "."`) with basic headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`). |
| `vercel.json` | 50 B | `cleanUrls: true`, `trailingSlash: false`. |
| `robots.txt` | 23 B | `User-agent: *`, `Allow: /`. |
| `README.md` | 1.35 KB | Static deployment instructions for Netlify Drop, Vercel, and GitHub Pages. |

No framework, bundler, `package.json`, `.gitignore`, `.env.example`, or backend directory exists in the baseline. External browser dependencies are loaded via CDN:
- Tailwind CSS `3.4.17` (`cdn.tailwindcss.com`)
- Chart.js `4.4.1` (`cdn.jsdelivr.net`)
- Lucide Icons `0.460.0` (`unpkg.com`)
- Google Fonts (`Inter`)

### 1.2 Data Model & `localStorage` Usage (Baseline)
- Single key: `schoolbox_app_state_v1` storing the entire state object:
  - `schools[]`: `id`, `name`, `city`, `state`, `board`, `type`, `established`, `ratio`, `feeTier`, `img` (base64 data URI), `tags[]`, `principalApprove`, `about`.
  - `reviews[]`: `id`, `schoolId`, `role`, `tenure`, `title`, `rating`, `subs{ wlb, sal, mgmt, infra, growth }`, `pros`, `cons`, `advice`, `recommend`, `helpful`, `date`.
  - `salaries[]`: `id`, `schoolId`, `role`, `exp`, `ctc` (INR Lakhs/yr), `perks`.
  - `interviews[]`: `id`, `schoolId`, `role`, `difficulty`, `outcome`, `process`, `questions`, `date`.
  - `savedIds[]`: user bookmarked school IDs (personal preference).
  - `compareIds[]`: up to 3 school IDs selected for comparison (personal preference).
  - `helpfulVoted[]`: review IDs marked helpful by the browser.
- **All baseline records are illustrative demo data** (`DEFAULT_STATE`: 8 schools, 10 reviews, 23 salaries, 6 interviews). None represent verified real-world user submissions.

### 1.3 Forms, Views, Filters, Counters & Handlers (Baseline)
- **Views**: `view-explore`, `view-detail` (subtabs: `overview`, `reviews`, `salaries`, `interviews`), `view-reviews`, `view-salaries` (includes interactive CTC estimator & Chart.js bar chart), `view-interviews`, `view-compare` (up to 3 schools + Chart.js bar chart).
- **Forms**:
  - `reviewForm` (`#reviewModal`): school, role, tenure, title (max 80), overall star rating (1–5), 5 sub-ratings (1–5), pros, cons, optional advice, recommend checkbox.
  - `salaryForm` (`#salaryModal`): school, role (PRT/TGT/PGT/Coordinator/Principal/Counsellor/Lab Assistant), exp (0–40), annual CTC in ₹ Lakhs (1–60, step 0.1), perks.
  - `interviewForm` (`#interviewModal`): school, role, difficulty (Easy/Medium/Hard), outcome (Selected/Pending/Not Selected), process, questions.
  - `schoolForm` (`#schoolModal`): name, city, state, board (CBSE/ICSE/IB/State), type (Day/Day-cum-Boarding/Boarding), student-teacher ratio, fee tier (Affordable/Moderate/Premium).
- **Filters & Sorting**:
  - Explore: `heroSearchInput`, `heroCitySelect`, `filterBoard`, `filterType`, `filterMinRating`, `filterSavedOnly`, `sortSelect`, hero quick-filter chips.
  - Global Reviews: `globalRevSearch`, `globalRevRole`, `globalRevSort`.
  - Global Salaries: `salFilterRole`, estimator controls (`estRole`, `estCityTier`, `estExp`).
  - Global Interviews: `globalIntSearch`, `globalIntDiff`, `globalIntOutcome`.
- **Counters & KPIs**: `kpiSchools`, `kpiReviews`, `kpiAvgSalary`, `kpiInterviews`, `savedCountLabel`, `sidebarCompareCount`, `compareNavBadge`, `compareMobileBadge`, detail tab counts.
- **Footer Actions**: `importJsonBtn`, `exportJsonBtn`, `resetDataBtn` (must be removed/moved so public visitors cannot mutate shared state).
- **Issues Found During Audit**:
  1. `localStorage` is browser-local — submissions are never shared across visitors.
  2. `showToast(msg)` used `el.innerHTML = \`<span>${msg}</span>\`` — stored/reflected XSS vector when displaying user-entered school names. Must switch to `textContent`.
  3. Hero copy claimed `"verified teacher salary bands"` despite no verification workflow. Must revise to `"community-reported teacher salary bands"`.
  4. Duplicate base64 images stored inside every school record would bloat PostgreSQL rows. Must map to compact `image_key` identifiers (`campus_1`, `campus_2`, `campus_3`).
  5. No moderation, rate limiting, spam protection, analytics, total visits, live presence, privacy policy, or admin area.

---

## 2. Proposed Target Architecture

Smallest maintainable stack compatible with the existing zero-framework site and Netlify hosting:

- **Frontend (Static HTML/CSS/ES Modules, Zero Build Required)**:
  - `index.html` — existing SchoolBox UI preserved, upgraded to read approved public records from Supabase read-only views and write via Netlify Functions.
  - `admin.html` + `js/admin.js` — protected Moderator/Admin console (Supabase Auth + server-verified `admin_users` lookup) for moderation queue, analytics dashboard, CSV exports, legacy JSON import preview/commit, and audit log.
  - `privacy.html` — plain-language Privacy Notice matching `PRIVACY_POLICY.md`.
  - `js/config.js` — fetches runtime public config from `/api/config` (never secrets).
  - `js/supabase-client.js` — read-only `@supabase/supabase-js` v2 client (anon key only) for approved public views and ephemeral **Supabase Realtime Presence** (`schoolbox:live_visitors`).
  - `js/privacy-analytics.js` — consent manager, rotating anonymous session ID (30-min inactivity window, 24-hour max rotation), deduplicated event sender, visit recorder.
- **Trusted Server Layer (`netlify/functions/`, mapped via `/api/*`)**:
  - `public-config.mjs` (`GET /api/config`) — exposes only public env vars (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, optional `TURNSTILE_SITE_KEY`, privacy contact) and `configured` flag.
  - `submit-contribution.mjs` (`POST /api/submit`) — validates, sanitizes, rate-limits, checks honeypot & optional Turnstile, hashes abuse-prevention token via HMAC-SHA256, forces `status = 'pending'`, inserts into Postgres. Handles `review`, `salary`, `interview`, `school`, and `report`.
  - `toggle-helpful.mjs` (`POST /api/helpful`) — atomic helpful vote toggle using HMAC-hashed anonymous session token.
  - `track-event.mjs` (`POST /api/analytics`) — allowlist-only, consent-aware analytics ingestion (strips query strings/fragments, referrer domain only, coarse device/browser category, no raw IP, no form/review text).
  - `visit.mjs` (`POST /api/visit`) — atomic session-based total visit counter (30-minute inactivity window, basic bot UA filtering, rate limiting).
  - `site-stats.mjs` (`GET /api/stats`) — read-only aggregate counters cached briefly (`max-age=15`).
  - `admin-api.mjs` (`/api/admin`) — requires valid Supabase Auth JWT **and** server-side membership in `admin_users`. Handles moderation actions (with audit log), analytics aggregates, formula-safe CSV exports, legacy JSON import preview/commit, audit log reads, and expired-data retention purges.
- **Database (`supabase/migrations/`)**:
  - Supabase PostgreSQL with Row Level Security enabled on every table.
  - Public read-only SQL views excluding internal/moderation columns.
  - Atomic `SECURITY DEFINER` RPCs executable only by `service_role`.
  - Supabase Auth used **exclusively** for moderators/admins. Public visitors never register or share email/name/phone.

### Data Flow Diagram

```mermaid
flowchart LR
  Visitor["Public Browser"] -->|Read approved views (anon key)| SupaViews["Supabase Public Views"]
  Visitor -->|Ephemeral Presence| SupaRT["Supabase Realtime Presence"]
  Visitor -->|POST /api/submit, /visit, /analytics, /helpful| NF["Netlify Functions (server-side validation + rate limit)"]
  NF -->|service_role key (env only)| SupaDB["Supabase Postgres + RLS + RPCs"]
  Admin["Admin Browser (admin.html)"] -->|Email/Password Auth| SupaAuth["Supabase Auth (JWT)"]
  Admin -->|Bearer JWT -> /api/admin| NF
```

---

## 3. Database Schema & Relationships

Defined in `supabase/migrations/0001_initial_schema.sql` (see `DATA_DICTIONARY.md` for every column and privacy classification):

- `schools` (1) ──< `reviews` (N)
- `schools` (1) ──< `salary_submissions` (N)
- `schools` (1) ──< `interview_submissions` (N)
- `schools` (1) ──< `analytics_events` (N, nullable `ON DELETE SET NULL`)
- `reviews` (1) ──< `review_helpful_votes` (N)
- `content_reports` (polymorphic `target_type`, `target_id`)
- `admin_users` (PK -> `auth.users(id)`)
- `moderation_audit_log` (references `auth.users(id)` `ON DELETE SET NULL`)
- `site_metrics` (singleton row `id = 1`: `total_visits`, `total_page_views`)
- `analytics_sessions` (internal session-hash window table for deduplicated visit counting)
- `daily_site_metrics` (server-aggregated daily metrics)
- `rate_limits` (expiring HMAC-bucketed rate limit counters; no raw IP)

Public views (`0002_rls_and_functions.sql`): `public_schools`, `public_reviews`, `public_salaries`, `public_interviews`, `public_site_stats`.

---

## 4. Security & Privacy Model

- **Zero Secrets in Client/Git**: Only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and optional `TURNSTILE_SITE_KEY` ever reach the browser via `/api/config`. `SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_SALT`, and `TURNSTILE_SECRET_KEY` live strictly in Netlify server environment variables.
- **Strict RLS**: Every table has `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`. `anon` has **no** direct table write access and **no** read access to pending/rejected rows, moderation fields, `analytics_events`, `analytics_sessions`, `rate_limits`, `moderation_audit_log`, or `admin_users`.
- **Server-Side Moderation Auth**: Every `/api/admin` call validates the JWT via `supabaseAdmin.auth.getUser(token)` and checks `admin_users` membership in Postgres. Frontend UI visibility is never trusted.
- **Anonymous Identity**: No name, email, phone, account, social handle, or device fingerprint is collected from public contributors. Abuse prevention and helpful-vote deduplication use server-salted HMAC-SHA256 hashes of random rotating tokens (or transient request header hash in expiring `rate_limits` buckets — never raw IP addresses in the database).
- **XSS & CSV Injection Defense**: All dynamic rendering uses `escapeHtml()` and `textContent`; CSV exports neutralize leading `=`, `+`, `-`, `@`, `\t`, `\r`.
- **Honest Transparency**: `PRIVACY_POLICY.md` and `privacy.html` disclose infrastructure log processing by Netlify/Supabase and do not claim absolute anonymity or legal certification. Operator legal review against India's DPDP framework is flagged as a launch prerequisite.
- **Consent Gate**: Essential operational metrics (visit count, ephemeral presence) are disclosed in the notice; optional behavior analytics (`analytics_events`) wait for visitor consent before firing.

---

## 5. Migration Plan (Existing Local Data -> Supabase)

1. Seed only clearly marked sample data (`is_sample = true`, `status = 'approved'`) via `supabase/migrations/0003_seed_sample_data.sql` using deterministic UUIDs (`ON CONFLICT DO NOTHING`).
2. Never auto-upload a visitor's `localStorage` data to the shared database.
3. Provide an **Admin-only JSON Import** tool inside `admin.html` (`import-preview` -> `import-commit`) that validates legacy `schoolbox_app_state_v1` exports, displays a preview, rejects malformed rows, prevents duplicates, and defaults imported user rows to `pending` (or admin-selected status with audit log).
4. After backend integration, `localStorage` stores only non-sensitive UI state (`schoolbox_prefs_v1`: `savedIds`, `compareIds`), analytics consent choice (`schoolbox_consent_v1`), and a short-lived rotating anonymous session token (`schoolbox_session_v1`).

---

## 6. Deployment & Environment Requirements

- Hosting: **Netlify** (`publish = "."`, `functions = "netlify/functions"`, `/api/*` redirects).
- Sensitive internal folders (`/supabase/*`, `/netlify/*`, `/tests/*`, `/.env*`, `/package*.json`) blocked via Netlify redirect rules (404).
- Required environment variables (see `.env.example`):
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` (server-only)
  - `RATE_LIMIT_SALT` (server-only, random 32+ bytes)
  - Optional: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `ALLOWED_ORIGIN`, `PRIVACY_CONTACT_EMAIL`
- Dependencies (`package.json`): `@supabase/supabase-js` (`2.49.4`).

---

## 7. Testing Plan

1. **Automated API/Validation Script**: `tests/verify-backend.mjs` (runs with Node 18+ against local `netlify dev` or live staging URL) covering validation, length limits, honeypot, rate limit, unauthorized `/api/admin` rejection, analytics allowlist, and CSV export headers.
2. **SQL RLS Verification Script**: `supabase/tests/rls_smoke_test.sql` verifying `anon` cannot read pending/rejected rows, cannot query `analytics_events`/`rate_limits`/`admin_users`, and cannot insert/update/delete tables directly.
3. **Manual QA Checklist**: `tests/QA_CHECKLIST.md` covering all 16 prompt test requirements (multi-browser visitor A -> pending -> admin approve -> visitor B sees it, live presence rise/fall & expiry, total visit dedup, secret-leak scan, Netlify deploy check).

---

## 8. Risks & Unresolved Assumptions

| Item | Risk / Assumption | Mitigation |
| --- | --- | --- |
| Live credentials | Supabase project, Netlify site, and Turnstile keys do not yet exist in this workspace. | Code cleanly degrades to clearly labeled **Preview Mode** (never fabricating live counts or pretending writes persisted). |
| Local runtime | Node.js, npm, git, and Python are not available in the authoring sandbox. | JS syntax and SQL files are carefully audited statically; automated tests are delivered ready to run once Node/Supabase CLI are installed. |
| Publishing root (`.`) | Netlify publishes non-dot files under `publish = "."` unless blocked or moved to `public/`. | Added 404 redirect rules for `/supabase/*`, `/tests/*`, `/netlify/*`, `/package*.json`; documented optional move to `public/` in `DEPLOYMENT_CHECKLIST.md`. |
| CDN assets | Tailwind CDN, Chart.js, Lucide, and `@supabase/supabase-js` load from third-party CDNs. | Pinned exact versions; recommended migrating to local vendored assets/SRI before high-traffic launch. |
| Free-tier quotas | Supabase Realtime Presence & Edge/Netlify Function invocations have monthly limits. | Documented in `DEPLOYMENT_CHECKLIST.md`; heartbeat/presence uses lightweight single channel with zero DB writes. |
| DPDP / Legal | Legal text requires qualified review for India's DPDP Act & rules in force at launch. | Explicitly flagged in `PRIVACY_POLICY.md` and `DEPLOYMENT_CHECKLIST.md`. |
