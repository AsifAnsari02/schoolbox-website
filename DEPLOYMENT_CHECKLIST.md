# SchoolBox — Owner Deployment Checklist

Complete these manual steps in order. **Never paste secrets or service-role keys into chat, Git, or frontend HTML.**

---

## 1. Create Supabase Project
- [ ] Sign in to https://supabase.com/dashboard and create a new project (choose a region close to your users, e.g. Mumbai `ap-south-1`).
- [ ] Wait for provisioning to finish.
- [ ] Open **Project Settings → API** and note:
  - `Project URL` → `SUPABASE_URL`
  - `anon` / `publishable` key → `SUPABASE_ANON_KEY`
  - `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY` (**server-only!**)
- [ ] Open **Database → Replication / Realtime** and confirm **Realtime** is enabled (used for ephemeral Live Visitors presence).

## 2. Apply SQL Migrations & Seed
Run each SQL file in **Supabase Dashboard → SQL Editor** in exact order (or via Supabase CLI `supabase db push`):
- [ ] `supabase/migrations/0001_initial_schema.sql`
- [ ] `supabase/migrations/0002_rls_and_functions.sql`
- [ ] `supabase/migrations/0003_seed_sample_data.sql` *(seeds the 8 illustrative schools, 10 reviews, 23 salaries, and 6 interviews with `is_sample = true`)*
- [ ] Run `supabase/tests/rls_smoke_test.sql` and confirm it ends with `PASS: All RLS and privilege assertions succeeded (rolled back cleanly).`

## 3. Create Your First Admin Account Securely
- [ ] In **Supabase Dashboard → Authentication → Providers**, ensure **Email** is enabled and **disable public Sign-ups** (recommended so random visitors cannot create Auth accounts).
- [ ] In **Authentication → Users → Add User**, create your admin user with a strong unique password and copy the generated **User UUID**.
- [ ] In **SQL Editor**, insert your UUID into `public.admin_users`:
  ```sql
  INSERT INTO public.admin_users (user_id, role)
  VALUES ('YOUR-ADMIN-USER-UUID', 'admin');
  ```
- [ ] *(Optional)* Add trusted moderators later with `'moderator'` instead of `'admin'`.

## 4. Optional: Configure Cloudflare Turnstile (Anti-Spam)
- [ ] Create a widget in Cloudflare Dashboard → Turnstile for your domain.
- [ ] Save Site Key → `TURNSTILE_SITE_KEY` and Secret Key → `TURNSTILE_SECRET_KEY`.
- [ ] Leave both blank if you want Turnstile disabled initially.

## 5. Generate Server Secret Salt
- [ ] Generate a random 64-character hex string locally (never reuse across apps):
  ```bash
  openssl rand -hex 32
  ```
- [ ] Save this as `RATE_LIMIT_SALT`.

## 6. Publish to GitHub & Deploy from Vercel (Primary)

### 6A. Push to GitHub
- [ ] Verify `.env` is NOT present or staged (`.gitignore` blocks `.env`, `.env.*`, `*.csv`, `schoolbox-data*.json`).
- [ ] Create a repository at https://github.com/new (e.g., `schoolbox-website`).
- [ ] Push this project folder to `main`:
  ```bash
  git init -b main
  git add .
  git commit -m "Initial SchoolBox app with Supabase backend and Vercel API"
  git remote add origin https://github.com/YOUR_USERNAME/schoolbox-website.git
  git push -u origin main
  ```

### 6B. Deploy on Vercel
- [ ] Open https://vercel.com/new and import your `schoolbox-website` GitHub repository.
- [ ] Confirm settings:
  - **Framework Preset:** `Other`
  - **Root Directory:** `./`
  - **Build Command:** *(leave empty)*
  - **Output Directory:** *(leave empty / root)*
- [ ] Open **Project Settings → Environment Variables** and add (Production & Preview):
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` *(server-only)*
  - `RATE_LIMIT_SALT` *(server-only)*
  - `PRIVACY_CONTACT_EMAIL` *(your real contact email)*
  - `ALLOWED_ORIGIN` *(your live URL, e.g. `https://schoolbox-website.vercel.app`)*
  - *(Optional)* `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
- [ ] Click **Deploy** (redeploy after adding env vars if they were added post-deploy).
- [ ] Note: `vercel.json` automatically configures `api/*.js` Serverless Functions (`includeFiles: "netlify/functions/**"`), security headers/CSP, `noindex` on `/admin`, and `404` rewrites blocking `/supabase/*`, `/netlify/*`, `/tests/*`, `/package.json`, `/package-lock.json`, and `/.env*`.

### 6C. Optional Alternative: Netlify
- [ ] `netlify.toml` and `netlify/functions/` stay ready if you later choose Netlify with the same environment variables.

## 7. Post-Deploy Verification
- [ ] Run `tests/QA_CHECKLIST.md` end-to-end against your live URL.
- [ ] Run `TEST_BASE_URL=https://your-site.netlify.app npm run test:backend` (Node 18+).
- [ ] Verify `/supabase/migrations/0001_initial_schema.sql` returns `404` on the live site (blocked by `netlify.toml`).
- [ ] Verify `View Source` and browser Network responses never contain `service_role` or `RATE_LIMIT_SALT`.
- [ ] Review `PRIVACY_POLICY.md` and `privacy.html` with qualified legal counsel regarding India's DPDP Act & rules in force at launch.

## 8. Optional Hardening Before High Traffic
- [ ] Move static public assets (`index.html`, `admin.html`, `privacy.html`, `js/`, `robots.txt`) into a `public/` folder and set `publish = "public"` for defense-in-depth beyond redirect rules.
- [ ] Schedule monthly execution of `SELECT public.purge_expired_privacy_data(365, 30);` via Supabase Cron (`pg_cron`) or use the Admin Dashboard **Run Retention Purge** button.
- [ ] Replace Tailwind CDN with a compiled CSS stylesheet and add Subresource Integrity (SRI) hashes for CDN scripts.
