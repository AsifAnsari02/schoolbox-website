// Server-only Supabase client & server-side Admin/Moderator auth verification.
// NEVER import this module into browser code.

import { createClient } from '@supabase/supabase-js';
import { getHeader } from './http.mjs';

function isPlaceholder(val) {
  if (!val) return true;
  const s = String(val).trim();
  return !s || s.includes('YOUR_PROJECT_REF') || s.includes('YOUR_SUPABASE_') || s.includes('REPLACE_WITH_');
}

export function isBackendConfigured() {
  return !isPlaceholder(process.env.SUPABASE_URL) &&
         !isPlaceholder(process.env.SUPABASE_ANON_KEY) &&
         !isPlaceholder(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

let cachedAdminClient = null;

export function getSupabaseAdmin() {
  if (!isBackendConfigured()) {
    return null;
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(
      process.env.SUPABASE_URL.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY.trim(),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false
        }
      }
    );
  }
  return cachedAdminClient;
}

/**
 * Verifies the Bearer JWT against Supabase Auth AND checks membership in public.admin_users.
 * Never trusts frontend role flags or editable user metadata.
 */
export async function requireAdminRole(event, supabase, allowedRoles = ['moderator', 'admin']) {
  const authHeader = getHeader(event, 'authorization');
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return { error: 'Authentication required.', statusCode: 401 };
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 4096) {
    return { error: 'Invalid authorization token.', statusCode: 401 };
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user?.id) {
    return { error: 'Invalid or expired session.', statusCode: 401 };
  }

  const userId = userData.user.id;
  const { data: roleRow, error: roleErr } = await supabase
    .from('admin_users')
    .select('user_id, role')
    .eq('user_id', userId)
    .maybeSingle();

  if (roleErr || !roleRow || !allowedRoles.includes(roleRow.role)) {
    return { error: 'Insufficient permissions.', statusCode: 403 };
  }

  return { userId, role: roleRow.role };
}
