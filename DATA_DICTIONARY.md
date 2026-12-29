# SchoolBox Data Dictionary

This document defines every PostgreSQL table, public view, RLS permission rule, and privacy-first analytics event.

---

## 1. Permissions Matrix (RLS)

| Table / View | `anon` (Public) | `authenticated` (Non-Admin) | `moderator` (`admin_users`) | `admin` (`admin_users`) | `service_role` (Netlify Functions) |
| --- | --- | --- | --- | --- | --- |
| `public_schools`, `public_reviews`, `public_salaries`, `public_interviews` (Views) | SELECT (`approved` only, safe cols) | SELECT (`approved` only, safe cols) | SELECT | SELECT | FULL |
| `public_site_stats` (View) | SELECT | SELECT | SELECT | SELECT | FULL |
| `schools`, `reviews`, `salary_submissions`, `interview_submissions` | SELECT `approved` safe cols only (no `INSERT/UPDATE/DELETE`) | SELECT `approved` safe cols only | SELECT/INSERT/UPDATE/DELETE all | SELECT/INSERT/UPDATE/DELETE all | FULL |
| `content_reports` | NONE (submit via `/api/submit`) | NONE | SELECT/UPDATE/DELETE | SELECT/UPDATE/DELETE | FULL |
| `moderation_audit_log` | NONE | NONE | SELECT | SELECT | FULL |
| `admin_users` | NONE | SELECT own row only | SELECT own row only | SELECT all | FULL |
| `site_metrics` | SELECT singleton row `id=1` | SELECT singleton row `id=1` | SELECT | SELECT | FULL |
| `daily_site_metrics` | NONE | NONE | SELECT | SELECT | FULL |
| `analytics_events` | NONE | NONE | NONE | SELECT | FULL |
| `analytics_sessions`, `rate_limits`, `review_helpful_votes` | NONE | NONE | NONE | NONE | FULL |

---

## 2. Tables

### `public.schools`
| Column | Type | Constraints / Allowed Values | Privacy Class | Description |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | Public | School identifier. |
| `slug` | `text` | UNIQUE | Public | URL-friendly identifier. |
| `name` | `text` | 2–140 chars | Public | School display name. |
| `city`, `state` | `text` | 2–80 chars | Public | Location. |
| `board` | `text` | `CBSE`, `ICSE`, `IB`, `State` | Public | Curriculum board. |
| `type` | `text` | `Day`, `Day-cum-Boarding`, `Boarding` | Public | School format. |
| `established` | `smallint` | 1800–2100, nullable | Public | Founding year. |
| `student_teacher_ratio` | `text` | 1–20 chars | Public | Reported ratio (e.g. `22:1`). |
| `fee_tier` | `text` | `Affordable`, `Moderate`, `Premium` | Public | Broad fee bracket. |
| `image_key` | `text` | `campus_1`, `campus_2`, `campus_3` | Public | Maps to embedded frontend image asset. |
| `tags` | `text[]` | max 8 items | Public | Highlight tags. |
| `principal_approve_baseline` | `smallint` | 0–100, nullable | Public | Optional illustrative baseline (sample schools). |
| `about` | `text` | max 1000 chars | Public | Overview description. |
| `is_sample` | `boolean` | default `false` | Public | `true` for illustrative seed data. |
| `status` | `text` | `pending`, `approved`, `rejected`, `hidden` | Internal | Moderation status. |
| `moderation_note` | `text` | max 500 chars | Internal (Restricted) | Moderator note. |
| `submission_token_hash` | `text` | nullable, purged after 30d | Pseudonymous Internal | HMAC hash for rapid-duplicate guard. |
| `created_at`, `updated_at` | `timestamptz` | server default `now()` | Public/Internal | UTC timestamps. |

