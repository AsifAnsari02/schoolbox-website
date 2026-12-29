// Strict server-side validation, sanitization, spam guards & CSV safety.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_BOARDS = ['CBSE', 'ICSE', 'IB', 'State'];
export const ALLOWED_SCHOOL_TYPES = ['Day', 'Day-cum-Boarding', 'Boarding'];
export const ALLOWED_FEE_TIERS = ['Affordable', 'Moderate', 'Premium'];
export const ALLOWED_REVIEW_ROLES = ['Teacher / Faculty', 'Parent', 'Student / Alumni', 'Admin / Staff'];
export const ALLOWED_SALARY_ROLES = ['PRT', 'TGT', 'PGT', 'Coordinator', 'Principal', 'Counsellor', 'Lab Assistant'];
export const ALLOWED_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
export const ALLOWED_OUTCOMES = ['Selected', 'Pending', 'Not Selected'];
export const ALLOWED_REPORT_REASONS = ['spam', 'personal_info', 'abusive', 'inaccurate', 'duplicate', 'other'];
export const ALLOWED_ANALYTICS_EVENTS = [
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
];

// Strictly allowlisted non-identifying analytics metadata keys
export const ALLOWED_METADATA_KEYS = {
  page_view: ['view'],
  school_profile_view: ['subtab'],
  review_list_view: ['sort'],
  review_form_open: ['source'],
  review_submitted: ['role'],
  salary_form_open: ['source'],
  salary_submitted: ['role'],
  interview_form_open: ['source'],
  interview_submitted: ['difficulty', 'outcome'],
  search_performed: ['scope', 'has_city', 'has_query'],
  filter_applied: ['filter_type', 'filter_value'],
  outbound_link_clicked: ['link_type']
};

export function cleanText(value, maxLen) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

export function isValidUuid(value) {
  return UUID_RE.test(String(value || ''));
}

export function countUrls(text) {
  const matches = String(text || '').match(/https?:\/\/|www\./gi);
  return matches ? matches.length : 0;
}

export function checkSpamSignals(fields = []) {
  const joined = fields.join(' ');
  if (countUrls(joined) > 2) {
    return 'Submission rejected: too many external links.';
  }
  if (/(.)\1{14,}/.test(joined)) {
    return 'Submission rejected: repeated character spam detected.';
  }
  return null;
}

export function validateInt(value, min, max, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    return { error: `${label} must be an integer between ${min} and ${max}.` };
  }
  return { value: n };
}

export function validateReviewInput(body) {
  if (!isValidUuid(body.schoolId)) return { error: 'Please select a valid school.' };
  if (!ALLOWED_REVIEW_ROLES.includes(body.role)) return { error: 'Invalid role selected.' };

  const title = cleanText(body.title, 120);
  const tenure = cleanText(body.tenure, 80);
  const pros = cleanText(body.pros, 2000);
  const cons = cleanText(body.cons, 2000);
  const advice = cleanText(body.advice, 1000);

  if (title.length < 3) return { error: 'Review title must be at least 3 characters.' };
  if (pros.length < 5) return { error: 'Pros must be at least 5 characters.' };
  if (cons.length < 5) return { error: 'Cons must be at least 5 characters.' };

  const spamErr = checkSpamSignals([title, tenure, pros, cons, advice]);
  if (spamErr) return { error: spamErr };

  const rating = validateInt(body.rating, 1, 5, 'Overall rating');
  const wlb = validateInt(body.subs?.wlb ?? body.wlb, 1, 5, 'Work-life balance rating');
  const sal = validateInt(body.subs?.sal ?? body.sal, 1, 5, 'Salary rating');
  const mgmt = validateInt(body.subs?.mgmt ?? body.mgmt, 1, 5, 'Management rating');
  const infra = validateInt(body.subs?.infra ?? body.infra, 1, 5, 'Infrastructure rating');
  const growth = validateInt(body.subs?.growth ?? body.growth, 1, 5, 'Growth rating');
  for (const r of [rating, wlb, sal, mgmt, infra, growth]) {
    if (r.error) return r;
  }

  return {
    data: {
      school_id: body.schoolId,
      role: body.role,
      tenure,
      title,
      rating: rating.value,
      wlb_rating: wlb.value,
      salary_rating: sal.value,
      mgmt_rating: mgmt.value,
      infra_rating: infra.value,
      growth_rating: growth.value,
      pros,
      cons,
      advice,
      recommend: Boolean(body.recommend)
    }
  };
}

