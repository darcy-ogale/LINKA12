import { supabase } from '../lib/supabase';

/**
 * "Active 20m ago" (supabase/active-status.sql). While you have LINKA open the app tells the database you are here
 * about once a minute; a chat reads when the other person was last here. Until that SQL file has been run the
 * database says the table / function is missing: then we stop asking for the rest of the session and the chat
 * simply says "Offline".
 *
 * The green dot on posts, comments, connections and profiles asks for many people at once (public.active_of): the
 * database only answers for people you may see (connections and chat partners who did not turn it off).
 */
let available = true;
let warned = false;
let byFunction = true; // read through public.last_active_of() (it survives a schema.sql re-run); else the table directly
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
  if (byFunction) {
    const { data, error } = await supabase.rpc('last_active_of', { _user: userId });
    if (!error) return data || null;
    if (!missing(error)) throw error;
    byFunction = false; // an older active-status.sql without that function: read the table directly instead
  }
  const { data, error } = await supabase.from('last_active').select('at').eq('user_id', userId).maybeSingle();
  if (error) {
    if (missing(error)) { available = false; return null; }
    // e.g. "permission denied": a re-run of schema.sql took the table's permissions away (run active-status.sql again)
    if (!warned) { warned = true; console.warn('LINKA: could not read when people were last active:', error.message, '- run supabase/active-status.sql'); }
    throw error;
  }
  return data?.at || null;
}

// ---- the green dot: who is active, for the people on screen -------------------------------------------------------------
const known = new Map();   // person id -> { at } : only people I may see are in here (at = when they last had LINKA open, in ms)
const checked = new Map(); // person id -> when I last asked about them
const wanted = new Map();  // person id -> how many places on screen show them
const listeners = new Set();
let version = 0;
let queue = new Set();
let queueTimer = 0;
let loop = 0;
let listAvailable = true;

const bump = () => { version += 1; listeners.forEach((f) => f()); };
export const subscribeActive = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const activeVersion = () => version;
/** { at } when I may see this person's status (at: ms they were last here), else null. */
export const activeInfo = (id) => known.get(id) || null;

async function flush() {
  queueTimer = 0;
  const ids = [...queue];
  queue = new Set();
  if (!ids.length || !listAvailable) return;
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const { data, error } = await supabase.rpc('active_of', { _users: part });
    if (error) {
      if (missing(error)) listAvailable = false; // supabase/active-status.sql has not been run: no dots outside chats
      continue; // any other problem: keep what we know and ask again at the next round
    }
    const now = Date.now();
    const got = new Map((data || []).map((r) => [r.user_id, new Date(r.at).getTime()]));
    for (const id of part) {
      checked.set(id, now);
      if (got.has(id)) known.set(id, { at: got.get(id) }); else known.delete(id);
    }
  }
  bump();
}
function ask(id) {
  queue.add(id);
  if (!queueTimer) queueTimer = setTimeout(flush, 40); // everything that mounts together is one request
}
function refreshAll() { for (const id of wanted.keys()) ask(id); }
const onShow = () => { if (document.visibilityState === 'visible') refreshAll(); };

/** Start following one person (call the returned function to stop). People on screen are asked about again every minute. */
export function watchActive(id) {
  if (!id) return () => {};
  wanted.set(id, (wanted.get(id) || 0) + 1);
  if (Date.now() - (checked.get(id) || 0) > 50000) ask(id);
  if (!loop) { loop = setInterval(refreshAll, 60000); document.addEventListener('visibilitychange', onShow); }
  return () => {
    const n = (wanted.get(id) || 1) - 1;
    if (n > 0) { wanted.set(id, n); return; }
    wanted.delete(id);
    if (!wanted.size && loop) { clearInterval(loop); loop = 0; document.removeEventListener('visibilitychange', onShow); }
  };
}

/** Signed out / another account: forget everything. */
export function resetActive() {
  known.clear(); checked.clear(); queue = new Set();
  bump();
}
