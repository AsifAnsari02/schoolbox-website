// Automated backend verification script (Node 18+, zero extra dependencies).
// Usage:
//   TEST_BASE_URL=http://localhost:8888 npm run test:backend
//   TEST_BASE_URL=https://your-site.netlify.app node tests/verify-backend.mjs

const BASE = (process.env.TEST_BASE_URL || 'http://localhost:8888').replace(/\/+$/, '');
const passed = [];
const failed = [];

async function check(name, fn) {
  try {
    await fn();
    passed.push(name);
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed.push({ name, error: err.message });
    console.error(`FAIL: ${name} — ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function req(path, opts = {}) {
  return fetch(`${BASE}${path}`, opts);
}

await check('GET /api/config returns public-only fields (no secrets)', async () => {
  const res = await req('/api/config');
  assert(res.ok, `Expected 200, got ${res.status}`);
  const txt = await res.text();
  assert(!/service_role|RATE_LIMIT_SALT|TURNSTILE_SECRET/i.test(txt), 'Secret key name leaked in /api/config!');
  const data = JSON.parse(txt);
  assert(typeof data.configured === 'boolean', 'Missing boolean configured flag');
  assert(!('serviceRoleKey' in data), 'Unexpected privileged key in response');
});

await check('GET /api/admin rejects unauthenticated request with 401/503', async () => {
  const res = await req('/api/admin?action=overview');
  assert(res.status === 401 || res.status === 503, `Expected 401 or 503, got ${res.status}`);
});

await check('GET /api/admin rejects forged Bearer token with 401/503', async () => {
  const res = await req('/api/admin?action=export&dataset=events', {
    headers: { Authorization: 'Bearer fake.jwt.token' }
  });
  assert(res.status === 401 || res.status === 503, `Expected 401 or 503, got ${res.status}`);
});

await check('POST /api/submit rejects malformed JSON or oversized payload', async () => {
  const badRes = await req('/api/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not-valid-json'
  });
  assert(badRes.status === 400 || badRes.status === 503, `Expected 400 or 503, got ${badRes.status}`);

  const bigBody = JSON.stringify({ type: 'review', pros: 'a'.repeat(70000) });
  const bigRes = await req('/api/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: bigBody
  });
  assert(bigRes.status === 413 || bigRes.status === 503, `Expected 413 or 503, got ${bigRes.status}`);
});

await check('POST /api/submit rejects invalid review payload (missing valid school/length)', async () => {
  const res = await req('/api/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SchoolBox-Session': 'test-session-123456' },
    body: JSON.stringify({
      type: 'review',
      schoolId: 'not-a-uuid',
      role: 'Teacher / Faculty',
      title: 'x',
      rating: 9,
      pros: 'a',
      cons: 'b'
    })
  });
  assert(res.status === 400 || res.status === 503, `Expected 400 or 503, got ${res.status}`);
});

await check('POST /api/submit honeypot silently accepts without DB error', async () => {
  const res = await req('/api/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'review', websiteUrl: 'http://spam.example' })
  });
  assert(res.status === 200 || res.status === 503, `Expected 200 or 503, got ${res.status}`);
});

await check('POST /api/analytics rejects disallowed event name', async () => {
  const res = await req('/api/analytics', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 SchoolBox-QA-Browser'
    },
    body: JSON.stringify({
      consent: true,
      eventName: 'keystroke_captured',
      sessionId: 'test-session-123456',
      pagePath: '/explore'
    })
  });
  assert(res.status === 400 || res.status === 503, `Expected 400 or 503, got ${res.status}`);
});

await check('Static internal paths (/supabase/*, /tests/*) are blocked with 404', async () => {
  const r1 = await req('/supabase/migrations/0001_initial_schema.sql');
  const r2 = await req('/tests/verify-backend.mjs');
  assert(r1.status === 404, `Expected 404 for /supabase/*, got ${r1.status}`);
  assert(r2.status === 404, `Expected 404 for /tests/*, got ${r2.status}`);
});

await check('index.html, admin.html, privacy.html load cleanly with no service_role leak', async () => {
  for (const path of ['/', '/admin.html', '/privacy.html']) {
    const res = await req(path);
    assert(res.ok, `Expected 200 for ${path}, got ${res.status}`);
    const html = await res.text();
    assert(!/SUPABASE_SERVICE_ROLE_KEY|RATE_LIMIT_SALT/.test(html), `Server secret name found in ${path}`);
  }
});

console.log(`\nSummary: ${passed.length} passed, ${failed.length} failed.`);
if (failed.length > 0) process.exit(1);
