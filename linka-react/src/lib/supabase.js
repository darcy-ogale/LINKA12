import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** True when the .env.local file has real Supabase credentials. */
export const isConfigured = Boolean(url && key && !url.includes('YOUR-PROJECT-REF'));

// Only the publishable (anon) key is ever used in the browser.
export const supabase = createClient(
  isConfigured ? url : 'http://localhost:54321',
  isConfigured ? key : 'not-configured',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
