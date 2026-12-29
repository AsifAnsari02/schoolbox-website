-- SchoolBox RLS & Permission Verification Script
-- Run inside Supabase SQL Editor (wrapped in a transaction that ROLLS BACK).
-- Expected outcome: Every assertion succeeds without raising an exception.

BEGIN;

-- Insert one pending review and one rejected review as postgres/service role
INSERT INTO public.reviews (
  id, school_id, role, title, rating,
  wlb_rating, salary_rating, mgmt_rating, infra_rating, growth_rating,
  pros, cons, recommend, status, submission_token_hash
) VALUES
  (
    '99999999-9999-4999-8999-000000000001',
    '11111111-1111-4111-8111-000000000001',
    'Teacher / Faculty', 'Pending Smoke Test Review', 4,
    4, 4, 4, 4, 4,
    'Good smoke test pros.', 'Minor smoke test cons.', true,
    'pending', 'internal-secret-hash-value'
  ),
  (
    '99999999-9999-4999-8999-000000000002',
    '11111111-1111-4111-8111-000000000001',
    'Parent', 'Rejected Smoke Test Review', 2,
    2, 2, 2, 2, 2,
    'Smoke test rejected pros.', 'Smoke test rejected cons.', false,
    'rejected', 'internal-secret-hash-value-2'
  );

-- Switch to anonymous public role
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_cnt integer;
BEGIN
  -- 1. anon MUST NOT see pending or rejected reviews
  SELECT count(*) INTO v_cnt FROM public.reviews
    WHERE id IN ('99999999-9999-4999-8999-000000000001', '99999999-9999-4999-8999-000000000002');
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: anon saw % non-approved reviews', v_cnt;
  END IF;

  -- 2. anon CAN read approved public_schools view
  SELECT count(*) INTO v_cnt FROM public.public_schools;
  IF v_cnt < 1 THEN
    RAISE EXCEPTION 'FAIL: anon could not read approved public_schools';
  END IF;

  -- 3. anon MUST NOT read submission_token_hash
  BEGIN
    PERFORM submission_token_hash FROM public.reviews LIMIT 1;
    RAISE EXCEPTION 'FAIL: anon could select submission_token_hash!';
  EXCEPTION WHEN insufficient_privilege THEN
    -- Expected
  END;

  -- 4. anon MUST NOT query analytics_events
  BEGIN
    PERFORM * FROM public.analytics_events LIMIT 1;
    RAISE EXCEPTION 'FAIL: anon could query analytics_events!';
  EXCEPTION WHEN insufficient_privilege THEN
    -- Expected
  END;

  -- 5. anon MUST NOT query rate_limits or moderation_audit_log or admin_users
  BEGIN
    PERFORM * FROM public.rate_limits LIMIT 1;
    RAISE EXCEPTION 'FAIL: anon could query rate_limits!';
  EXCEPTION WHEN insufficient_privilege THEN
  END;

  BEGIN
    PERFORM * FROM public.moderation_audit_log LIMIT 1;
    RAISE EXCEPTION 'FAIL: anon could query moderation_audit_log!';
  EXCEPTION WHEN insufficient_privilege THEN
  END;

  BEGIN
    PERFORM * FROM public.admin_users LIMIT 1;
    RAISE EXCEPTION 'FAIL: anon could query admin_users!';
  EXCEPTION WHEN insufficient_privilege THEN
  END;

  -- 6. anon MUST NOT insert/update/delete reviews directly
  BEGIN
    INSERT INTO public.reviews (
      school_id, role, title, rating, wlb_rating, salary_rating, mgmt_rating, infra_rating, growth_rating, pros, cons
    ) VALUES (
      '11111111-1111-4111-8111-000000000001', 'Parent', 'Bad Direct Insert', 5, 5, 5, 5, 5, 5, 'Trying bypass', 'Should fail'
    );
    RAISE EXCEPTION 'FAIL: anon could insert directly into reviews!';
  EXCEPTION WHEN insufficient_privilege THEN
  END;

  BEGIN
    UPDATE public.site_metrics SET total_visits = 999999 WHERE id = 1;
    RAISE EXCEPTION 'FAIL: anon could update site_metrics!';
  EXCEPTION WHEN insufficient_privilege THEN
  END;

  -- 7. anon MUST NOT execute privileged RPCs
  BEGIN
    PERFORM public.record_site_visit('fakehash000000000000', 30);
    RAISE EXCEPTION 'FAIL: anon could execute record_site_visit!';
  EXCEPTION WHEN insufficient_privilege THEN
  END;
END $$;

ROLLBACK;

SELECT 'PASS: All RLS and privilege assertions succeeded (rolled back cleanly).' AS result;
