-- SchoolBox Migration 0001: Initial Normalized PostgreSQL Schema
-- All public contribution tables exclude direct identity fields (name, email, phone, IP).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Reusable updated_at trigger
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Admin / Moderator allowlist (checked server-side; never trust client flags)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('moderator', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Schools directory
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 140),
  city text NOT NULL CHECK (char_length(trim(city)) BETWEEN 2 AND 80),
  state text NOT NULL CHECK (char_length(trim(state)) BETWEEN 2 AND 80),
  board text NOT NULL CHECK (board IN ('CBSE', 'ICSE', 'IB', 'State')),
  type text NOT NULL CHECK (type IN ('Day', 'Day-cum-Boarding', 'Boarding')),
  established smallint CHECK (established IS NULL OR (established BETWEEN 1800 AND 2100)),
  student_teacher_ratio text NOT NULL DEFAULT '25:1' CHECK (char_length(student_teacher_ratio) BETWEEN 1 AND 20),
  fee_tier text NOT NULL CHECK (fee_tier IN ('Affordable', 'Moderate', 'Premium')),
  image_key text NOT NULL DEFAULT 'campus_1' CHECK (image_key IN ('campus_1', 'campus_2', 'campus_3')),
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 8),
  principal_approve_baseline smallint CHECK (principal_approve_baseline IS NULL OR (principal_approve_baseline BETWEEN 0 AND 100)),
  about text NOT NULL DEFAULT '' CHECK (char_length(about) <= 1000),
  is_sample boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  moderation_note text CHECK (moderation_note IS NULL OR char_length(moderation_note) <= 500),
  submission_token_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_schools_status_city ON public.schools (status, city);
CREATE INDEX IF NOT EXISTS idx_schools_status_board ON public.schools (status, board);
CREATE INDEX IF NOT EXISTS idx_schools_name_lower ON public.schools (lower(name));

DROP TRIGGER IF EXISTS trg_schools_updated_at ON public.schools;
CREATE TRIGGER trg_schools_updated_at
  BEFORE UPDATE ON public.schools
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Anonymous Reviews
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('Teacher / Faculty', 'Parent', 'Student / Alumni', 'Admin / Staff')),
  tenure text NOT NULL DEFAULT '' CHECK (char_length(tenure) <= 80),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 120),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  wlb_rating smallint NOT NULL CHECK (wlb_rating BETWEEN 1 AND 5),
  salary_rating smallint NOT NULL CHECK (salary_rating BETWEEN 1 AND 5),
  mgmt_rating smallint NOT NULL CHECK (mgmt_rating BETWEEN 1 AND 5),
  infra_rating smallint NOT NULL CHECK (infra_rating BETWEEN 1 AND 5),
  growth_rating smallint NOT NULL CHECK (growth_rating BETWEEN 1 AND 5),
  pros text NOT NULL CHECK (char_length(trim(pros)) BETWEEN 5 AND 2000),
  cons text NOT NULL CHECK (char_length(trim(cons)) BETWEEN 5 AND 2000),
  advice text NOT NULL DEFAULT '' CHECK (char_length(advice) <= 1000),
  recommend boolean NOT NULL DEFAULT true,
  helpful_count integer NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  is_sample boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  moderation_note text CHECK (moderation_note IS NULL OR char_length(moderation_note) <= 500),
  submission_token_hash text,
  submitted_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reviews_school_status ON public.reviews (school_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_status_date ON public.reviews (status, submitted_date DESC);

DROP TRIGGER IF EXISTS trg_reviews_updated_at ON public.reviews;
CREATE TRIGGER trg_reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Review helpful votes (deduplicated via HMAC of rotating anonymous token)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.review_helpful_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  voter_hash text NOT NULL CHECK (char_length(voter_hash) BETWEEN 16 AND 128),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (review_id, voter_hash)
);

CREATE INDEX IF NOT EXISTS idx_helpful_review ON public.review_helpful_votes (review_id);

-- ---------------------------------------------------------------------------
-- Anonymous Salary Submissions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.salary_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('PRT', 'TGT', 'PGT', 'Coordinator', 'Principal', 'Counsellor', 'Lab Assistant')),
  experience_years smallint NOT NULL CHECK (experience_years BETWEEN 0 AND 50),
  annual_ctc_lakhs numeric(5,2) NOT NULL CHECK (annual_ctc_lakhs >= 0.5 AND annual_ctc_lakhs <= 200),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  unit text NOT NULL DEFAULT 'lakhs_per_year' CHECK (unit = 'lakhs_per_year'),
  perks text NOT NULL DEFAULT '' CHECK (char_length(perks) <= 240),
  is_sample boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  moderation_note text CHECK (moderation_note IS NULL OR char_length(moderation_note) <= 500),
  submission_token_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_salaries_school_status ON public.salary_submissions (school_id, status);
CREATE INDEX IF NOT EXISTS idx_salaries_role_status ON public.salary_submissions (role, status);

