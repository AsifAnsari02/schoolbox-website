# SchoolBox — Multi-User School Reviews, Salaries & Interviews

SchoolBox is a school-review platform inspired by Glassdoor and AmbitionBox, upgraded from a static `localStorage` demo into a **Supabase (PostgreSQL) + Netlify Functions** web application with:

- **Anonymous public contributions** (no account, name, email, phone, or IP stored in DB).
- **Moderation workflow** (`pending` → `approved` / `rejected` / `hidden` / `delete`) with audit log.
- **Persistent Total Visits counter** (atomic 30-minute session window, basic bot filtering).
- **Live Visitors indicator** (approximate active tabs via ephemeral Supabase Realtime Presence).
- **Consent-gated, privacy-first analytics** with protected Admin dashboard and CSV exports.
- **Legacy JSON import** (admin-only, validated, previewed, duplicate-safe).
- **Graceful Preview Mode** when backend environment variables are not yet configured (never fakes live counts or pretends writes persisted).

> **Note:** Seeded schools/reviews/salaries/interviews are clearly flagged with `is_sample = true` and a **Sample** badge. User submissions are unverified community contributions.

---

## Project Structure

- `index.html` — Public SchoolBox directory, school profiles, compare tool, CTC estimator, anonymous modals, consent banner, live/visit counters.
- `admin.html` & `js/admin.js` — Protected Moderator/Admin console (Supabase Auth + server-verified `admin_users`).
- `privacy.html` — In-app plain-language Privacy Notice.
- `js/config.js` — Loads public runtime config from `/api/config`.
- `js/supabase-client.js` — Read-only `@supabase/supabase-js` client (`2.49.4`) + Realtime Presence.
- `js/privacy-analytics.js` — Rotating anonymous session token, consent gate, deduplicated analytics.
- `netlify/functions/` — Trusted serverless endpoints (`public-config`, `submit-contribution`, `toggle-helpful`, `track-event`, `visit`, `site-stats`, `admin-api`) and shared `_lib/` modules.
- `supabase/migrations/` — Version-controlled PostgreSQL schema, RLS/views/RPCs, and idempotent sample seed.
- `supabase/tests/rls_smoke_test.sql` — Rollback-safe SQL test verifying RLS and column protections.
- `tests/verify-backend.mjs` & `tests/QA_CHECKLIST.md` — Automated HTTP checks and full manual QA checklist.
- Documentation: `IMPLEMENTATION_PLAN.md`, `DATA_DICTIONARY.md`, `PRIVACY_POLICY.md`, `DEPLOYMENT_CHECKLIST.md`.

---

## Exact Dependencies

- `@supabase/supabase-js`: `2.49.4` (also pinned on CDN in HTML).
- Browser CDN assets: Tailwind CSS `3.4.17`, Chart.js `4.4.1`, Lucide `0.460.0`.
- Runtime: Node.js `>=18.18.0` for Netlify Functions and `tests/verify-backend.mjs`.

---

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Fill in your Supabase project credentials and a generated `RATE_LIMIT_SALT` (`openssl rand -hex 32`). Never commit `.env`.
3. **Apply Supabase migrations** (`0001`, `0002`, `0003`) in Supabase SQL Editor or via `supabase db push`.
4. **Run locally with Netlify CLI:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:8888`.
   - Public site: `http://localhost:8888/`
   - Privacy notice: `http://localhost:8888/privacy.html`
   - Admin console: `http://localhost:8888/admin.html`

> Opening `index.html` directly via `file://` or a plain static server works in **Preview Mode** (sample data, clearly labeled; writes and live counters remain disabled).

---

## Exporting & Analyzing Data (Python, R, Power BI, Excel)

1. Sign in to `/admin.html` as an **admin** (not just `moderator`).
2. Open **Analytics & Exports**, select a date range, and click any CSV export button:
   - `CSV: Daily Aggregates` — `daily_site_metrics` (no identifiers).
   - `CSV: Raw Events` — `analytics_events` (pseudonymous rotating hash only; no raw IP, no review text).
   - `CSV: Approved Reviews`, `CSV: Salaries`, `CSV: Interviews` — safe numeric/categorical columns (formula-injection protected).
3. Load directly into your tool of choice:
   - **Python (pandas):** `pd.read_csv("schoolbox-aggregates-....csv", parse_dates=["metric_date"])`
   - **R:** `readr::read_csv("schoolbox-aggregates-....csv")`
   - **Excel / Power BI:** *Get Data → From Text/CSV* (UTF-8).
4. For direct read-only SQL analytics in BI tools, create a **dedicated read-only Postgres role** granted `SELECT` only on `public_schools`, `public_reviews`, `public_salaries`, `public_interviews`, and `daily_site_metrics` — **never** put `service_role` or admin credentials in browser code or shared dashboards.

---

## Troubleshooting

- **Amber badge "Preview Mode (Sample Data — Backend Not Configured)"**: `/api/config` returned `configured: false`. Check `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env` / Netlify env vars, or ensure you run `npm run dev` (Netlify CLI), not `python -m http.server`.
- **Live Visitors shows `—`**: Verify Realtime is enabled in your Supabase project and no CSP/ad-blocker blocks `wss://*.supabase.co`.
- **Admin login succeeds but shows `Insufficient permissions`**: Add the user's Auth UUID to `public.admin_users` with role `'admin'` or `'moderator'`.
- **429 Too many submissions / Duplicate rapid submission**: Server-side rate limiting / 60-second duplicate suppression is working. Wait a minute before retrying.
- **Turnstile challenge fails**: Confirm both `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` match your Cloudflare widget and current domain.

---

## Deployment: GitHub + Vercel (Primary)

1. **Publish to GitHub:**
   - Create a new repository on GitHub (public or private).
   - Ensure `.env` is NOT committed (`.gitignore` already excludes `.env`, `.env.*`, exports, and `node_modules/`).
   - Push this folder to the `main` branch (`git init`, `git add .`, `git commit -m "Initial SchoolBox release"`, `git remote add origin <REPO_URL>`, `git push -u origin main`).
2. **Deploy from Vercel:**
   - Go to https://vercel.com/new and import your GitHub repository.
   - Keep **Framework Preset** = `Other`, **Root Directory** = `./`, **Build Command** = *(empty)*.
   - Add Environment Variables in **Project Settings → Environment Variables** (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_SALT`, `PRIVACY_CONTACT_EMAIL`, `ALLOWED_ORIGIN`, and optional `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`).
   - Click **Deploy**. All `/api/*` endpoints run via Vercel Serverless Functions (`api/*.js` reusing the shared handlers in `netlify/functions/`).

> **Alternative target (Netlify):** `netlify.toml` and `netlify/functions/` remain fully functional if you ever deploy to Netlify (`npm run dev:netlify`).

See `DEPLOYMENT_CHECKLIST.md` for full step-by-step launch instructions.
