// SchoolBox protected Admin / Moderator dashboard logic.
// All privileged actions go through /api/admin with Supabase Auth JWT,
// verified server-side against public.admin_users.

(function () {
  let sb = null;
  let accessToken = '';
  let currentRole = '';
  let trendChart = null;
  let loadedImportJson = null;

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function toast(msg, type = 'success') {
    const host = document.getElementById('adminToast');
    const el = document.createElement('div');
    const cls = type === 'error' ? 'bg-rose-600' : type === 'info' ? 'bg-slate-800' : 'bg-emerald-600';
    el.className = `${cls} text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold`;
    el.textContent = String(msg || '');
    host.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  async function apiGet(params) {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`/api/admin?${qs}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  async function apiPost(body) {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function setDefaultDates() {
    const to = new Date();
    const from = new Date();
    from.setUTCDate(from.getUTCDate() - 30);
    document.getElementById('anFrom').value = from.toISOString().slice(0, 10);
    document.getElementById('anTo').value = to.toISOString().slice(0, 10);
  }

  function switchTab(tab) {
    document.querySelectorAll('.admin-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.admin-panel').forEach(p => p.classList.toggle('hidden', p.id !== `panel-${tab}`));
    if (tab === 'moderation') loadModeration();
    if (tab === 'analytics') loadAnalytics();
    if (tab === 'audit') loadAudit();
  }

  async function loadOverview() {
    const data = await apiGet({ action: 'overview' });
    currentRole = data.role;
    const badge = document.getElementById('adminRoleBadge');
    badge.textContent = currentRole;
    badge.classList.remove('hidden');

    document.getElementById('ovPendingReviews').textContent = data.pending.reviews;
    document.getElementById('ovPendingSalaries').textContent = data.pending.salaries;
    document.getElementById('ovPendingInterviews').textContent = data.pending.interviews;
    document.getElementById('ovOpenReports').textContent = data.pending.reports;
    document.getElementById('ovTotalVisits').textContent = Number(data.metrics.totalVisits || 0).toLocaleString('en-IN');
  }

  function renderModerationCard(type, item) {
    const statusCls = item.status === 'approved' || item.status === 'actioned'
      ? 'bg-emerald-50 text-emerald-700'
      : item.status === 'rejected' || item.status === 'dismissed'
        ? 'bg-rose-50 text-rose-700'
        : item.status === 'hidden'
          ? 'bg-slate-200 text-slate-700'
          : 'bg-amber-50 text-amber-800';

    let bodyHtml = '';
    if (type === 'review') {
      bodyHtml = `
        <div class="font-bold text-sm text-slate-900">${esc(item.title)} <span class="text-xs font-semibold text-emerald-700">(${esc(item.rating)}/5)</span></div>
        <div class="text-xs text-slate-500">${esc(item.school_label)} · ${esc(item.role)} ${item.tenure ? '· ' + esc(item.tenure) : ''}</div>
        <div class="grid sm:grid-cols-2 gap-2 text-xs mt-2">
          <div class="bg-emerald-50/60 p-2 rounded-lg"><strong class="text-emerald-800">Pros:</strong> ${esc(item.pros)}</div>
          <div class="bg-rose-50/60 p-2 rounded-lg"><strong class="text-rose-800">Cons:</strong> ${esc(item.cons)}</div>
        </div>
        ${item.advice ? `<div class="text-xs text-slate-600 mt-1"><strong>Advice:</strong> ${esc(item.advice)}</div>` : ''}
      `;
    } else if (type === 'salary') {
      bodyHtml = `
        <div class="font-bold text-sm text-slate-900">${esc(item.role)} — ₹${Number(item.annual_ctc_lakhs).toFixed(2)}L/yr (${esc(item.experience_years)} yrs exp)</div>
        <div class="text-xs text-slate-500">${esc(item.school_label)} ${item.perks ? '· Perks: ' + esc(item.perks) : ''}</div>
      `;
    } else if (type === 'interview') {
      bodyHtml = `
        <div class="font-bold text-sm text-slate-900">${esc(item.role)} (${esc(item.difficulty)} · ${esc(item.outcome)})</div>
        <div class="text-xs text-slate-500">${esc(item.school_label)}</div>
        <div class="text-xs text-slate-700 mt-1"><strong>Process:</strong> ${esc(item.process_summary)}</div>
        <div class="text-xs text-slate-700 mt-1"><strong>Questions:</strong> ${esc(item.questions_asked)}</div>
      `;
    } else if (type === 'school') {
      bodyHtml = `
        <div class="font-bold text-sm text-slate-900">${esc(item.name)}</div>
        <div class="text-xs text-slate-500">${esc(item.city)}, ${esc(item.state)} · ${esc(item.board)} · ${esc(item.type)} · ${esc(item.fee_tier)} · Ratio ${esc(item.student_teacher_ratio)}</div>
      `;
    } else {
      bodyHtml = `
        <div class="font-bold text-sm text-slate-900">Report on ${esc(item.target_type)} (${esc(item.reason)})</div>
        <div class="text-xs text-slate-500">Target ID: ${esc(item.target_id)}</div>
        ${item.details ? `<div class="text-xs text-slate-700 mt-1">${esc(item.details)}</div>` : ''}
      `;
    }

    const buttons = type === 'report'
      ? `
        <button data-decision="mark_actioned" data-type="${type}" data-id="${esc(item.id)}" class="mod-action-btn px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Mark Actioned</button>
        <button data-decision="dismiss" data-type="${type}" data-id="${esc(item.id)}" class="mod-action-btn px-2.5 py-1 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold hover:bg-slate-300">Dismiss</button>
      `
      : `
        <button data-decision="approve" data-type="${type}" data-id="${esc(item.id)}" class="mod-action-btn px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Approve</button>
        <button data-decision="reject" data-type="${type}" data-id="${esc(item.id)}" class="mod-action-btn px-2.5 py-1 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600">Reject</button>
        <button data-decision="hide" data-type="${type}" data-id="${esc(item.id)}" class="mod-action-btn px-2.5 py-1 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold hover:bg-slate-300">Hide</button>
      `;

    const deleteBtn = currentRole === 'admin'
      ? `<button data-decision="delete" data-type="${type}" data-id="${esc(item.id)}" class="mod-action-btn px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-100">Delete</button>`
      : '';

    return `
      <article class="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${statusCls}">${esc(item.status)}</span>
            ${item.is_sample ? '<span class="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-semibold">Sample</span>' : ''}
            <span class="text-[11px] text-slate-400">${esc(String(item.created_at || '').slice(0, 16).replace('T', ' '))} UTC</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">${buttons}${deleteBtn}</div>
        </div>
        ${bodyHtml}
      </article>
    `;
  }

  async function loadModeration() {
    const type = document.getElementById('modType').value;
    let status = document.getElementById('modStatus').value;
    if (type === 'report' && status === 'pending') status = 'open';

    const listEl = document.getElementById('modList');
    listEl.innerHTML = '<div class="text-xs text-slate-500 p-4">Loading queue...</div>';
    try {
      const data = await apiGet({ action: 'submissions', type, status });
      listEl.innerHTML = data.items.length
        ? data.items.map(i => renderModerationCard(type, i)).join('')
        : '<div class="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">No items in this queue.</div>';
    } catch (err) {
      listEl.innerHTML = `<div class="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-700">${esc(err.message)}</div>`;
    }
  }

  async function loadAnalytics() {
    const from = document.getElementById('anFrom').value;
    const to = document.getElementById('anTo').value;
    const errBox = document.getElementById('anError');
    errBox.classList.add('hidden');
    try {
      const data = await apiGet({ action: 'analytics', from, to });
      const t = data.totals;
      document.getElementById('anKpiRow').innerHTML = [
        ['Range Visits (Sessions)', t.rangeVisits],
        ['Range Page Views', t.rangePageViews],
        ['Unique Sessions (Events)', t.uniqueSessions],
        ['New Submissions', t.reviewSubmissions + t.salarySubmissions + t.interviewSubmissions]
      ].map(([lbl, val]) => `
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-[11px] font-medium text-slate-500">${esc(lbl)}</div>
          <div class="text-2xl font-extrabold text-slate-900 mt-1">${Number(val || 0).toLocaleString('en-IN')}</div>
        </div>
      `).join('');

      if (trendChart) trendChart.destroy();
      trendChart = new Chart(document.getElementById('anTrendChart'), {
        type: 'line',
        data: {
          labels: data.daily.map(d => d.metric_date),
          datasets: [
            { label: 'Visits', data: data.daily.map(d => d.visits), borderColor: '#00a264', backgroundColor: 'rgba(0,162,100,0.1)', tension: 0.25, fill: true },
            { label: 'Page Views', data: data.daily.map(d => d.page_views), borderColor: '#4f46e5', tension: 0.25 },
            { label: 'Submissions', data: data.daily.map(d => Number(d.review_submissions) + Number(d.salary_submissions) + Number(d.interview_submissions)), borderColor: '#f59e0b', tension: 0.25 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
      });

      document.getElementById('anTopSchools').innerHTML = data.topSchools.length
        ? data.topSchools.map(s => `<li class="flex justify-between gap-2"><span class="truncate">${esc(s.name)}</span><strong>${s.views}</strong></li>`).join('')
        : '<li class="text-slate-400">No school views recorded in range.</li>';

      document.getElementById('anTopPages').innerHTML = data.topPages.length
        ? data.topPages.map(p => `<li class="flex justify-between gap-2"><span class="truncate font-mono text-[11px]">${esc(p.key)}</span><strong>${p.count}</strong></li>`).join('')
        : '<li class="text-slate-400">No page views recorded in range.</li>';

      document.getElementById('anReferrers').innerHTML = data.referrers.length
        ? data.referrers.map(r => `<li class="flex justify-between gap-2"><span class="truncate">${esc(r.key)}</span><strong>${r.count}</strong></li>`).join('')
        : '<li class="text-slate-400">Direct / none</li>';

      document.getElementById('anDevices').innerHTML = data.devices.length
        ? data.devices.map(d => `<li class="flex justify-between gap-2"><span class="capitalize">${esc(d.key)}</span><strong>${d.count}</strong></li>`).join('')
        : '<li class="text-slate-400">No device events yet.</li>';

      const c = data.conversions;
      document.getElementById('anConversions').innerHTML = `
        <div class="text-[10px] font-bold uppercase text-slate-400 mb-1">Conversions</div>
        <div class="flex justify-between"><span>Review form → submit</span><strong>${c.reviewFormToSubmitPct}%</strong></div>
        <div class="flex justify-between"><span>Salary form → submit</span><strong>${c.salaryFormToSubmitPct}%</strong></div>
        <div class="flex justify-between"><span>Interview form → submit</span><strong>${c.interviewFormToSubmitPct}%</strong></div>
        <div class="flex justify-between"><span>Session → review</span><strong>${c.sessionToReviewPct}%</strong></div>
      `;
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  }

  async function downloadCsv(dataset) {
    const from = document.getElementById('anFrom').value;
    const to = document.getElementById('anTo').value;
    try {
      const qs = new URLSearchParams({ action: 'export', dataset, from, to }).toString();
      const res = await fetch(`/api/admin?${qs}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `schoolbox-${dataset}-${from}-to-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast(`Exported ${dataset} CSV.`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function loadAudit() {
    const body = document.getElementById('auditBody');
    body.innerHTML = '<tr><td colspan="5" class="px-4 py-4 text-slate-500">Loading...</td></tr>';
    try {
      const data = await apiGet({ action: 'audit' });
      body.innerHTML = data.items.length
        ? data.items.map(a => `
          <tr>
            <td class="px-4 py-2.5 text-slate-500 whitespace-nowrap">${esc(String(a.created_at || '').slice(0, 19).replace('T', ' '))}</td>
            <td class="px-4 py-2.5 font-semibold text-slate-800">${esc(a.action)}</td>
            <td class="px-4 py-2.5 text-slate-600">${esc(a.target_type)} <span class="text-slate-400 font-mono text-[10px]">${esc(String(a.target_id).slice(0, 8))}</span></td>
            <td class="px-4 py-2.5 text-slate-600">${esc(a.previous_status || '—')} → <strong>${esc(a.new_status || '—')}</strong></td>
            <td class="px-4 py-2.5 text-slate-500">${esc(a.note || '—')}</td>
          </tr>
        `).join('')
        : '<tr><td colspan="5" class="px-4 py-6 text-center text-slate-400">No audit entries yet.</td></tr>';
    } catch (err) {
      body.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-rose-600">${esc(err.message)}</td></tr>`;
    }
  }

  async function showAuthenticatedSession(session) {
    accessToken = session.access_token;
    document.getElementById('loginSection').classList.add('hidden');
    document.getElementById('dashboardSection').classList.remove('hidden');
    document.getElementById('signOutBtn').classList.remove('hidden');
    try {
      await loadOverview();
      await loadModeration();
    } catch (err) {
      toast(err.message, 'error');
      document.getElementById('dashboardSection').classList.add('hidden');
      document.getElementById('loginSection').classList.remove('hidden');
      const le = document.getElementById('loginError');
      le.textContent = err.message;
      le.classList.remove('hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    setDefaultDates();
    lucide.createIcons();

    const cfg = await window.SchoolBoxConfig.loadPublicConfig();
    if (!cfg.configured) {
      document.getElementById('unconfiguredBox').classList.remove('hidden');
      return;
    }

    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true }
    });

    const { data: { session } } = await sb.auth.getSession();
    if (session) {
      await showAuthenticatedSession(session);
    } else {
      document.getElementById('loginSection').classList.remove('hidden');
    }

    document.getElementById('loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('loginError');
      errEl.classList.add('hidden');
      const btn = document.getElementById('loginSubmitBtn');
      btn.disabled = true;
      btn.textContent = 'Signing in...';
      try {
        const { data, error } = await sb.auth.signInWithPassword({
          email: document.getElementById('loginEmail').value.trim(),
          password: document.getElementById('loginPassword').value
        });
        if (error) throw error;
        await showAuthenticatedSession(data.session);
      } catch (err) {
        errEl.textContent = err.message || 'Sign-in failed.';
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sign In';
      }
    });

    document.getElementById('signOutBtn').addEventListener('click', async () => {
      await sb.auth.signOut();
      accessToken = '';
      location.reload();
    });

    document.querySelectorAll('.admin-tab').forEach(b => {
      b.addEventListener('click', () => switchTab(b.dataset.tab));
    });

    document.getElementById('modType').addEventListener('change', loadModeration);
    document.getElementById('modStatus').addEventListener('change', loadModeration);
    document.getElementById('modRefreshBtn').addEventListener('click', async () => {
      await loadOverview();
      await loadModeration();
    });

    document.body.addEventListener('click', async e => {
      const btn = e.target.closest('.mod-action-btn');
      if (!btn) return;
      const { decision, type, id } = btn.dataset;
      if (decision === 'delete' && !confirm('Permanently delete this record?')) return;
      const note = decision === 'reject' || decision === 'hide'
        ? (prompt('Optional internal moderation note:') || '')
        : '';
      try {
        await apiPost({ action: 'moderate', targetType: type, targetId: id, decision, note });
        toast(`Action "${decision}" applied.`);
        await loadOverview();
        await loadModeration();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('anLoadBtn').addEventListener('click', loadAnalytics);
    document.querySelectorAll('.export-csv-btn').forEach(b => {
      b.addEventListener('click', () => downloadCsv(b.dataset.export));
    });

    document.getElementById('legacyJsonFile').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          loadedImportJson = JSON.parse(String(reader.result));
          document.getElementById('importCommitBtn').disabled = true;
          toast('File loaded. Click "Validate & Preview" first.', 'info');
        } catch {
          loadedImportJson = null;
          toast('Invalid JSON file.', 'error');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('importPreviewBtn').addEventListener('click', async () => {
      if (!loadedImportJson) { toast('Choose a JSON file first.', 'error'); return; }
      const out = document.getElementById('importOutput');
      try {
        const res = await apiPost({
          action: 'import-preview',
          payload: loadedImportJson,
          importStatus: document.getElementById('importStatusSelect').value,
          markAsSample: document.getElementById('importMarkSample').checked
        });
        out.textContent = JSON.stringify(res.preview, null, 2);
        out.classList.remove('hidden');
        document.getElementById('importCommitBtn').disabled = false;
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('importCommitBtn').addEventListener('click', async () => {
      if (!loadedImportJson || !confirm('Commit validated rows into Supabase Postgres?')) return;
      const out = document.getElementById('importOutput');
      try {
        const res = await apiPost({
          action: 'import-commit',
          payload: loadedImportJson,
          importStatus: document.getElementById('importStatusSelect').value,
          markAsSample: document.getElementById('importMarkSample').checked
        });
        out.textContent = JSON.stringify(res.imported, null, 2);
        document.getElementById('importCommitBtn').disabled = true;
        toast('Import committed!');
        await loadOverview();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('auditRefreshBtn').addEventListener('click', loadAudit);
    document.getElementById('purgeExpiredBtn').addEventListener('click', async () => {
      if (!confirm('Purge expired rate limits, old sessions, expired analytics events, and submission tokens?')) return;
      try {
        const res = await apiPost({ action: 'purge-expired' });
        toast(`Purge complete: ${JSON.stringify(res.result)}`, 'info');
        await loadAudit();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
})();
