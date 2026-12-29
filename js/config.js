// SchoolBox runtime configuration loader (PUBLIC values ONLY).
// Fetches /api/config from the Netlify Function so env vars are never hardcoded in HTML.

(function () {
  const DEFAULT_CONFIG = {
    configured: false,
    supabaseUrl: '',
    supabaseAnonKey: '',
    turnstileSiteKey: '',
    privacyContact: 'privacy@example.com',
    sessionWindowMinutes: 30,
    statsCacheSeconds: 15
  };

  let cachedPromise = null;

  async function loadPublicConfig() {
    if (cachedPromise) return cachedPromise;
    cachedPromise = (async () => {
      // Optional local override hook (never put service_role keys here)
      const override = window.__SCHOOLBOX_CONFIG_OVERRIDE__;
      if (override && override.supabaseUrl && override.supabaseAnonKey) {
        return { ...DEFAULT_CONFIG, ...override, configured: true };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('/api/config', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal
        });
        clearTimeout(timer);
        if (!res.ok) return { ...DEFAULT_CONFIG };
        const data = await res.json();
        return {
          ...DEFAULT_CONFIG,
          ...data,
          configured: Boolean(data && data.configured && data.supabaseUrl && data.supabaseAnonKey)
        };
      } catch {
        clearTimeout(timer);
        return { ...DEFAULT_CONFIG };
      }
    })();
    return cachedPromise;
  }

  window.SchoolBoxConfig = { loadPublicConfig };
})();
