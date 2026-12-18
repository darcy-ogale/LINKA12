/* LINKA service worker.
   It makes the app installable and lets the shell open when the network is gone.
   It never touches anything cross-origin (Supabase API, realtime, storage, fonts),
   so data is always live; only LINKA's own pages and files are cached. */
const VERSION = 'linka-v3'; // bumping this empties every older cache the next time the app opens
const SHELL = `${VERSION}-shell`;     // the page itself (index.html)
const FILES = `${VERSION}-files`;     // scripts, styles, icons
const CONFIG = 'linka-config';        // where the page leaves the (public) Supabase address, so a push can tell a caller "it reached this phone"

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>LINKA</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#f0f2f5;color:#1c1e21;text-align:center}
div{padding:24px}h1{margin:0 0 8px;font-size:22px}p{margin:0 0 16px;color:#65676b}
button{font:inherit;font-weight:600;border:0;border-radius:8px;background:#1264e8;color:#fff;padding:10px 20px;cursor:pointer}</style></head>
<body><div><h1>You're offline</h1><p>LINKA needs a connection to load. Check your internet and try again.</p>
<button onclick="location.reload()">Try again</button></div></body></html>`;

self.addEventListener('install', (event) => {
  // Keep a copy of the shell so the app can still open offline.
  event.waitUntil(caches.open(SHELL).then((c) => c.add('/')).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, FILES, CONFIG]);
    for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;       // Supabase, Google Fonts, ...: the network handles it
  if (url.pathname === '/sw.js') return;

  // Opening or reloading a page: the network first (so a new deploy shows at once); the saved shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // never the browser's saved copy: a reopened / restored app must get the newest page from the server
        const res = await fetch(req, { cache: 'no-store' });
        if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
          const copy = res.clone();
          event.waitUntil(caches.open(SHELL).then((c) => c.put('/', copy)));
        }
        return res;
      } catch {
        const cached = await caches.match('/', { cacheName: SHELL });
        return cached || new Response(OFFLINE_HTML, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
    })());
    return;
  }

  // Built files have a hash in their name and never change: cache first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(FILES);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      // A file that no longer exists is answered with the page itself (single-page-app fallback). Never keep that
      // under a script's name, or the app would break until the cache is cleared.
      const type = res.headers.get('content-type') || '';
      if (res.ok && !type.includes('text/html')) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // Icons, manifest and other plain files: show the saved copy, refresh it in the background.
  if (/\.(png|jpe?g|svg|webp|ico|webmanifest|woff2?)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(FILES);
      const hit = await cache.match(req);
      const fresh = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
      if (hit) { event.waitUntil(fresh); return hit; }
      return fresh;
    })());
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   PUSH NOTIFICATIONS (messages, calls, activity). The server (api/push.js) sends these even when LINKA is closed;
   the phone wakes this worker, and it shows the notification. Tapping one opens LINKA at the right place.
   --------------------------------------------------------------------------------------------------------------- */
const ICON = '/icons/icon-192.png';
const BADGE = '/icons/badge-96.png';

/** Is LINKA open and in front of the person right now? Then the app shows the news itself (badges, the ringing screen). */
async function appIsOnScreen() {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return all.some((c) => c.visibilityState === 'visible' && c.focused);
}

/** A ringing-call notification must not stay on the lock screen after the call was missed. */
async function closeCallNotifications() {
  const open = await self.registration.getNotifications();
  open.filter((n) => (n.tag || '').startsWith('call-')).forEach((n) => n.close());
}

async function showPush(d) {
  if (await appIsOnScreen()) return;
  const isCall = d.kind === 'call';
  const data = { url: d.url || '/', kind: d.kind || '', callId: d.callId || '' };
  const base = { icon: d.icon || ICON, badge: BADGE, data, timestamp: d.ts || Date.now() };

  if (isCall && d.expires && Date.now() > d.expires) {
    // the push arrived after the caller gave up (the phone was asleep): it must not ring, but the person should know
    return self.registration.showNotification(d.title || 'LINKA', { ...base, body: `Missed ${d.callKind || 'voice'} call`, tag: d.tag, vibrate: [120, 60, 120] });
  }
  if (isCall) {
    return self.registration.showNotification(d.title || 'LINKA', {
      ...base, body: d.body || 'Incoming call', tag: d.tag, renotify: Boolean(d.tag),
      requireInteraction: true, vibrate: [400, 200, 400, 200, 400, 200, 400, 200, 400],
      actions: [{ action: 'answer', title: 'Answer' }], // any tap (the button or the notification) opens LINKA on the ringing screen
    });
  }
  if (d.kind === 'message' && /Missed (voice|video) call/.test(d.body || '')) await closeCallNotifications();
  return self.registration.showNotification(d.title || 'LINKA', {
    ...base, body: d.body || '', tag: d.tag, renotify: Boolean(d.tag), vibrate: [120, 60, 120],
  });
}

/**
 * A call reached this phone while LINKA was closed or asleep: tell the caller, so their screen goes from "Connecting…" to
 * "Calling…" and rings. The app does the same itself when it is open; this is the same message (`ringing` on the call's
 * channel), sent as one web request because a service worker has no live connection. It repeats a few times in case the
 * caller's side of the channel was not open yet. The page leaves the address and the public key in the CONFIG cache.
 */
async function tellCaller(d) {
  if (d.kind !== 'call' || !d.callId) return;
  if (d.expires && Date.now() > d.expires) return; // the caller gave up already
  let cfg = null;
  try { const hit = await caches.match('/__lk-config', { cacheName: CONFIG }); cfg = hit ? await hit.json() : null; } catch { cfg = null; }
  if (!cfg || !cfg.url || !cfg.key) return;
  const body = JSON.stringify({ messages: [{ topic: `lk-call-${d.callId}`, event: 'sig', payload: { kind: 'ringing' }, private: false }] });
  for (const wait of [0, 1500, 2500]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try { await fetch(`${cfg.url}/realtime/v1/api/broadcast`, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body }); } catch { /* offline: the caller keeps waiting */ }
  }
}

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : '' }; }
  // the app on screen answers for itself; otherwise the notification is shown and the caller is told at the same time
  event.waitUntil(Promise.all([showPush(d), appIsOnScreen().then((on) => (on ? null : tellCaller(d)))]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mine = all.find((c) => new URL(c.url).origin === self.location.origin);
    if (mine) {
      // LINKA is already open (behind another app): bring it to the front and let it go to the right page
      try { await mine.focus(); } catch { /* the browser may refuse; the message below still moves the app */ }
      mine.postMessage({ type: 'lk-open', url: d.url || '/', kind: d.kind || '', callId: d.callId || '' });
      return;
    }
    await self.clients.openWindow(new URL(d.url || '/', self.location.origin).href);
  })());
});
