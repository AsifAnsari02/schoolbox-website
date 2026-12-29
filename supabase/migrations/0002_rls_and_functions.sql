-- SchoolBox Migration 0002: Row Level Security, Column-Safe Public Views & Atomic RPCs

-- ---------------------------------------------------------------------------
-- Role helper functions (server-verified against public.admin_users)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_moderator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.user_id = auth.uid()
      AND au.role IN ('moderator', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.user_id = auth.uid()
      AND au.role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_moderator() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_moderator() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enable Row Level Security on EVERY table
-- ---------------------------------------------------------------------------
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_helpful_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interview_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_site_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Reset & restrict base table grants (principle of least privilege)
-- All public writes go through trusted Netlify Functions (service_role).
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.admin_users FROM anon, authenticated;
REVOKE ALL ON public.schools FROM anon, authenticated;
REVOKE ALL ON public.reviews FROM anon, authenticated;
REVOKE ALL ON public.review_helpful_votes FROM anon, authenticated;
REVOKE ALL ON public.salary_submissions FROM anon, authenticated;
REVOKE ALL ON public.interview_submissions FROM anon, authenticated;
REVOKE ALL ON public.content_reports FROM anon, authenticated;
REVOKE ALL ON public.moderation_audit_log FROM anon, authenticated;
REVOKE ALL ON public.site_metrics FROM anon, authenticated;
REVOKE ALL ON public.analytics_sessions FROM anon, authenticated;
REVOKE ALL ON public.analytics_events FROM anon, authenticated;
REVOKE ALL ON public.daily_site_metrics FROM anon, authenticated;
REVOKE ALL ON public.rate_limits FROM anon, authenticated;

-- Column-safe SELECT grants for public (anon & authenticated)
GRANT SELECT (
  id, slug, name, city, state, board, type, established,
  student_teacher_ratio, fee_tier, image_key, tags,
  principal_approve_baseline, about, is_sample, status, created_at
) ON public.schools TO anon, authenticated;

GRANT SELECT (
  id, school_id, role, tenure, title, rating,
  wlb_rating, salary_rating, mgmt_rating, infra_rating, growth_rating,
  pros, cons, advice, recommend, helpful_count,
  is_sample, status, submitted_date, created_at
) ON public.reviews TO anon, authenticated;

GRANT SELECT (
  id, school_id, role, experience_years, annual_ctc_lakhs,
  currency, unit, perks, is_sample, status, created_at
) ON public.salary_submissions TO anon, authenticated;

GRANT SELECT (
  id, school_id, role, difficulty, outcome,
  process_summary, questions_asked, interview_date,
  is_sample, status, created_at
) ON public.interview_submissions TO anon, authenticated;

GRANT SELECT (id, total_visits, total_page_views, updated_at)
  ON public.site_metrics TO anon, authenticated;

-- Moderators/admins can read full rows via authenticated policies where permitted
GRANT SELECT ON public.admin_users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schools TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reviews TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interview_submissions TO authenticated;
GRANT SELECT, UPDATE, DELETE ON public.content_reports TO authenticated;
GRANT SELECT ON public.moderation_audit_log TO authenticated;
GRANT SELECT ON public.daily_site_metrics TO authenticated;
GRANT SELECT ON public.analytics_events TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS Policies
-- ---------------------------------------------------------------------------

-- admin_users: users can see only their own role row; admins manage via SQL/service_role
DROP POLICY IF EXISTS "admin_users_select_self" ON public.admin_users;
CREATE POLICY "admin_users_select_self" ON public.admin_users
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- schools: public reads approved only; moderators full access
DROP POLICY IF EXISTS "schools_public_read_approved" ON public.schools;
CREATE POLICY "schools_public_read_approved" ON public.schools
  FOR SELECT TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS "schools_moderator_all" ON public.schools;
CREATE POLICY "schools_moderator_all" ON public.schools
  FOR ALL TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- reviews: public reads approved only; moderators full access
DROP POLICY IF EXISTS "reviews_public_read_approved" ON public.reviews;
CREATE POLICY "reviews_public_read_approved" ON public.reviews
  FOR SELECT TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS "reviews_moderator_all" ON public.reviews;
CREATE POLICY "reviews_moderator_all" ON public.reviews
  FOR ALL TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- salary_submissions: public reads approved only; moderators full access
DROP POLICY IF EXISTS "salaries_public_read_approved" ON public.salary_submissions;
CREATE POLICY "salaries_public_read_approved" ON public.salary_submissions
  FOR SELECT TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS "salaries_moderator_all" ON public.salary_submissions;
CREATE POLICY "salaries_moderator_all" ON public.salary_submissions
  FOR ALL TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- interview_submissions: public reads approved only; moderators full access
DROP POLICY IF EXISTS "interviews_public_read_approved" ON public.interview_submissions;
CREATE POLICY "interviews_public_read_approved" ON public.interview_submissions
  FOR SELECT TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS "interviews_moderator_all" ON public.interview_submissions;
CREATE POLICY "interviews_moderator_all" ON public.interview_submissions
  FOR ALL TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- content_reports: moderators only (public submits via /api/submit)
DROP POLICY IF EXISTS "reports_moderator_all" ON public.content_reports;
CREATE POLICY "reports_moderator_all" ON public.content_reports
  FOR ALL TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- moderation_audit_log: moderators read only; inserts via service_role
DROP POLICY IF EXISTS "audit_moderator_read" ON public.moderation_audit_log;
CREATE POLICY "audit_moderator_read" ON public.moderation_audit_log
  FOR SELECT TO authenticated
  USING (public.is_moderator());

-- site_metrics: public can read singleton aggregate counter row only
DROP POLICY IF EXISTS "site_metrics_public_read" ON public.site_metrics;
CREATE POLICY "site_metrics_public_read" ON public.site_metrics
  FOR SELECT TO anon, authenticated
  USING (id = 1);

-- daily_site_metrics: moderators/admins only
DROP POLICY IF EXISTS "daily_metrics_moderator_read" ON public.daily_site_metrics;
CREATE POLICY "daily_metrics_moderator_read" ON public.daily_site_metrics
  FOR SELECT TO authenticated
  USING (public.is_moderator());

-- analytics_events: admins only (never public or regular moderators)
DROP POLICY IF EXISTS "analytics_events_admin_read" ON public.analytics_events;
CREATE POLICY "analytics_events_admin_read" ON public.analytics_events
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- review_helpful_votes, analytics_sessions, rate_limits: NO anon/authenticated policies (service_role only)

-- ---------------------------------------------------------------------------
-- Column-safe Public Read Views (security_invoker = true)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_schools
WITH (security_invoker = true) AS
SELECT
  id, slug, name, city, state, board, type, established,
  student_teacher_ratio, fee_tier, image_key, tags,
  principal_approve_baseline, about, is_sample, created_at
FROM public.schools
WHERE status = 'approved';

CREATE OR REPLACE VIEW public.public_reviews
WITH (security_invoker = true) AS
SELECT
  id, school_id, role, tenure, title, rating,
  wlb_rating, salary_rating, mgmt_rating, infra_rating, growth_rating,
  pros, cons, advice, recommend, helpful_count,
  is_sample, submitted_date, created_at
FROM public.reviews
WHERE status = 'approved';

CREATE OR REPLACE VIEW public.public_salaries
WITH (security_invoker = true) AS
SELECT
  id, school_id, role, experience_years, annual_ctc_lakhs,
  currency, unit, perks, is_sample, created_at
FROM public.salary_submissions
WHERE status = 'approved';

CREATE OR REPLACE VIEW public.public_interviews
WITH (security_invoker = true) AS
SELECT
  id, school_id, role, difficulty, outcome,
  process_summary, questions_asked, interview_date,
  is_sample, created_at
FROM public.interview_submissions
WHERE status = 'approved';

CREATE OR REPLACE VIEW public.public_site_stats
WITH (security_invoker = true) AS
SELECT
  sm.total_visits,
  sm.total_page_views,
  (SELECT count(*)::bigint FROM public.schools WHERE status = 'approved') AS approved_schools,
  (SELECT count(*)::bigint FROM public.reviews WHERE status = 'approved') AS approved_reviews,
  (SELECT count(*)::bigint FROM public.salary_submissions WHERE status = 'approved') AS approved_salaries,
  (SELECT count(*)::bigint FROM public.interview_submissions WHERE status = 'approved') AS approved_interviews,
  (SELECT round(avg(annual_ctc_lakhs)::numeric, 2) FROM public.salary_submissions WHERE status = 'approved') AS avg_ctc_lakhs,
  sm.updated_at
FROM public.site_metrics sm
WHERE sm.id = 1;

GRANT SELECT ON public.public_schools TO anon, authenticated;
GRANT SELECT ON public.public_reviews TO anon, authenticated;
GRANT SELECT ON public.public_salaries TO anon, authenticated;
GRANT SELECT ON public.public_interviews TO anon, authenticated;
GRANT SELECT ON public.public_site_stats TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- Atomic Server-Side RPCs (service_role ONLY)
-- ---------------------------------------------------------------------------

-- 1) Server-side rate limiting using expiring HMAC-hashed buckets
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
RETURNS TABLE(allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_window interval := make_interval(secs => GREATEST(1, p_window_seconds));
  v_row public.rate_limits%ROWTYPE;
BEGIN
  -- Opportunistic lightweight cleanup of expired bucket for this key
  SELECT * INTO v_row FROM public.rate_limits WHERE bucket_key = p_bucket_key FOR UPDATE;

  IF NOT FOUND OR v_row.expires_at <= v_now THEN
    INSERT INTO public.rate_limits (bucket_key, window_start, request_count, expires_at)
    VALUES (p_bucket_key, v_now, 1, v_now + v_window)
    ON CONFLICT (bucket_key) DO UPDATE
      SET window_start = v_now,
          request_count = 1,
          expires_at = v_now + v_window
    RETURNING * INTO v_row;

    RETURN QUERY SELECT true, GREATEST(0, p_max_requests - 1), v_row.expires_at;
    RETURN;
  END IF;

  IF v_row.request_count >= p_max_requests THEN
    RETURN QUERY SELECT false, 0, v_row.expires_at;
    RETURN;
  END IF;

  UPDATE public.rate_limits
  SET request_count = request_count + 1
  WHERE bucket_key = p_bucket_key
  RETURNING * INTO v_row;

  RETURN QUERY SELECT true, GREATEST(0, p_max_requests - v_row.request_count), v_row.expires_at;
END;
$$;

-- 2) Atomic session-based total visit counter (30-min default inactivity window)
CREATE OR REPLACE FUNCTION public.record_site_visit(
  p_session_hash text,
  p_inactivity_minutes integer DEFAULT 30
)
RETURNS TABLE(total_visits bigint, counted boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_today date := (v_now AT TIME ZONE 'UTC')::date;
  v_window interval := make_interval(mins => GREATEST(5, p_inactivity_minutes));
  v_sess public.analytics_sessions%ROWTYPE;
  v_counted boolean := false;
  v_total bigint;
BEGIN
  SELECT * INTO v_sess
  FROM public.analytics_sessions
  WHERE session_hash = p_session_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.analytics_sessions (session_hash, first_seen_at, last_seen_at, visit_count)
    VALUES (p_session_hash, v_now, v_now, 1);
    v_counted := true;
  ELSIF v_sess.last_seen_at + v_window < v_now THEN
    UPDATE public.analytics_sessions
    SET last_seen_at = v_now,
        visit_count = visit_count + 1
    WHERE session_hash = p_session_hash;
    v_counted := true;
  ELSE
    UPDATE public.analytics_sessions
    SET last_seen_at = v_now
    WHERE session_hash = p_session_hash;
    v_counted := false;
  END IF;

  IF v_counted THEN
    UPDATE public.site_metrics
    SET total_visits = site_metrics.total_visits + 1,
        updated_at = v_now
    WHERE id = 1
    RETURNING site_metrics.total_visits INTO v_total;

    INSERT INTO public.daily_site_metrics (metric_date, visits, unique_sessions, updated_at)
    VALUES (v_today, 1, 1, v_now)
    ON CONFLICT (metric_date) DO UPDATE
      SET visits = daily_site_metrics.visits + 1,
          unique_sessions = daily_site_metrics.unique_sessions + 1,
          updated_at = v_now;
  ELSE
    SELECT sm.total_visits INTO v_total FROM public.site_metrics sm WHERE sm.id = 1;
  END IF;

  RETURN QUERY SELECT COALESCE(v_total, 0), v_counted;
END;
$$;

-- 3) Atomic helpful vote toggle on approved reviews
CREATE OR REPLACE FUNCTION public.toggle_review_helpful(
  p_review_id uuid,
  p_voter_hash text
)
RETURNS TABLE(helpful_count integer, voted boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exists boolean;
  v_count integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.reviews WHERE id = p_review_id AND status = 'approved') THEN
    RAISE EXCEPTION 'Review not found or not approved';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.review_helpful_votes
    WHERE review_id = p_review_id AND voter_hash = p_voter_hash
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.review_helpful_votes
    WHERE review_id = p_review_id AND voter_hash = p_voter_hash;

    UPDATE public.reviews
    SET helpful_count = GREATEST(0, reviews.helpful_count - 1)
    WHERE id = p_review_id
    RETURNING reviews.helpful_count INTO v_count;

    RETURN QUERY SELECT v_count, false;
  ELSE
    INSERT INTO public.review_helpful_votes (review_id, voter_hash)
    VALUES (p_review_id, p_voter_hash)
    ON CONFLICT DO NOTHING;

    UPDATE public.reviews
    SET helpful_count = reviews.helpful_count + 1
    WHERE id = p_review_id
    RETURNING reviews.helpful_count INTO v_count;

    RETURN QUERY SELECT v_count, true;
  END IF;