### `public.reviews`
| Column | Type | Constraints / Allowed Values | Privacy Class | Description |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | PK | Public | Review ID. |
| `school_id` | `uuid` | FK → `schools.id` CASCADE | Public | Related school. |
| `role` | `text` | `Teacher / Faculty`, `Parent`, `Student / Alumni`, `Admin / Staff` | Public | Contributor relationship. |
| `tenure` | `text` | max 80 chars | Public | Optional self-reported tenure label. |
| `title` | `text` | 3–120 chars | Public | Review headline. |
| `rating` | `smallint` | 1–5 | Public | Overall star rating. |
| `wlb_rating`, `salary_rating`, `mgmt_rating`, `infra_rating`, `growth_rating` | `smallint` | 1–5 each | Public | Sub-category ratings. |
| `pros`, `cons` | `text` | 5–2000 chars | Public | Free-text pros and cons (moderated). |
| `advice` | `text` | max 1000 chars | Public | Optional advice to management. |
| `recommend` | `boolean` | default `true` | Public | Would recommend flag. |
| `helpful_count` | `integer` | >= 0 | Public | Server-tracked helpful vote count. |
| `is_sample` | `boolean` | default `false` | Public | Marks demo seed rows. |
| `status` | `text` | `pending`, `approved`, `rejected`, `hidden` | Internal | Moderation status. |
| `moderation_note` | `text` | max 500 chars | Internal (Restricted) | Never exposed publicly. |
| `submission_token_hash` | `text` | nullable, purged after 30d | Pseudonymous Internal | Never exposed publicly. |
| `submitted_date` | `date` | default `CURRENT_DATE` | Public | Coarse date shown on review card. |
| `created_at`, `updated_at` | `timestamptz` | server `now()` | Internal | UTC timestamps. |

### `public.salary_submissions`
| Column | Type | Constraints / Allowed Values | Privacy Class | Description |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | PK | Public | Salary record ID. |
| `school_id` | `uuid` | FK → `schools.id` CASCADE | Public | Related school. |
| `role` | `text` | `PRT`, `TGT`, `PGT`, `Coordinator`, `Principal`, `Counsellor`, `Lab Assistant` | Public | Staff role. |
| `experience_years` | `smallint` | 0–50 | Public | Years of experience. |
| `annual_ctc_lakhs` | `numeric(5,2)` | 0.5–200 | Public | Annual CTC in INR Lakhs. |
| `currency` | `text` | `'INR'` | Public | Currency code. |
| `unit` | `text` | `'lakhs_per_year'` | Public | Unit clarity. |
| `perks` | `text` | max 240 chars | Public | Optional perks summary. |
| `is_sample`, `status`, `moderation_note`, `submission_token_hash`, `created_at`, `updated_at` | — | Same as `reviews` | — | Moderation & lifecycle metadata. |

### `public.interview_submissions`
| Column | Type | Constraints / Allowed Values | Privacy Class | Description |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | PK | Public | Interview record ID. |
| `school_id` | `uuid` | FK → `schools.id` CASCADE | Public | Related school. |
| `role` | `text` | 2–100 chars | Public | Interviewed position. |
| `difficulty` | `text` | `Easy`, `Medium`, `Hard` | Public | Perceived difficulty. |
| `outcome` | `text` | `Selected`, `Pending`, `Not Selected` | Public | Final outcome. |
| `process_summary`, `questions_asked` | `text` | 5–2000 chars | Public | Rounds, demo topic, and questions. |
| `interview_date` | `date` | default `CURRENT_DATE` | Public | Coarse date shown on card. |
| `is_sample`, `status`, `moderation_note`, `submission_token_hash`, `created_at`, `updated_at` | — | Same as `reviews` | — | Moderation & lifecycle metadata. |

