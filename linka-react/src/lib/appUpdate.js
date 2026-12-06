/**
 * Keeps LINKA on its newest version.
 *
 * A phone often does NOT reload a page when you come back to the app: it wakes the old one, still running the code it
 * had when you left, and a page that does reload can be answered from the saved copy while the network is still waking up.
 * Either way you would see the previous version until you closed the app and opened it again.
 *
 * So when the app comes back (to the front, back online, or just opened) it asks the server which script the home page
 * points at now. Every build has its own file name (/assets/index-<hash>.js); a different name than the one running means
 * a new version was published, and the page reloads once to pick it up. Nothing here needs the server to do anything.
 */

const ENTRY = /\/assets\/(index-[\w-]+\.js)/;
const GAP_MS = 5000; // never ask more often than this
const LOOP_MS = 120000; // after a reload for an update, wait this long before trusting another one (a stuck cache must not reload forever)
const LOOP_KEY = 'linka_upd';

let busy = false;
let lastAsk = 0;

/** The build this page is running, or null (dev server: there is no hashed file, so there is nothing to compare). */
function runningEntry() {
  const tag = document.querySelector('script[type="module"][src*="/assets/index-"]');
  const m = tag && ENTRY.exec(tag.getAttribute('src') || '');
  return m ? m[1] : null;
}

/** Unsent typing would be lost by a reload, so a page with a draft waits for the next time the app comes back. */
function hasDraft() {
  const fields = document.querySelectorAll('textarea, input:not([type="password"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"]):not([type="submit"]):not([type="hidden"]):not([type="range"])');
  return [...fields].some((el) => typeof el.value === 'string' && el.value.trim() !== '');
}

const inCall = () => !!document.querySelector('.lk-call');

/** true when the home page now points at a different build than the one running here. false on any doubt (offline, captive portal, odd reply). */
async function newerBuildExists() {
  const mine = runningEntry();
  if (!mine) return false;
  const res = await fetch('/', { cache: 'no-store', credentials: 'same-origin', headers: { accept: 'text/html' } });
  if (!res.ok) return false;
  const m = ENTRY.exec(await res.text());
  return !!m && m[1] !== mine;
}

async function check() {
  if (busy || document.visibilityState === 'hidden' || Date.now() - lastAsk < GAP_MS) return;
  busy = true;
  lastAsk = Date.now();
  try {
    // let the service worker look for its own new version too (it is what answers the next page load)
    navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
    if (!(await newerBuildExists())) return;
    let last = 0;
    try { last = Number(sessionStorage.getItem(LOOP_KEY)) || 0; } catch { /* no session storage: no loop guard, the check above still protects */ }
    if (Date.now() - last < LOOP_MS) return;
    if (inCall() || hasDraft()) return; // try again the next time the app comes back
    try { sessionStorage.setItem(LOOP_KEY, String(Date.now())); } catch { /* ignore */ }
    window.location.reload();
  } catch { /* offline or blocked: nothing to do, the next time will do */ } finally {
    busy = false;
  }
}

/** A short name for the build this page runs (the hash in its script's file name), or null on the dev server. Shown in Settings. */
export function appVersion() {
  const e = runningEntry();
  return e ? e.replace(/^index-|.js$/g, '') : null;
}

/** "Get the latest version": forget every saved copy, look for a new service worker, and reload from the server. */
export async function reloadLatest() {
  try { const names = await caches.keys(); await Promise.all(names.map((n) => caches.delete(n))); } catch { /* no cache storage */ }
  try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch { /* offline: the reload below still tries */ }
  window.location.reload();
}

/** Start watching. Call once, on the built site only. */
export function watchForNewVersion() {
  if (!runningEntry()) return;
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  window.addEventListener('pageshow', (e) => { if (e.persisted) check(); });
  setTimeout(check, 4000); // just opened: maybe the saved copy answered while the network was still waking up
}