END;
$$;

-- 4) Refresh daily aggregates from analytics_events & submissions
CREATE OR REPLACE FUNCTION public.refresh_daily_site_metrics(
  p_from_date date DEFAULT (CURRENT_DATE - 90),
  p_to_date date DEFAULT CURRENT_DATE
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.daily_site_metrics (
    metric_date, page_views, unique_sessions,
    review_submissions, salary_submissions, interview_submissions, school_submissions, updated_at
  )
  SELECT
    d::date AS metric_date,
    COALESCE((SELECT count(*) FROM public.analytics_events e WHERE e.event_name = 'page_view' AND (e.occurred_at AT TIME ZONE 'UTC')::date = d::date), 0),
    COALESCE((SELECT count(DISTINCT e.anonymous_session_id) FROM public.analytics_events e WHERE (e.occurred_at AT TIME ZONE 'UTC')::date = d::date), 0),
    COALESCE((SELECT count(*) FROM public.reviews r WHERE r.is_sample = false AND (r.created_at AT TIME ZONE 'UTC')::date = d::date), 0),
    COALESCE((SELECT count(*) FROM public.salary_submissions s WHERE s.is_sample = false AND (s.created_at AT TIME ZONE 'UTC')::date = d::date), 0),
    COALESCE((SELECT count(*) FROM public.interview_submissions i WHERE i.is_sample = false AND (i.created_at AT TIME ZONE 'UTC')::date = d::date), 0),
    COALESCE((SELECT count(*) FROM public.schools sc WHERE sc.is_sample = false AND (sc.created_at AT TIME ZONE 'UTC')::date = d::date), 0),
    now()
  FROM generate_series(p_from_date, p_to_date, interval '1 day') AS d
  ON CONFLICT (metric_date) DO UPDATE
    SET page_views = EXCLUDED.page_views,
        unique_sessions = GREATEST(daily_site_metrics.unique_sessions, EXCLUDED.unique_sessions),
        review_submissions = EXCLUDED.review_submissions,
        salary_submissions = EXCLUDED.salary_submissions,
        interview_submissions = EXCLUDED.interview_submissions,
        school_submissions = EXCLUDED.school_submissions,
        updated_at = now();
END;
$$;

-- 5) Retention cleanup for expired ephemeral/privacy-sensitive metadata
CREATE OR REPLACE FUNCTION public.purge_expired_privacy_data(
  p_analytics_retention_days integer DEFAULT 365,
  p_token_retention_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rate_deleted integer;
  v_sess_deleted integer;
  v_events_deleted integer;
  v_tokens_cleared integer := 0;
  v_tmp integer;
BEGIN
  DELETE FROM public.rate_limits WHERE expires_at < now();
  GET DIAGNOSTICS v_rate_deleted = ROW_COUNT;

  DELETE FROM public.analytics_sessions WHERE last_seen_at < now() - interval '7 days';
  GET DIAGNOSTICS v_sess_deleted = ROW_COUNT;

  DELETE FROM public.analytics_events WHERE occurred_at < now() - make_interval(days => GREATEST(30, p_analytics_retention_days));
  GET DIAGNOSTICS v_events_deleted = ROW_COUNT;

  UPDATE public.reviews SET submission_token_hash = NULL
    WHERE submission_token_hash IS NOT NULL AND created_at < now() - make_interval(days => GREATEST(7, p_token_retention_days));
  GET DIAGNOSTICS v_tmp = ROW_COUNT;
  v_tokens_cleared := v_tokens_cleared + v_tmp;

  UPDATE public.salary_submissions SET submission_token_hash = NULL
    WHERE submission_token_hash IS NOT NULL AND created_at < now() - make_interval(days => GREATEST(7, p_token_retention_days));
  GET DIAGNOSTICS v_tmp = ROW_COUNT;
  v_tokens_cleared := v_tokens_cleared + v_tmp;

  UPDATE public.interview_submissions SET submission_token_hash = NULL
    WHERE submission_token_hash IS NOT NULL AND created_at < now() - make_interval(days => GREATEST(7, p_token_retention_days));
  GET DIAGNOSTICS v_tmp = ROW_COUNT;
  v_tokens_cleared := v_tokens_cleared + v_tmp;

  UPDATE public.schools SET submission_token_hash = NULL
    WHERE submission_token_hash IS NOT NULL AND created_at < now() - make_interval(days => GREATEST(7, p_token_retention_days));
  GET DIAGNOSTICS v_tmp = ROW_COUNT;
  v_tokens_cleared := v_tokens_cleared + v_tmp;

  UPDATE public.content_reports SET submission_token_hash = NULL
    WHERE submission_token_hash IS NOT NULL AND created_at < now() - make_interval(days => GREATEST(7, p_token_retention_days));
  GET DIAGNOSTICS v_tmp = ROW_COUNT;
  v_tokens_cleared := v_tokens_cleared + v_tmp;

  RETURN jsonb_build_object(
    'rate_limits_deleted', v_rate_deleted,
    'sessions_deleted', v_sess_deleted,
    'events_deleted', v_events_deleted,
    'submission_tokens_cleared', v_tokens_cleared
  );
END;
$$;

-- Lock RPC execution strictly to service_role
REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.record_site_visit(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_site_visit(text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.toggle_review_helpful(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_review_helpful(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.refresh_daily_site_metrics(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_daily_site_metrics(date, date) TO service_role;

REVOKE ALL ON FUNCTION public.purge_expired_privacy_data(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_privacy_data(integer, integer) TO service_role;
