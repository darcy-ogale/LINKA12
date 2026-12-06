import { supabase } from './supabase';

/**
 * Push notifications on this phone / browser (messages, calls, activity), even when LINKA is closed.
 *
 *   enablePush()   asks permission (must come from a tap) and registers this device with the server
 *   disablePush()  switches it off for this device
 *   syncPush()     quietly keeps the registration fresh when permission was already given
 *   dropPush()     on sign-out: this device must stop getting the signed-out person's notifications
 *
 * The server side is supabase/push.sql (the device list + triggers) and api/push.js (sends the pushes).
 * Until VITE_VAPID_PUBLIC_KEY is set (README → Push notifications) none of this shows up in the app.
 */

const KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || '';
const READY_MS = 8000;

/** Can this browser get pushes, and is the site set up for it? (Only the built site: the service worker is off in `npm run dev`.) */
export function pushSupported() {
  return Boolean(import.meta.env.PROD && KEY && typeof window !== 'undefined'
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
}

/**
 * Why notifications are NOT available here, in words for the person (null when they are, and on the dev server where nothing applies).
 * Settings shows it so "why is there no Turn on?" always has an answer.
 */
export function pushUnavailableReason() {
  if (!import.meta.env.PROD || pushSupported()) return null;
  if (!KEY) return 'This version of LINKA has no notification key. Close LINKA completely and open it again to load the newest version.';
  return 'This browser cannot receive notifications. Open LINKA in Chrome (Android), or on iPhone add it to the Home Screen first.';
}

/** iPhone / iPad only allow web push for an app added to the Home Screen. */
export function needsInstall() {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  return Boolean(import.meta.env.PROD && KEY && ios && !standalone && !('PushManager' in window));
}

export const pushPermission = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

const toBytes = (base64Url) => {
  const pad = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob((base64Url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

const sameKey = (sub) => {
  const have = sub.options?.applicationServerKey;
  if (!have) return true;
  const a = new Uint8Array(have);
  const b = toBytes(KEY);
  return a.length === b.length && a.every((v, i) => v === b[i]);
};

/** The service worker, or null if it never becomes ready (it is not registered, e.g. a private window). */
async function worker() {
  if (!('serviceWorker' in navigator)) return null;
  return Promise.race([navigator.serviceWorker.ready, new Promise((resolve) => setTimeout(() => resolve(null), READY_MS))]);
}

/** This device's push subscription, or null. */
export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await worker();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function save(sub) {
  const json = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    _endpoint: sub.endpoint, _p256dh: json.keys?.p256dh, _auth: json.keys?.auth, _ua: navigator.userAgent,
  });
  if (error) throw error;
}

async function ensureSubscribed() {
  const reg = await worker();
  if (!reg) throw new Error('The service worker is not ready.');
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub)) { await sub.unsubscribe(); sub = null; } // the site's key changed: the old subscription is useless
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(KEY) });
  await save(sub);
  return sub;
}

/**
 * Turn notifications on for this device. Call it from a tap (browsers refuse to ask otherwise).
 * Resolves to 'on' | 'denied' | 'dismissed' | 'unsupported' | 'error'.
 */
export async function enablePush() {
  if (!pushSupported()) return 'unsupported';
  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'dismissed';
  try { await ensureSubscribed(); return 'on'; } catch (e) { console.warn('push: could not turn on', e); return 'error'; }
}

/** Keeps this device registered (and the server's copy fresh) when notifications are already allowed. Never asks and never throws. */
export async function syncPush() {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  try { await ensureSubscribed(); } catch (e) { console.warn('push: sync failed', e); }
}

/**
 * Ask the server to send a test notification to the signed-in person's own devices.
 * Resolves to { devices, sent, failed } from /api/push-test, or throws an Error whose message says what went wrong.
 */
export async function sendTestPush() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Sign in again, then try once more.');
  let res;
  try {
    res = await fetch('/api/push-test', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  } catch { throw new Error('Could not reach the server. Check your connection.'); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.detail || out.error || `The server answered ${res.status}.`);
  return out;
}

/** Turn notifications off for this device. Never throws. */
export async function disablePush() {
  try {
    const sub = await currentSubscription();
    if (!sub) return;
    await supabase.rpc('remove_push_subscription', { _endpoint: sub.endpoint }).then(() => {}, () => {});
    await sub.unsubscribe();
  } catch (e) { console.warn('push: could not turn off', e); }
}

/** Sign-out: the server forgets this device, and the browser drops its subscription either way (so a failed request cannot leave it live). */
export const dropPush = disablePush;
