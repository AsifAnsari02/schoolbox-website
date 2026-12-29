// SchoolBox read-only Supabase client + ephemeral Realtime Presence helper.
// Uses ONLY the public anon/publishable key. All writes go through /api/* Netlify Functions.

(function () {
  let client = null;
  let presenceChannel = null;
  let cleanupBound = false;

  function getClient(cfg) {
    if (client) return client;
    if (!cfg || !cfg.configured || !window.supabase || typeof window.supabase.createClient !== 'function') {
      return null;
    }
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      realtime: {
        params: {
          eventsPerSecond: 2
        }
      }
    });
    return client;
  }

  function mapSchool(row, imageMap) {
    return {
      id: row.id,
      slug: row.slug || '',
      name: row.name,
      city: row.city,
      state: row.state,
      board: row.board,
      type: row.type,
      established: row.established,
      ratio: row.student_teacher_ratio || '25:1',
      feeTier: row.fee_tier || 'Moderate',
      img: (imageMap && imageMap[row.image_key]) || (imageMap && imageMap.campus_1) || '',
      tags: Array.isArray(row.tags) ? row.tags : [],
      principalApprove: row.principal_approve_baseline,
      about: row.about || '',
      isSample: Boolean(row.is_sample)
    };
  }

  function mapReview(row) {
    return {
      id: row.id,
      schoolId: row.school_id,
      role: row.role,
      tenure: row.tenure || '',
      title: row.title,
      rating: Number(row.rating),
      subs: {
        wlb: Number(row.wlb_rating),
        sal: Number(row.salary_rating),
        mgmt: Number(row.mgmt_rating),
        infra: Number(row.infra_rating),
        growth: Number(row.growth_rating)
      },
      pros: row.pros,
      cons: row.cons,
      advice: row.advice || '',
      recommend: Boolean(row.recommend),
      helpful: Number(row.helpful_count || 0),
      isSample: Boolean(row.is_sample),
      date: row.submitted_date || String(row.created_at || '').slice(0, 10)
    };
  }

  function mapSalary(row) {
    return {
      id: row.id,
      schoolId: row.school_id,
      role: row.role,
      exp: Number(row.experience_years),
      ctc: Number(row.annual_ctc_lakhs),
      currency: row.currency || 'INR',
      unit: row.unit || 'lakhs_per_year',
      perks: row.perks || '',
      isSample: Boolean(row.is_sample)
    };
  }

  function mapInterview(row) {
    return {
      id: row.id,
      schoolId: row.school_id,
      role: row.role,
      difficulty: row.difficulty,
      outcome: row.outcome,
      process: row.process_summary,
      questions: row.questions_asked,
      isSample: Boolean(row.is_sample),
      date: row.interview_date || String(row.created_at || '').slice(0, 10)
    };
  }

  async function fetchApprovedData(cfg, imageMap) {
    const sb = getClient(cfg);
    if (!sb) throw new Error('Supabase client unavailable');

    const [schRes, revRes, salRes, intRes, statRes] = await Promise.all([
      sb.from('public_schools').select('*').order('name', { ascending: true }),
      sb.from('public_reviews').select('*').order('submitted_date', { ascending: false }).limit(500),
      sb.from('public_salaries').select('*').order('created_at', { ascending: false }).limit(500),
      sb.from('public_interviews').select('*').order('interview_date', { ascending: false }).limit(500),
      sb.from('public_site_stats').select('total_visits, total_page_views, updated_at').maybeSingle()
    ]);

    if (schRes.error) throw schRes.error;
    if (revRes.error) throw revRes.error;
    if (salRes.error) throw salRes.error;
    if (intRes.error) throw intRes.error;

    return {
      schools: (schRes.data || []).map(r => mapSchool(r, imageMap)),
      reviews: (revRes.data || []).map(mapReview),
      salaries: (salRes.data || []).map(mapSalary),
      interviews: (intRes.data || []).map(mapInterview),
      totalVisits: statRes.data ? Number(statRes.data.total_visits || 0) : null
    };
  }

  /**
   * Joins an ephemeral Supabase Realtime Presence channel for live visitor count.
   * Uses a random per-tab key (not derived from IP, account, or device fingerprint)
   * and NEVER exposes presence keys to the UI — only the approximate integer count.
   */
  function subscribeLiveVisitors(cfg, onCount, onStatus) {
    const sb = getClient(cfg);
    if (!sb) {
      if (onStatus) onStatus('offline');
      return () => {};
    }

    // Random ephemeral presence key unique to this tab (expires on disconnect/crash)
    const tabKey = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'tab-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

    const channel = sb.channel('schoolbox:live_visitors', {
      config: { presence: { key: tabKey } }
    });
    presenceChannel = channel;

    const emitCount = () => {
      try {
        const presenceState = channel.presenceState() || {};
        const count = Object.keys(presenceState).length;
        if (onCount) onCount(count);
      } catch {
        // Ignore transient state errors
      }
    };

    channel
      .on('presence', { event: 'sync' }, emitCount)
      .on('presence', { event: 'join' }, emitCount)
      .on('presence', { event: 'leave' }, emitCount)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          if (onStatus) onStatus('live');
          try {
            await channel.track({ active: true });
          } catch {
            if (onStatus) onStatus('error');
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (onStatus) onStatus('offline');
        }
      });

    const leaveCleanly = () => {
      if (presenceChannel) {
        try {
          presenceChannel.untrack();
          sb.removeChannel(presenceChannel);
        } catch {
          // Ignore unload errors
        }
        presenceChannel = null;
      }
    };

    if (!cleanupBound) {
      cleanupBound = true;
      window.addEventListener('pagehide', leaveCleanly);
      window.addEventListener('beforeunload', leaveCleanly);
    }

    return leaveCleanly;
  }

  window.SchoolBoxSupabase = {
    fetchApprovedData,
    subscribeLiveVisitors
  };
})();
