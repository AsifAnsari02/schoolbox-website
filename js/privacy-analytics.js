// SchoolBox privacy-first analytics, rotating anonymous session token & consent helper.
// - Never performs device fingerprinting or collects IP/email/name/review text/search text.
// - Non-essential analytics events are sent ONLY when visitor consent is granted and DNT != 1.

(function () {
  const SESSION_KEY = 'schoolbox_session_v1';
  const CONSENT_KEY = 'schoolbox_consent_v1';
  const INACTIVITY_MS = 30 * 60 * 1000; // 30 minutes defines a new visit/session
  const MAX_AGE_MS = 24 * 60 * 60 * 1000; // Rotate random ID at least every 24 hours

  const sentOnceKeys = new Set();
  let lastEventKey = '';
  let lastEventAt = 0;

  function randomId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'sb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14);
  }

  function getOrCreateSession() {
    const now = Date.now();
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const idValid = typeof parsed.id === 'string' && /^[a-zA-Z0-9_-]{12,64}$/.test(parsed.id);
        const active = now - (parsed.lastSeenAt || 0) <= INACTIVITY_MS;
        const fresh = now - (parsed.createdAt || 0) <= MAX_AGE_MS;
        if (idValid && active && fresh) {
          parsed.lastSeenAt = now;
          localStorage.setItem(SESSION_KEY, JSON.stringify(parsed));
          return parsed.id;
        }
      }
    } catch {
      // Ignore storage errors (private browsing, etc.)
    }

    const next = { id: randomId(), createdAt: now, lastSeenAt: now };
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // Keep ephemeral in-memory ID if localStorage blocked
    }
    return next.id;
  }

  function getConsent() {
    try {
      const raw = localStorage.getItem(CONSENT_KEY);
      if (raw === 'granted' || raw === 'denied') return raw;
    } catch {
      // Ignore storage errors
    }
    return 'unset';
  }

  function setConsent(value) {
    if (value !== 'granted' && value !== 'denied') return;
    try {
      localStorage.setItem(CONSENT_KEY, value);
    } catch {
      // Ignore storage errors
    }
  }

  function isDntEnabled() {
    return navigator.doNotTrack === '1' || window.doNotTrack === '1';
  }

  async function recordVisit(cfg) {
    if (!cfg || !cfg.configured) return null;
    const sessionId = getOrCreateSession();
    try {
      const res = await fetch('/api/visit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SchoolBox-Session': sessionId
        },
        body: JSON.stringify({ sessionId })
      });
      if (!res.ok) return null;
      const data = await res.json();
      return typeof data.totalVisits === 'number' ? data.totalVisits : null;
    } catch {
      return null;
    }
  }

  async function trackEvent(cfg, eventName, opts = {}) {
    if (!cfg || !cfg.configured) return;
    if (isDntEnabled()) return;
    if (getConsent() !== 'granted') return;

    const onceKey = opts.onceKey || '';
    if (onceKey) {
      if (sentOnceKeys.has(onceKey)) return;
      sentOnceKeys.add(onceKey);
    }

    // Short-window dedup guard against double listeners / rapid rerenders
    const sig = `${eventName}:${opts.pagePath || '/'}:${opts.schoolId || ''}`;
    const now = Date.now();
    if (sig === lastEventKey && now - lastEventAt < 800) return;
    lastEventKey = sig;
    lastEventAt = now;

    const sessionId = getOrCreateSession();
    const payload = {
      consent: true,
      eventName,
      sessionId,
      pagePath: opts.pagePath || '/',
      referrer: document.referrer || '',
      schoolId: opts.schoolId || null,
      metadata: opts.metadata || {}
    };

    try {
      await fetch('/api/analytics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SchoolBox-Session': sessionId
        },
        body: JSON.stringify(payload),
        keepalive: true
      });
    } catch {
      // Analytics failures must never disrupt the user experience
    }
  }

  window.SchoolBoxAnalytics = {
    getOrCreateSession,
    getConsent,
    setConsent,
    isDntEnabled,
    recordVisit,
    trackEvent
  };
})();
