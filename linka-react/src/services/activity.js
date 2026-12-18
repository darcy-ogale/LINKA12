import { supabase } from '../lib/supabase';

/**
 * "Active 20m ago" (supabase/active-status.sql). While you have LINKA open the app tells the database you are here
 * about once a minute; a chat reads when the other person was last here. Until that SQL file has been run the
 * database says the table / function is missing: then we stop asking for the rest of the session and the chat
 * simply says "Offline".
 */
let available = true;
let warned = false;
const missing = (e) => Boolean(e) && (['PGRST202', 'PGRST205', '42P01', '42883'].includes(e.code) || /could not find|does not exist|schema cache/i.test(e.message || ''));

/** "I am here now" (the database uses its own clock, and only ever for you). */
export async function touchLastActive() {
  if (!available) return;
  const { error } = await supabase.rpc('touch_last_active');
  if (error) { if (missing(error)) available = false; else throw error; }
}

/** When someone you have a chat with last had LINKA open (ISO time), or null when unknown. */
export async function lastActiveAt(userId) {
  if (!available || !userId) return null;
  const { data, error } = await supabase.from('last_active').select('at').eq('user_id', userId).maybeSingle();
  if (error) {
    if (missing(error)) { available = false; return null; }
    // e.g. "permission denied": a re-run of schema.sql took the table's permissions away (run active-status.sql again)
    if (!warned) { warned = true; console.warn('LINKA: could not read when people were last active:', error.message, '- run supabase/active-status.sql'); }
    throw error;
  }
  return data?.at || null;
}
