/**
 * LINKA push notifications: the logic that decides WHO gets a notification and WHAT it says.
 * (api/push.js is the web endpoint around it; the files in api/ that start with "_" are not endpoints.)
 *
 * The database tells us that something happened ({ type: 'message' | 'call' | 'notification', id }, see supabase/push.sql).
 * We load the row, work out the one person to tell, build the text, and send it to every phone/browser that person
 * turned notifications on for. Nothing is sent for: your own actions, blocked people, messages that are already read or
 * unsent, people who switched message alerts off, or a call that is no longer ringing.
 */

export const TYPES = ['message', 'call', 'notification'];
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A call keeps ringing for the caller for 60 s (src/context/CallContext.jsx); the phone gives up a little before that. */
export const CALL_RING_MS = 60 * 1000;
const CALL_PUSH_TTL = 45;        // seconds the push service holds a ringing call: a phone that is back online within this time still rings, a later one must not
const DAY = 24 * 60 * 60;        // seconds
const OLD_MS = 10 * 60 * 1000;   // a message/notification this old is not news any more (never push a backlog)

const clip = (text, n) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const nameOf = (p) => (p && (p.full_name || p.username)) || 'Someone';

/** The little text under the sender's name: the message itself, or what kind of thing was sent. */
export function messagePreview(m) {
  const text = clip(m.body, 140);
  if (text) return text;
  if (m.image_url) return '📷 Sent a photo';
  return 'Sent you a message';
}

/** "Anna reacted to your post" style lines for the in-app notification types. */
export function notificationText(n, actor) {
  const who = nameOf(actor);
  const quote = clip(n.snippet, 90);
  switch (n.type) {
    case 'like': return `${who} reacted to your post`;
    case 'comment': return quote ? `${who} commented: ${quote}` : `${who} commented on your post`;
    case 'mention': return quote ? `${who} mentioned you: ${quote}` : `${who} mentioned you`;
    case 'share': return `${who} shared your post`;
    case 'connection_request': return `${who} sent you a connection request`;
    case 'connection_accepted': return `${who} accepted your connection request`;
    case 'story_reaction': return `${who} reacted to your story`;
    case 'relationship_request': return `${who} wants to list you as their partner`;
    case 'relationship_accepted': return `${who} confirmed your relationship`;
    case 'comment_reaction': return `${who} reacted to your comment`;
    case 'system': return quote || 'You have a new notification';
    default: return quote ? `${who}: ${quote}` : `${who} sent you a notification`;
  }
}

/** Where tapping a notification should take you. */
export function notificationUrl(n, actor) {
  if (n.post_id) return `/post/${n.post_id}`;
  if (String(n.type).startsWith('connection') && actor?.username) return `/u/${actor.username}`;
  if (n.type === 'story_reaction') return '/';
  return '/notifications';
}

const avatarOf = (p) => (p?.avatar_url && /^https?:\/\//i.test(p.avatar_url) ? p.avatar_url : '/icons/icon-192.png');

/** Is there a block between these two people, in either direction? */
async function blocked(db, a, b) {
  const { data, error } = await db.from('blocks').select('blocker_id')
    .or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`).limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}

const profileOf = async (db, id, cols = 'id, full_name, username, avatar_url') => {
  const { data, error } = await db.from('profiles').select(cols).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
};

/**
 * What to send, and to whom. Returns null when nobody should be told.
 * { userId, payload, options }   options = { TTL (seconds), urgency }
 */
export async function plan(db, type, id, now = Date.now()) {
  if (type === 'message') {
    const { data: m, error } = await db.from('messages').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!m || m.unsent_at || m.read_at) return null;
    if (now - Date.parse(m.created_at) > OLD_MS) return null;
    const { data: c, error: e2 } = await db.from('conversations').select('user_a, user_b').eq('id', m.conversation_id).maybeSingle();
    if (e2) throw e2;
    if (!c) return null;
    const to = c.user_a === m.sender_id ? c.user_b : c.user_a;
    if (to === m.sender_id) return null;
    const [me, from] = await Promise.all([profileOf(db, to, 'id, notify_messages'), profileOf(db, m.sender_id)]);
    if (!me || me.notify_messages === false) return null;
    if (await blocked(db, to, m.sender_id)) return null;
    return {
      userId: to,
      options: { TTL: DAY, urgency: 'high' },
      payload: {
        kind: 'message', title: nameOf(from), body: messagePreview(m), icon: avatarOf(from),
        tag: `msg-${m.conversation_id}`, url: `/messages?with=${m.sender_id}`, ts: Date.parse(m.created_at),
      },
    };
  }

  if (type === 'call') {
    const { data: call, error } = await db.from('calls').select('id, conversation_id, caller_id, callee_id, kind, status, created_at').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!call || call.status !== 'ringing') return null;
    const started = Date.parse(call.created_at);
    if (now - started > CALL_RING_MS) return null;
    if (await blocked(db, call.callee_id, call.caller_id)) return null;
    const caller = await profileOf(db, call.caller_id);
    const word = call.kind === 'video' ? 'video' : 'voice';
    return {
      userId: call.callee_id,
      // a phone that is off or has no connection must NOT ring later: the push service drops it after CALL_PUSH_TTL seconds
      options: { TTL: CALL_PUSH_TTL, urgency: 'high' },
      payload: {
        kind: 'call', callKind: word, callId: call.id, title: nameOf(caller), body: `Incoming ${word} call`, icon: avatarOf(caller),
        tag: `call-${call.id}`, url: '/', ts: started, expires: started + CALL_RING_MS,
      },
    };
  }

  if (type === 'notification') {
    const { data: n, error } = await db.from('notifications').select('id, user_id, actor_id, type, post_id, story_id, snippet, read_at, created_at').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!n || n.read_at || !n.user_id) return null;
    if (now - Date.parse(n.created_at) > OLD_MS) return null;
    const actor = n.actor_id ? await profileOf(db, n.actor_id) : null;
    return {
      userId: n.user_id,
      options: { TTL: DAY, urgency: 'normal' },
      payload: {
        kind: 'notification', title: 'LINKA', body: notificationText(n, actor), icon: avatarOf(actor),
        tag: `n-${n.id}`, url: notificationUrl(n, actor), ts: Date.parse(n.created_at),
      },
    };
  }

  return null;
}

/**
 * Plan it, then send it to every device the person turned notifications on for.
 * `send(subscription, text, options)` is web-push's sendNotification (a parameter so it can be tested).
 * Devices the push service says are gone (404 / 410) are forgotten.
 */
export async function deliver({ db, send, type, id, now = Date.now() }) {
  const job = await plan(db, type, id, now);
  if (!job) return { sent: 0, skipped: true };
  return sendToUser({ db, send, userId: job.userId, payload: job.payload, options: job.options });
}

/** Send one payload to every device a person turned notifications on for; forget the devices the push service says are gone. */
export async function sendToUser({ db, send, userId, payload, options }) {
  const { data: subs, error } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth_key').eq('user_id', userId);
  if (error) throw error;
  const text = JSON.stringify(payload);
  const dead = [];
  const failed = []; // why a push service refused (status code + a short reason), so a setup problem can be seen
  let sent = 0;
  await Promise.all((subs || []).map(async (s) => {
    try {
      await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } }, text, options);
      sent += 1;
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(s.id);
      else failed.push(`${e?.statusCode || 'error'}: ${clip(e?.body || e?.message, 120)}`);
    }
  }));
  if (dead.length) await db.from('push_subscriptions').delete().in('id', dead);
  return { sent, devices: subs?.length || 0, dead: dead.length, failed };
}