DROP TRIGGER IF EXISTS trg_salaries_updated_at ON public.salary_submissions;
CREATE TRIGGER trg_salaries_updated_at
  BEFORE UPDATE ON public.salary_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Anonymous Interview Experiences
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.interview_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (char_length(trim(role)) BETWEEN 2 AND 100),
  difficulty text NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
  outcome text NOT NULL CHECK (outcome IN ('Selected', 'Pending', 'Not Selected')),
  process_summary text NOT NULL CHECK (char_length(trim(process_summary)) BETWEEN 5 AND 2000),
  questions_asked text NOT NULL CHECK (char_length(trim(questions_asked)) BETWEEN 5 AND 2000),
  interview_date date NOT NULL DEFAULT CURRENT_DATE,
  is_sample boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  moderation_note text CHECK (moderation_note IS NULL OR char_length(moderation_note) <= 500),
  submission_token_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_interviews_school_status ON public.interview_submissions (school_id, status, interview_date DESC);

DROP TRIGGER IF EXISTS trg_interviews_updated_at ON public.interview_submissions;
CREATE TRIGGER trg_interviews_updated_at
  BEFORE UPDATE ON public.interview_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Content Reports (anonymous flagging mechanism)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('school', 'review', 'salary', 'interview')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (reason IN ('spam', 'personal_info', 'abusive', 'inaccurate', 'duplicate', 'other')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed', 'actioned')),
  submission_token_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created ON public.content_reports (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_reports_updated_at ON public.content_reports;
CREATE TRIGGER trg_reports_updated_at
  BEFORE UPDATE ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Moderation Audit Log (no reviewer personal data)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.moderation_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('school', 'review', 'salary', 'interview', 'report', 'import', 'retention')),
  target_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('approve', 'reject', 'hide', 'delete', 'dismiss', 'mark_actioned', 'import_commit', 'purge_expired')),
  previous_status text,
  new_status text,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_created_at ON public.moderation_audit_log (created_at DESC);

-- ---------------------------------------------------------------------------
-- Site Metrics singleton (persistent total visits counter)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_metrics (
  id smallint PRIMARY KEY CHECK (id = 1),
  total_visits bigint NOT NULL DEFAULT 0 CHECK (total_visits >= 0),
  total_page_views bigint NOT NULL DEFAULT 0 CHECK (total_page_views >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.site_metrics (id, total_visits, total_page_views)
VALUES (1, 0, 0)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Internal Analytics Sessions (30-min inactivity window; purged by retention)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analytics_sessions (
  session_hash text PRIMARY KEY CHECK (char_length(session_hash) BETWEEN 16 AND 128),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  visit_count integer NOT NULL DEFAULT 1 CHECK (visit_count >= 1)
);

CREATE INDEX IF NOT EXISTS idx_analytics_sessions_last_seen ON public.analytics_sessions (last_seen_at);

-- ---------------------------------------------------------------------------
-- Privacy-Minimized Analytics Events (no raw IP, review text, search text, PII)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL CHECK (event_name IN (
    'page_view',
    'school_profile_view',
    'review_list_view',
    'review_form_open',
    'review_submitted',
    'salary_form_open',
    'salary_submitted',
    'interview_form_open',
    'interview_submitted',
    'search_performed',
    'filter_applied',
    'outbound_link_clicked'
  )),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  anonymous_session_id text NOT NULL CHECK (char_length(anonymous_session_id) BETWEEN 8 AND 64),
  page_path text NOT NULL DEFAULT '/' CHECK (char_length(page_path) <= 120),
  referrer_domain text CHECK (referrer_domain IS NULL OR char_length(referrer_domain) <= 120),
  device_category text NOT NULL DEFAULT 'unknown' CHECK (device_category IN ('desktop', 'tablet', 'mobile', 'unknown')),
  browser_category text NOT NULL DEFAULT 'unknown' CHECK (browser_category IN ('chrome', 'firefox', 'safari', 'edge', 'other', 'unknown')),
  country_code text CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(metadata) <= 512)
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_occurred ON public.analytics_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_name_occurred ON public.analytics_events (event_name, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_school ON public.analytics_events (school_id, occurred_at DESC) WHERE school_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_analytics_events_session ON public.analytics_events (anonymous_session_id, occurred_at DESC);

-- ---------------------------------------------------------------------------
-- Daily Site Metrics (server-side aggregate table)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_site_metrics (
  metric_date date PRIMARY KEY,
  visits bigint NOT NULL DEFAULT 0 CHECK (visits >= 0),
  unique_sessions bigint NOT NULL DEFAULT 0 CHECK (unique_sessions >= 0),
  page_views bigint NOT NULL DEFAULT 0 CHECK (page_views >= 0),
  review_submissions bigint NOT NULL DEFAULT 0 CHECK (review_submissions >= 0),
  salary_submissions bigint NOT NULL DEFAULT 0 CHECK (salary_submissions >= 0),
  interview_submissions bigint NOT NULL DEFAULT 0 CHECK (interview_submissions >= 0),
  school_submissions bigint NOT NULL DEFAULT 0 CHECK (school_submissions >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Ephemeral Rate Limits (hashed bucket keys only; never stores raw IPs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket_key text PRIMARY KEY CHECK (char_length(bucket_key) <= 160),
  window_start timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 0),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_expires ON public.rate_limits (expires_at);
