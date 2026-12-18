/**
 * A push that wakes the service worker while LINKA is closed has to tell the caller "this phone got your call"
 * (see tellCaller in public/sw.js). The worker has no page to ask, so the page leaves the Supabase address and the
 * public anon key (the same two values that are already in the app) in a small cache the worker can read.
 */
export function saveSwConfig() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || typeof caches === 'undefined') return;
  caches.open('linka-config')
    .then((c) => c.put('/__lk-config', new Response(JSON.stringify({ url: String(url).replace(/\/+$/, ''), key }), { headers: { 'content-type': 'application/json' } })))
    .catch(() => {});
}
