// /api/admin
// Strictly protected moderator/admin API.
// Checks Supabase Auth Bearer JWT + server-side membership in public.admin_users.

import { handlePreflight, jsonResponse, parseJsonBody, getCorsHeaders } from './_lib/http.mjs';
import { getSupabaseAdmin, requireAdminRole } from './_lib/supabase.mjs';
import {
  cleanText,
  isValidUuid,
  validateSchoolInput,
  validateReviewInput,
  validateSalaryInput,
  validateInterviewInput,
  toCsv
} from './_lib/validation.mjs';

const TARGET_TABLES = {
  school: 'schools',
  review: 'reviews',
  salary: 'salary_submissions',
  interview: 'interview_submissions',
  report: 'content_reports'
};

function sanitizeDateParam(raw, fallbackDaysAgo = null) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date();
  if (fallbackDaysAgo !== null) d.setUTCDate(d.getUTCDate() - fallbackDaysAgo);
  return d.toISOString().slice(0, 10);
}

export async function handler(event) {
  const pre = handlePreflight(event);
  if (pre) return pre;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return jsonResponse(503, { error: 'Backend is not configured yet.' }, event);
  }

  // Server-side auth + role check for EVERY request
  const auth = await requireAdminRole(event, supabase, ['moderator', 'admin']);
  if (auth.error) {
    return jsonResponse(auth.statusCode, { error: auth.error }, event);
  }

  const q = event.queryStringParameters || {};

  // ---------------- GET ----------------
  if (event.httpMethod === 'GET') {
    const action = String(q.action || 'overview').trim();

    if (action === 'overview') {
      const [
        pSchools, pReviews, pSalaries, pInterviews, pReports,
        aSchools, aReviews, aSalaries, aInterviews, statsRow
      ] = await Promise.all([
        supabase.from('schools').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('reviews').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('salary_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('interview_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('content_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
        supabase.from('schools').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
        supabase.from('reviews').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
        supabase.from('salary_submissions').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
        supabase.from('interview_submissions').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
        supabase.from('site_metrics').select('total_visits, total_page_views, updated_at').eq('id', 1).maybeSingle()
      ]);

      return jsonResponse(200, {
        ok: true,
        role: auth.role,
        pending: {
          schools: pSchools.count || 0,
          reviews: pReviews.count || 0,
          salaries: pSalaries.count || 0,
          interviews: pInterviews.count || 0,
          reports: pReports.count || 0
        },
        approved: {
          schools: aSchools.count || 0,
          reviews: aReviews.count || 0,
          salaries: aSalaries.count || 0,
          interviews: aInterviews.count || 0
        },
        metrics: {
          totalVisits: Number(statsRow.data?.total_visits ?? 0),
          totalPageViews: Number(statsRow.data?.total_page_views ?? 0),
          updatedAt: statsRow.data?.updated_at || null
        }
      }, event);
    }

    if (action === 'submissions') {
      const type = String(q.type || 'review').trim();
      const status = String(q.status || '').trim();
      const table = TARGET_TABLES[type];
      if (!table) return jsonResponse(400, { error: 'Invalid submission type.' }, event);

      // Explicitly exclude submission_token_hash even in admin UI
      const selectCols = {
        school: 'id, name, city, state, board, type, fee_tier, student_teacher_ratio, is_sample, status, moderation_note, created_at',
        review: 'id, school_id, role, tenure, title, rating, wlb_rating, salary_rating, mgmt_rating, infra_rating, growth_rating, pros, cons, advice, recommend, helpful_count, is_sample, status, moderation_note, submitted_date, created_at',
        salary: 'id, school_id, role, experience_years, annual_ctc_lakhs, perks, is_sample, status, moderation_note, created_at',
        interview: 'id, school_id, role, difficulty, outcome, process_summary, questions_asked, interview_date, is_sample, status, moderation_note, created_at',
        report: 'id, target_type, target_id, reason, details, status, created_at'
      }[type];

      let query = supabase.from(table).select(selectCols).order('created_at', { ascending: false }).limit(200);
      if (status && ['pending', 'approved', 'rejected', 'hidden', 'open', 'reviewed', 'dismissed', 'actioned'].includes(status)) {
        query = query.eq('status', status);
      }

      const { data, error } = await query;
      if (error) return jsonResponse(500, { error: 'Could not load submissions.' }, event);

      // Attach school names for readability
      const { data: schoolsList } = await supabase.from('schools').select('id, name, city');
      const schoolMap = Object.fromEntries((schoolsList || []).map(s => [s.id, `${s.name} (${s.city})`]));
      const items = (data || []).map(row => ({
        ...row,
        school_label: row.school_id ? (schoolMap[row.school_id] || 'Unknown school') : ''
      }));

      return jsonResponse(200, { ok: true, type, items }, event);
    }

    if (action === 'analytics') {
      if (auth.role !== 'admin') {
        return jsonResponse(403, { error: 'Admin role required for analytics access.' }, event);
      }

      const fromDate = sanitizeDateParam(q.from, 30);
      const toDate = sanitizeDateParam(q.to, 0);
      const fromIso = `${fromDate}T00:00:00.000Z`;
      const toIso = `${toDate}T23:59:59.999Z`;

      // Refresh daily aggregate rollup before returning
      await supabase.rpc('refresh_daily_site_metrics', {
        p_from_date: fromDate,
        p_to_date: toDate
      });

      const [dailyRes, eventsRes, schoolsRes, siteRes] = await Promise.all([
        supabase
          .from('daily_site_metrics')
          .select('*')
          .gte('metric_date', fromDate)
          .lte('metric_date', toDate)
          .order('metric_date', { ascending: true }),
        supabase
          .from('analytics_events')
          .select('event_name, occurred_at, anonymous_session_id, page_path, referrer_domain, device_category, browser_category, school_id')
          .gte('occurred_at', fromIso)
          .lte('occurred_at', toIso)
          .order('occurred_at', { ascending: false })
          .limit(10000),
        supabase.from('schools').select('id, name, city'),
        supabase.from('site_metrics').select('total_visits, total_page_views').eq('id', 1).maybeSingle()
      ]);

      const events = eventsRes.data || [];
      const daily = dailyRes.data || [];
      const schoolNames = Object.fromEntries((schoolsRes.data || []).map(s => [s.id, `${s.name} (${s.city})`]));

      const uniqueSessions = new Set();
      const eventCounts = {};
      const pageCounts = {};
      const schoolCounts = {};
      const deviceCounts = {};
      const browserCounts = {};
      const referrerCounts = {};

      for (const ev of events) {
        uniqueSessions.add(ev.anonymous_session_id);
        eventCounts[ev.event_name] = (eventCounts[ev.event_name] || 0) + 1;
        pageCounts[ev.page_path] = (pageCounts[ev.page_path] || 0) + 1;
        deviceCounts[ev.device_category] = (deviceCounts[ev.device_category] || 0) + 1;
        browserCounts[ev.browser_category] = (browserCounts[ev.browser_category] || 0) + 1;
        if (ev.referrer_domain) {
          referrerCounts[ev.referrer_domain] = (referrerCounts[ev.referrer_domain] || 0) + 1;
        }
        if (ev.event_name === 'school_profile_view' && ev.school_id) {
          schoolCounts[ev.school_id] = (schoolCounts[ev.school_id] || 0) + 1;
        }
      }

      const sortDesc = obj => Object.entries(obj)
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count);

      const pageViewsInRange = eventCounts.page_view || 0;
      const sessionsInRange = uniqueSessions.size;
      const safeRate = (num, den) => den > 0 ? Number(((num / den) * 100).toFixed(2)) : 0;

      const totalReviewSubs = daily.reduce((s, d) => s + Number(d.review_submissions || 0), 0);
      const totalSalarySubs = daily.reduce((s, d) => s + Number(d.salary_submissions || 0), 0);
      const totalInterviewSubs = daily.reduce((s, d) => s + Number(d.interview_submissions || 0), 0);
      const totalVisitsInRange = daily.reduce((s, d) => s + Number(d.visits || 0), 0);

      // Weekly & monthly rollups from daily series
      const monthlyMap = {};
      for (const d of daily) {
        const m = String(d.metric_date).slice(0, 7);
        if (!monthlyMap[m]) monthlyMap[m] = { month: m, visits: 0, page_views: 0, submissions: 0 };
        monthlyMap[m].visits += Number(d.visits || 0);
        monthlyMap[m].page_views += Number(d.page_views || 0);
        monthlyMap[m].submissions += Number(d.review_submissions || 0) + Number(d.salary_submissions || 0) + Number(d.interview_submissions || 0);
      }

      return jsonResponse(200, {
        ok: true,
        range: { from: fromDate, to: toDate },
        totals: {
          allTimeVisits: Number(siteRes.data?.total_visits ?? 0),
          allTimePageViews: Number(siteRes.data?.total_page_views ?? 0),
          rangeVisits: totalVisitsInRange,
          rangePageViews: pageViewsInRange,
          uniqueSessions: sessionsInRange,
          reviewSubmissions: totalReviewSubs,
          salarySubmissions: totalSalarySubs,
          interviewSubmissions: totalInterviewSubs
        },
        conversions: {
          reviewFormToSubmitPct: safeRate(eventCounts.review_submitted || 0, eventCounts.review_form_open || 0),
          salaryFormToSubmitPct: safeRate(eventCounts.salary_submitted || 0, eventCounts.salary_form_open || 0),
          interviewFormToSubmitPct: safeRate(eventCounts.interview_submitted || 0, eventCounts.interview_form_open || 0),
          sessionToReviewPct: safeRate(totalReviewSubs, totalVisitsInRange || sessionsInRange)
        },
        eventCounts,
        daily,
        monthly: Object.values(monthlyMap),
        topSchools: sortDesc(schoolCounts).slice(0, 10).map(x => ({
          schoolId: x.key,
          name: schoolNames[x.key] || 'Removed school',
          views: x.count
        })),
        topPages: sortDesc(pageCounts).slice(0, 10),
        devices: sortDesc(deviceCounts),
        browsers: sortDesc(browserCounts),
        referrers: sortDesc(referrerCounts).slice(0, 10)
      }, event);
    }

    if (action === 'audit') {
      const { data, error } = await supabase
        .from('moderation_audit_log')
        .select('id, actor_user_id, target_type, target_id, action, previous_status, new_status, note, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) return jsonResponse(500, { error: 'Could not load audit log.' }, event);
      return jsonResponse(200, { ok: true, items: data || [] }, event);
    }

    if (action === 'export') {
      if (auth.role !== 'admin') {
        return jsonResponse(403, { error: 'Admin role required for CSV exports.' }, event);
      }
      const dataset = String(q.dataset || 'aggregates').trim();
      const fromDate = sanitizeDateParam(q.from, 30);
      const toDate = sanitizeDateParam(q.to, 0);
      const fromIso = `${fromDate}T00:00:00.000Z`;
      const toIso = `${toDate}T23:59:59.999Z`;

      let csv = '';
      let filename = `schoolbox-${dataset}-${fromDate}-to-${toDate}.csv`;

      if (dataset === 'aggregates') {
        await supabase.rpc('refresh_daily_site_metrics', { p_from_date: fromDate, p_to_date: toDate });
        const { data } = await supabase
          .from('daily_site_metrics')
          .select('metric_date, visits, unique_sessions, page_views, review_submissions, salary_submissions, interview_submissions, school_submissions')
          .gte('metric_date', fromDate)
          .lte('metric_date', toDate)
          .order('metric_date', { ascending: true });
        csv = toCsv(
          ['metric_date', 'visits', 'unique_sessions', 'page_views', 'review_submissions', 'salary_submissions', 'interview_submissions', 'school_submissions'],
          data || []
        );
      } else if (dataset === 'events') {
        const { data } = await supabase
          .from('analytics_events')
          .select('occurred_at, event_name, anonymous_session_id, page_path, referrer_domain, device_category, browser_category, country_code, school_id, metadata')
          .gte('occurred_at', fromIso)
          .lte('occurred_at', toIso)
          .order('occurred_at', { ascending: false })
          .limit(20000);
        const rows = (data || []).map(r => ({
          ...r,
          metadata: JSON.stringify(r.metadata || {})
        }));
        csv = toCsv(
          ['occurred_at', 'event_name', 'anonymous_session_id', 'page_path', 'referrer_domain', 'device_category', 'browser_category', 'country_code', 'school_id', 'metadata'],
          rows
        );
      } else if (dataset === 'reviews') {
        const { data } = await supabase
          .from('public_reviews')
          .select('id, school_id, role, rating, wlb_rating, salary_rating, mgmt_rating, infra_rating, growth_rating, recommend, helpful_count, is_sample, submitted_date');
        csv = toCsv(
          ['id', 'school_id', 'role', 'rating', 'wlb_rating', 'salary_rating', 'mgmt_rating', 'infra_rating', 'growth_rating', 'recommend', 'helpful_count', 'is_sample', 'submitted_date'],
          data || []
        );
      } else if (dataset === 'salaries') {
        const { data } = await supabase
          .from('public_salaries')
          .select('id, school_id, role, experience_years, annual_ctc_lakhs, currency, unit, is_sample, created_at');
        csv = toCsv(
          ['id', 'school_id', 'role', 'experience_years', 'annual_ctc_lakhs', 'currency', 'unit', 'is_sample', 'created_at'],
          data || []
        );
      } else if (dataset === 'interviews') {
        const { data } = await supabase
          .from('public_interviews')
          .select('id, school_id, role, difficulty, outcome, interview_date, is_sample');
        csv = toCsv(
          ['id', 'school_id', 'role', 'difficulty', 'outcome', 'interview_date', 'is_sample'],
          data || []
        );
      } else {
        return jsonResponse(400, { error: 'Invalid export dataset.' }, event);
      }

      return {
        statusCode: 200,
        headers: {
          ...getCorsHeaders(event),
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, '')}"`,
          'Cache-Control': 'no-store'
        },
        body: csv
      };
    }

    return jsonResponse(400, { error: 'Unknown action.' }, event);
  }

  // ---------------- POST ----------------
  if (event.httpMethod === 'POST') {
    const parsed = parseJsonBody(event, { allowLarge: true });
    if (parsed.error) return jsonResponse(parsed.statusCode, { error: parsed.error }, event);
    const body = parsed.data;
    const action = String(body.action || '').trim();

    if (action === 'moderate') {
      const targetType = String(body.targetType || '').trim();
      const targetId = String(body.targetId || '').trim();
      const decision = String(body.decision || '').trim();
      const note = cleanText(body.note || '', 500);

      const table = TARGET_TABLES[targetType];
      if (!table || !isValidUuid(targetId)) {
        return jsonResponse(400, { error: 'Invalid moderation target.' }, event);
      }

      const validDecisions = targetType === 'report'
        ? ['dismiss', 'mark_actioned', 'delete']
        : ['approve', 'reject', 'hide', 'delete'];

      if (!validDecisions.includes(decision)) {
        return jsonResponse(400, { error: 'Invalid moderation decision.' }, event);
      }

      const { data: existing, error: findErr } = await supabase
        .from(table)
        .select('id, status')
        .eq('id', targetId)
        .maybeSingle();

      if (findErr || !existing) {
        return jsonResponse(404, { error: 'Record not found.' }, event);
      }

      let newStatus = null;
      if (decision === 'delete') {
        if (auth.role !== 'admin') {
          return jsonResponse(403, { error: 'Only admins can permanently delete records.' }, event);
        }
        const { error: delErr } = await supabase.from(table).delete().eq('id', targetId);
        if (delErr) return jsonResponse(500, { error: 'Delete failed.' }, event);
        newStatus = 'deleted';
      } else {
        const statusMap = {
          approve: 'approved',
          reject: 'rejected',
          hide: 'hidden',
          dismiss: 'dismissed',
          mark_actioned: 'actioned'
        };
        newStatus = statusMap[decision];
        const updatePatch = { status: newStatus };
        if (targetType !== 'report') {
          updatePatch.moderation_note = note || null;
        }
        const { error: updErr } = await supabase.from(table).update(updatePatch).eq('id', targetId);
        if (updErr) return jsonResponse(500, { error: 'Status update failed.' }, event);
      }

      await supabase.from('moderation_audit_log').insert({
        actor_user_id: auth.userId,
        target_type: targetType,
        target_id: targetId,
        action: decision,
        previous_status: existing.status,
        new_status: newStatus,
        note: note || null
      });

      return jsonResponse(200, { ok: true, id: targetId, newStatus }, event);
    }

    if (action === 'import-preview' || action === 'import-commit') {
      if (auth.role !== 'admin') {
        return jsonResponse(403, { error: 'Admin role required for legacy JSON imports.' }, event);
      }

      const payload = body.payload;
      if (!payload || typeof payload !== 'object' || !Array.isArray(payload.schools)) {
        return jsonResponse(400, { error: 'Invalid backup JSON: expected an object containing a schools array.' }, event);
      }

      const importAsStatus = body.importStatus === 'approved' ? 'approved' : 'pending';
      const { data: existingSchools } = await supabase.from('schools').select('id, name, city');
      const existingSchoolByKey = new Map();
      for (const s of (existingSchools || [])) {
        existingSchoolByKey.set(`${s.name.toLowerCase().trim()}|${s.city.toLowerCase().trim()}`, s.id);
      }

      const summary = {
        schoolsValid: [],
        schoolsSkippedDup: 0,
        schoolsInvalid: [],
        reviewsValid: [],
        reviewsInvalid: [],
        salariesValid: [],
        salariesInvalid: [],
        interviewsValid: [],
        interviewsInvalid: []
      };

      const legacyIdToMeta = new Map();
      for (const raw of payload.schools.slice(0, 100)) {
        const key = `${String(raw?.name || '').toLowerCase().trim()}|${String(raw?.city || '').toLowerCase().trim()}`;
        if (existingSchoolByKey.has(key)) {
          summary.schoolsSkippedDup += 1;
          legacyIdToMeta.set(raw.id, { existingId: existingSchoolByKey.get(key) });
          continue;
        }
        const v = validateSchoolInput({
          name: raw?.name,
          city: raw?.city,
          state: raw?.state,
          board: raw?.board,
          type: raw?.type,
          ratio: raw?.ratio,
          feeTier: raw?.feeTier || 'Moderate',
          about: raw?.about
        });
        if (v.error) {
          summary.schoolsInvalid.push({ name: raw?.name || '(unnamed)', error: v.error });
        } else {
          const item = { legacyId: raw.id, data: { ...v.data, status: importAsStatus, is_sample: Boolean(body.markAsSample) } };
          summary.schoolsValid.push(item);
          legacyIdToMeta.set(raw.id, { key });
        }
      }

      const dummyUuid = '00000000-0000-4000-8000-000000000000';
      for (const raw of (Array.isArray(payload.reviews) ? payload.reviews : []).slice(0, 300)) {
        const v = validateReviewInput({ ...raw, schoolId: dummyUuid });
        if (v.error || !legacyIdToMeta.has(raw?.schoolId)) {
          summary.reviewsInvalid.push({ title: raw?.title || '(untitled)', error: v.error || 'Unknown school reference.' });
        } else {
          summary.reviewsValid.push({ legacySchoolId: raw.schoolId, data: v.data });
        }
      }

      for (const raw of (Array.isArray(payload.salaries) ? payload.salaries : []).slice(0, 300)) {
        const v = validateSalaryInput({ ...raw, schoolId: dummyUuid });
        if (v.error || !legacyIdToMeta.has(raw?.schoolId)) {
          summary.salariesInvalid.push({ role: raw?.role || '(unknown)', error: v.error || 'Unknown school reference.' });
        } else {
          summary.salariesValid.push({ legacySchoolId: raw.schoolId, data: v.data });
        }
      }

      for (const raw of (Array.isArray(payload.interviews) ? payload.interviews : []).slice(0, 300)) {
        const v = validateInterviewInput({ ...raw, schoolId: dummyUuid });
        if (v.error || !legacyIdToMeta.has(raw?.schoolId)) {
          summary.interviewsInvalid.push({ role: raw?.role || '(unknown)', error: v.error || 'Unknown school reference.' });
        } else {
          summary.interviewsValid.push({ legacySchoolId: raw.schoolId, data: v.data });
        }
      }

      if (action === 'import-preview') {
        return jsonResponse(200, {
          ok: true,
          preview: {
            schoolsToCreate: summary.schoolsValid.length,
            schoolsSkippedDuplicates: summary.schoolsSkippedDup,
            schoolsInvalid: summary.schoolsInvalid.slice(0, 10),
            reviewsToCreate: summary.reviewsValid.length,
            reviewsInvalid: summary.reviewsInvalid.slice(0, 10),
            salariesToCreate: summary.salariesValid.length,
            salariesInvalid: summary.salariesInvalid.slice(0, 10),
            interviewsToCreate: summary.interviewsValid.length,
            interviewsInvalid: summary.interviewsInvalid.slice(0, 10)
          }
        }, event);
      }

      // Commit validated rows
      const resolvedSchoolIds = new Map();
      for (const [legacyId, meta] of legacyIdToMeta.entries()) {
        if (meta.existingId) resolvedSchoolIds.set(legacyId, meta.existingId);
      }

      let insertedSchools = 0;
      for (const s of summary.schoolsValid) {
        const { data: created } = await supabase.from('schools').insert(s.data).select('id').single();
        if (created?.id) {
          resolvedSchoolIds.set(s.legacyId, created.id);
          insertedSchools += 1;
        }
      }

      let insertedReviews = 0;
      for (const r of summary.reviewsValid) {
        const sid = resolvedSchoolIds.get(r.legacySchoolId);
        if (!sid) continue;
        // Guard against duplicate review title+school
        const { count } = await supabase
          .from('reviews')
          .select('id', { count: 'exact', head: true })
          .eq('school_id', sid)
          .eq('title', r.data.title);
        if ((count || 0) > 0) continue;
        const { error } = await supabase.from('reviews').insert({
          ...r.data,
          school_id: sid,
          status: importAsStatus,
          is_sample: Boolean(body.markAsSample)
        });
        if (!error) insertedReviews += 1;
      }

      let insertedSalaries = 0;
      for (const sal of summary.salariesValid) {
        const sid = resolvedSchoolIds.get(sal.legacySchoolId);
        if (!sid) continue;
        const { error } = await supabase.from('salary_submissions').insert({
          ...sal.data,
          school_id: sid,
          status: importAsStatus,
          is_sample: Boolean(body.markAsSample)
        });
        if (!error) insertedSalaries += 1;
      }

      let insertedInterviews = 0;
      for (const iv of summary.interviewsValid) {
        const sid = resolvedSchoolIds.get(iv.legacySchoolId);
        if (!sid) continue;
        const { error } = await supabase.from('interview_submissions').insert({
          ...iv.data,
          school_id: sid,
          status: importAsStatus,
          is_sample: Boolean(body.markAsSample)
        });
        if (!error) insertedInterviews += 1;
      }

      await supabase.from('moderation_audit_log').insert({
        actor_user_id: auth.userId,
        target_type: 'import',
        target_id: 'legacy-json',
        action: 'import_commit',
        new_status: importAsStatus,
        note: `Imported schools=${insertedSchools}, reviews=${insertedReviews}, salaries=${insertedSalaries}, interviews=${insertedInterviews}`
      });

      return jsonResponse(200, {
        ok: true,
        imported: {
          schools: insertedSchools,
          reviews: insertedReviews,
          salaries: insertedSalaries,
          interviews: insertedInterviews,
          schoolsSkippedDuplicates: summary.schoolsSkippedDup
        }
      }, event);
    }

    if (action === 'purge-expired') {
      if (auth.role !== 'admin') {
        return jsonResponse(403, { error: 'Admin role required.' }, event);
      }
      const { data, error } = await supabase.rpc('purge_expired_privacy_data', {
        p_analytics_retention_days: 365,
        p_token_retention_days: 30
      });
      if (error) return jsonResponse(500, { error: 'Retention purge failed.' }, event);

      await supabase.from('moderation_audit_log').insert({
        actor_user_id: auth.userId,
        target_type: 'retention',
        target_id: 'purge',
        action: 'purge_expired',
        note: JSON.stringify(data || {})
      });
      return jsonResponse(200, { ok: true, result: data }, event);
    }

    return jsonResponse(400, { error: 'Unknown admin action.' }, event);
  }

  return jsonResponse(405, { error: 'Method not allowed.' }, event);
}
