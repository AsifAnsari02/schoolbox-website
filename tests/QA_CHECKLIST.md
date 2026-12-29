# SchoolBox QA & Acceptance Test Checklist

Run each item after connecting Supabase and deploying to Netlify (or locally with `npm run dev`). Record pass/fail status and date.

| # | Test Case | Procedure | Expected Result | Status |
| --- | --- | --- | --- | --- |
| 1 | No console errors | Open `/`, `/privacy.html`, `/admin.html` with DevTools Console open. | Zero uncaught JS or CSP errors. | ☐ |
| 2 | Core UI preserved | Test Explore search, city/board/type/min-rating filters, Sort, School Detail subtabs, Charts, Salary Estimator, Compare (up to 3), Bookmarks. | All work smoothly across desktop and mobile viewports. | ☐ |
| 3 | Visitor A anonymous submission | In Browser A (incognito), submit a Review, Salary, Interview, and School without logging in or entering email/name/phone. | Toast confirms `"pending moderation"` (NOT "posted"); row exists in Supabase with `status = 'pending'`, `is_sample = false`. | ☐ |
| 4 | Pending hidden from Visitor B | Refresh Browser B (another browser/incognito). | Pending submission does NOT appear on Explore, School Detail, Reviews, Salaries, or Interviews. | ☐ |
| 5 | Moderation publish | Sign in to `/admin.html` as admin/moderator, approve the pending review. Refresh Browser B. | Approved review now appears in Browser B and updates school rating/count. | ☐ |
| 6 | RLS blocks direct writes/reads | Run `supabase/tests/rls_smoke_test.sql` in Supabase SQL Editor. | Ends with `PASS` (rolled back cleanly). | ☐ |
| 7 | Anonymous submission without PII | Inspect Network payload for `POST /api/submit`. | No name, email, phone, IP, or fingerprint sent. | ☐ |
| 8 | Input validation & length caps | Run `npm run test:backend` against staging/local URL. | Oversized (70 KB), malformed JSON, and invalid review payloads rejected (`400`/`413`). | ☐ |
| 9 | Rate limit & duplicate guard | Submit two identical reviews within 60s, then >6 within 15m from same session. | Rapid duplicate and flood attempts return `429`. | ☐ |
| 10 | Privacy-first analytics | Click *Allow Analytics*, navigate views, open a school profile, perform a search. Inspect `POST /api/analytics` payloads & `analytics_events` table. | Events fire once per action; contain NO review text, NO raw search string, NO raw IP. Declining consent stops events. | ☐ |
| 11 | Total visits counter | Load site once (count = N), refresh immediately (count stays N), clear `schoolbox_session_v1` (count becomes N+1). | Atomic increment per 30-min session window, not per render/refresh. | ☐ |
| 12 | Live visitors presence | Open site in 2 separate tabs/browsers; wait ~2s; close 1 tab. | Active visitors rises from 1 → 2 and drops back to 1. | ☐ |
| 13 | Admin protection | Call `/api/admin?action=overview` without auth and with a fake Bearer token. | Returns `401` (and non-admin Auth user returns `403`). | ☐ |
| 14 | CSV exports | In `/admin.html` → Analytics & Exports, download all 5 CSV files and open in Excel/Calc. | Only permitted fields included; values starting with `=`, `+`, `-`, `@` are neutralized with leading `'`. | ☐ |
| 15 | Secret scan | Search frontend files and built responses for `service_role`, `RATE_LIMIT_SALT`, `TURNSTILE_SECRET_KEY`. | Zero occurrences in browser code or public responses. | ☐ |
| 16 | Netlify config & blocked paths | Request `/supabase/migrations/0001_initial_schema.sql` and `/tests/verify-backend.mjs` on live Netlify site. | Both return `404`. | ☐ |
