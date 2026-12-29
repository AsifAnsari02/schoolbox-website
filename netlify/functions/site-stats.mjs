// GET /api/stats
// Public read-only aggregate counters (briefly cached for 15 seconds).

import { handlePreflight, jsonResponse } from './_lib/http.mjs';
import { getSupabaseAdmin } from './_lib/supabase.mjs';

export async function handler(event) {
  const pre = handlePreflight(event);
  if (pre) return pre;
  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { error: 'Method not allowed.' }, event);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return jsonResponse(503, { error: 'Backend is not configured yet.' }, event);
  }

  const { data, error } = await supabase
    .from('public_site_stats')
    .select('total_visits, total_page_views, approved_schools, approved_reviews, approved_salaries, approved_interviews, avg_ctc_lakhs, updated_at')
    .maybeSingle();

  if (error) {
    return jsonResponse(500, { error: 'Could not load aggregate statistics.' }, event);
  }

  return jsonResponse(200, {
    ok: true,
    totalVisits: Number(data?.total_visits ?? 0),
    totalPageViews: Number(data?.total_page_views ?? 0),
    approvedSchools: Number(data?.approved_schools ?? 0),
    approvedReviews: Number(data?.approved_reviews ?? 0),
    approvedSalaries: Number(data?.approved_salaries ?? 0),
    approvedInterviews: Number(data?.approved_interviews ?? 0),
    avgCtcLakhs: data?.avg_ctc_lakhs !== null ? Number(data.avg_ctc_lakhs) : 0,
    updatedAt: data?.updated_at || null,
    cacheSeconds: 15
  }, event, {
    'Cache-Control': 'public, max-age=15'
  });
}
