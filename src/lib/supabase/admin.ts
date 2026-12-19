import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/**
 * Service-role client. BYPASSES RLS — server-only, never imported by client components
 * (the 'server-only' import makes the build fail if that ever happens).
 * Used only for the public customer page fallback and ops scripts.
 */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  return createClient(env.supabaseUrl, key, { auth: { persistSession: false } });
}