### `public.analytics_events` (Admin-only, consent-gated)
| Column | Type | Constraints / Allowed Values | Privacy Class | Description |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | PK | Admin-only | Event ID. |
| `event_name` | `text` | Allowlist below | Admin-only | Controlled event vocabulary. |
| `occurred_at` | `timestamptz` | server `now()` | Admin-only | UTC timestamp. |
| `anonymous_session_id` | `text` | 32-char HMAC hex | Pseudonymous | Rotating server-salted session hash (not a fingerprint). |
| `page_path` | `text` | max 120 chars | Admin-only | Sanitized path (no query string/fragment). |
| `referrer_domain` | `text` | hostname only, nullable | Admin-only | Domain only (e.g. `google.com`). |
| `device_category` | `text` | `desktop`, `tablet`, `mobile`, `unknown` | Admin-only | Coarse UA category. |
| `browser_category` | `text` | `chrome`, `firefox`, `safari`, `edge`, `other`, `unknown` | Admin-only | Coarse browser family. |
| `country_code` | `text` | `^[A-Z]{2}$`, nullable | Admin-only | Optional Netlify edge country header. |
| `school_id` | `uuid` | nullable FK → `schools.id` | Admin-only | School context for profile/submission events. |
| `metadata` | `jsonb` | <= 512 bytes, allowlisted keys only | Admin-only | Non-identifying event details. |

### Other Internal & Aggregate Tables
- `public.site_metrics` — Singleton (`id=1`) holding `total_visits`, `total_page_views`, `updated_at`.
- `public.daily_site_metrics` — UTC date rollup (`visits`, `unique_sessions`, `page_views`, `review_submissions`, `salary_submissions`, `interview_submissions`, `school_submissions`).
- `public.analytics_sessions` — Internal 30-min inactivity window tracker (`session_hash` PK, purged after 7 days).
- `public.rate_limits` — Expiring HMAC-hashed rate-limit buckets (never raw IPs).
- `public.review_helpful_votes` — Deduplicates helpful toggles per (`review_id`, `voter_hash`).
- `public.content_reports` — Anonymous moderation reports (`target_type`, `target_id`, `reason`, `details`, `status`).
- `public.moderation_audit_log` — Immutable audit trail of moderator/admin actions (`actor_user_id`, `target_type`, `target_id`, `action`, `previous_status`, `new_status`, `note`, `created_at`).
- `public.admin_users` — Explicit allowlist mapping `auth.users(id)` to `moderator` or `admin`.

---

## 3. Analytics Event Vocabulary

| Event Name | Exact Trigger | Allowed `metadata` Keys |
| --- | --- | --- |
| `page_view` | User navigates to a top-level view (deduplicated per initial load + rapid rerender guard). | `view` |
| `school_profile_view` | User opens a school detail view. | `subtab` |
| `review_list_view` | User opens the global Reviews feed. | `sort` |
| `review_form_open` | Write Review modal opens. | `source` |
| `review_submitted` | Review accepted by `/api/submit` (`201 Created`). | `role` |
| `salary_form_open` | Contribute Salary modal opens. | `source` |
| `salary_submitted` | Salary accepted by `/api/submit` (`201 Created`). | `role` |
| `interview_form_open` | Share Interview modal opens. | `source` |
| `interview_submitted` | Interview accepted by `/api/submit` (`201 Created`). | `difficulty`, `outcome` |
| `search_performed` | User clicks hero Search button. Never sends raw query string! | `scope`, `has_city`, `has_query` |
| `filter_applied` | User changes board, type, or sort dropdown on Explore. | `filter_type`, `filter_value` |
| `outbound_link_clicked` | Reserved for outbound link tracking (allowlisted server-side). | `link_type` |

### Visit & Conversion Definitions
- **Visit (Session):** A qualifying session counted atomically via `record_site_visit` when a random anonymous token is either unseen or inactive for more than **30 minutes**.
- **Active Visitors Now (Approx.):** Unique active tabs currently connected to the ephemeral `schoolbox:live_visitors` Supabase Realtime Presence channel.
- **Form → Submit Conversion:** `(*_submitted / *_form_open) × 100` inside the selected date range (using consent-granted events only).
- **Session → Review Conversion:** `(non-sample reviews created / range visits) × 100`.
