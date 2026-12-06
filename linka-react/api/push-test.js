/**
 * POST /api/push-test      Authorization: Bearer <the signed-in person's session token>
 *
 * "Send a test notification" in Settings: sends one notification to the signed-in person's OWN devices, so they can see the
 * whole chain work (phone -> database -> this function -> the browser's push service -> the phone) without needing someone to message them.
 * Replies { devices, sent, failed } so a problem can be seen: devices 0 means this phone is not registered yet.
 */
import { sendNotification } from 'web-push';
import { createClient } from '@supabase/supabase-js';
import { sendToUser } from './_push.js';

let db = null;

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST only' }); }

  const env = process.env;
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const publicKey = env.VAPID_PUBLIC_KEY || env.VITE_VAPID_PUBLIC_KEY;
  if (!url || !env.SUPABASE_SERVICE_ROLE_KEY || !publicKey || !env.VAPID_PRIVATE_KEY) {
    return res.status(500).json({ error: 'push is not fully set up on the server: check SUPABASE_SERVICE_ROLE_KEY, VITE_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY' });
  }

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return res.status(401).json({ error: 'sign in first' });

  try {
    if (!db) db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: 'sign in first' });

    const vapidDetails = { subject: env.VAPID_SUBJECT || `https://${req.headers.host || 'localhost'}`, publicKey, privateKey: env.VAPID_PRIVATE_KEY };
    const out = await sendToUser({
      db,
      send: (sub, text, options) => sendNotification(sub, text, { ...options, vapidDetails }),
      userId: data.user.id,
      payload: { kind: 'message', test: true, title: 'LINKA', body: 'Notifications are working on this device 🎉', icon: '/icons/icon-192.png', tag: 'lk-test', url: '/', ts: Date.now() },
      options: { TTL: 60, urgency: 'high' },
    });
    return res.status(200).json(out);
  } catch (e) {
    console.error('push test failed', e?.message || e);
    return res.status(500).json({ error: 'test failed', detail: [e?.message, e?.hint, e?.code].filter(Boolean).join(' | ').slice(0, 300) });
  }
}