export function validateSalaryInput(body) {
  if (!isValidUuid(body.schoolId)) return { error: 'Please select a valid school.' };
  if (!ALLOWED_SALARY_ROLES.includes(body.role)) return { error: 'Invalid salary role.' };

  const exp = validateInt(body.exp, 0, 50, 'Experience');
  if (exp.error) return exp;

  const ctc = Number(body.ctc);
  if (!Number.isFinite(ctc) || ctc < 0.5 || ctc > 200) {
    return { error: 'Annual CTC must be between 0.5 and 200 INR Lakhs.' };
  }
  const perks = cleanText(body.perks, 240);
  const spamErr = checkSpamSignals([perks]);
  if (spamErr) return { error: spamErr };

  return {
    data: {
      school_id: body.schoolId,
      role: body.role,
      experience_years: exp.value,
      annual_ctc_lakhs: Number(ctc.toFixed(2)),
      currency: 'INR',
      unit: 'lakhs_per_year',
      perks
    }
  };
}

export function validateInterviewInput(body) {
  if (!isValidUuid(body.schoolId)) return { error: 'Please select a valid school.' };
  const role = cleanText(body.role, 100);
  if (role.length < 2) return { error: 'Role must be at least 2 characters.' };
  if (!ALLOWED_DIFFICULTIES.includes(body.difficulty)) return { error: 'Invalid difficulty level.' };
  if (!ALLOWED_OUTCOMES.includes(body.outcome)) return { error: 'Invalid interview outcome.' };

  const processSummary = cleanText(body.process, 2000);
  const questionsAsked = cleanText(body.questions, 2000);
  if (processSummary.length < 5) return { error: 'Interview process must be at least 5 characters.' };
  if (questionsAsked.length < 5) return { error: 'Questions asked must be at least 5 characters.' };

  const spamErr = checkSpamSignals([role, processSummary, questionsAsked]);
  if (spamErr) return { error: spamErr };

  return {
    data: {
      school_id: body.schoolId,
      role,
      difficulty: body.difficulty,
      outcome: body.outcome,
      process_summary: processSummary,
      questions_asked: questionsAsked
    }
  };
}

export function validateSchoolInput(body) {
  const name = cleanText(body.name, 140);
  const city = cleanText(body.city, 80);
  const state = cleanText(body.state, 80);
  const ratio = cleanText(body.ratio || '25:1', 20);
  const about = cleanText(body.about || 'Community-submitted school profile awaiting moderation.', 1000);
  const schoolType = body.schoolType || body.type;

  if (name.length < 2) return { error: 'School name must be at least 2 characters.' };
  if (city.length < 2) return { error: 'City must be at least 2 characters.' };
  if (state.length < 2) return { error: 'State must be at least 2 characters.' };
  if (!ALLOWED_BOARDS.includes(body.board)) return { error: 'Invalid curriculum board.' };
  if (!ALLOWED_SCHOOL_TYPES.includes(schoolType)) return { error: 'Invalid school type.' };
  if (!ALLOWED_FEE_TIERS.includes(body.feeTier)) return { error: 'Invalid fee tier.' };

  const spamErr = checkSpamSignals([name, city, state, about]);
  if (spamErr) return { error: spamErr };

  const slugBase = `${name}-${city}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  const slugSuffix = Math.random().toString(36).slice(2, 7);

  return {
    data: {
      slug: `${slugBase}-${slugSuffix}`,
      name,
      city,
      state,
      board: body.board,
      type: schoolType,
      established: null,
      student_teacher_ratio: ratio || '25:1',
      fee_tier: body.feeTier,
      image_key: 'campus_1',
      tags: ['Community Added', body.board],
      principal_approve_baseline: null,
      about
    }
  };
}

export function validateReportInput(body) {
  if (!['school', 'review', 'salary', 'interview'].includes(body.targetType)) {
    return { error: 'Invalid report target type.' };
  }
  if (!isValidUuid(body.targetId)) return { error: 'Invalid report target ID.' };
  if (!ALLOWED_REPORT_REASONS.includes(body.reason)) return { error: 'Invalid report reason.' };
  const details = cleanText(body.details, 500);
  const spamErr = checkSpamSignals([details]);
  if (spamErr) return { error: spamErr };

  return {
    data: {
      target_type: body.targetType,
      target_id: body.targetId,
      reason: body.reason,
      details
    }
  };
}

export function sanitizeAnalyticsMetadata(eventName, rawMeta) {
  const allowedKeys = ALLOWED_METADATA_KEYS[eventName] || [];
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return {};
  const out = {};
  for (const key of allowedKeys) {
    if (rawMeta[key] === undefined || rawMeta[key] === null) continue;
    if (typeof rawMeta[key] === 'boolean') {
      out[key] = rawMeta[key];
    } else if (typeof rawMeta[key] === 'string' || typeof rawMeta[key] === 'number') {
      // Short coarse enum/label values only — never free-form text
      const cleaned = cleanText(rawMeta[key], 40).replace(/[^a-zA-Z0-9 _/:.-]/g, '');
      if (cleaned) out[key] = cleaned;
    }
  }
  return out;
}

export function csvCell(value) {
  let str = String(value ?? '');
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map(h => csvCell(row[h])).join(','));
  }
  return lines.join('\r\n');
}
