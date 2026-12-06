/**
 * POST /api/push  { type: 'message' | 'call' | 'notification', id }
 *
 * Called by the database (supabase/push.sql) the moment a message is sent, someone calls, or a notification is created.
 * It sends the push to the other person's phone / browser. Only the database knows the shared secret, so nobody else can use it.
 *
 * Environment variables (Vercel → Project → Settings → Environment Variables), see the README:
 *   PUSH_SECRET                 the same text as in the database's push_config
 *   VAPID_PRIVATE_KEY           with VITE_VAPID_PUBLIC_KEY (or VAPID_PUBLIC_KEY): `npm run push:keys` makes the pair
 *   SUPABASE_SERVICE_ROLE_KEY   Supabase → Project Settings → API → service_role (secret: never put it in the app)
 *   VITE_SUPABASE_URL           already there for the app (SUPABASE_URL also works)
 *   VAPID_SUBJECT               optional: mailto:you@example.com (default: this site's address)
 */
import crypto from 'node:crypto';
import { sendNotification } from 'web-push';
import { createClient } from '@supabase/supabase-js';
import { TYPES, UUID, deliver } from './_push.js';

const same = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

let db = null;

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST only' }); }

  const env = process.env;
  if (!env.PUSH_SECRET) return res.status(500).json({ error: 'PUSH_SECRET is not set' });
  if (!same(req.headers['x-push-secret'], env.PUSH_SECRET)) return res.status(401).json({ error: 'unauthorized' });

  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const publicKey = env.VAPID_PUBLIC_KEY || env.VITE_VAPID_PUBLIC_KEY;
  if (!url || !env.SUPABASE_SERVICE_ROLE_KEY || !publicKey || !env.VAPID_PRIVATE_KEY) {
    return res.status(500).json({ error: 'push is not fully set up: check SUPABASE_SERVICE_ROLE_KEY, VITE_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const { type, id } = body || {};
  if (!TYPES.includes(type) || !UUID.test(String(id || ''))) return res.status(400).json({ error: 'bad request' });

  try {
    if (!db) db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const vapidDetails = { subject: env.VAPID_SUBJECT || `https://${req.headers.host || 'localhost'}`, publicKey, privateKey: env.VAPID_PRIVATE_KEY };
    const out = await deliver({ db, send: (sub, text, options) => sendNotification(sub, text, { ...options, vapidDetails }), type, id });
    return res.status(200).json(out);
  } catch (e) {
    console.error('push failed', type, id, e?.message || e);
    // Only someone who knows the shared secret gets this far, so it is safe to say WHY (a wrong key, a missing table...).
    const detail = [e?.message, e?.hint, e?.code].filter(Boolean).join(' | ').slice(0, 300);
    return res.status(500).json({ error: 'push failed', detail });
  }
}
