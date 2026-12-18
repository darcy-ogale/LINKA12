import { supabase } from '../lib/supabase';
import { MINI } from './profiles';
import { uploadImage, removeByUrls } from './storage';

const sortPair = (a, b) => (a < b ? [a, b] : [b, a]);

/**
 * Message actions (unsend, reply, forward, delete for me) come from supabase/message-actions.sql.
 * Until that has been run the chat keeps working with the original columns: the first "no such column /
 * table / function" answer switches the extra columns off for the session.
 */
const BASE_COLS = 'id, conversation_id, sender_id, body, image_url, created_at, read_at';
const ACTION_COLS = 'unsent_at, reply_to, forwarded';
let actionsOn = true;
let hidesOn = true;
const SETUP_HINT = 'This needs one more database update: run supabase/message-actions.sql in Supabase, then reload.';

export const messageActionsAvailable = () => actionsOn;
const cols = () => (actionsOn ? `${BASE_COLS}, ${ACTION_COLS}` : BASE_COLS);
const missingCol = (e) => Boolean(e) && (e.code === '42703' || e.code === 'PGRST204' || /unsent_at|reply_to|forwarded/.test(e.message || ''));
const missingTable = (e) => Boolean(e) && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message || ''));
const missingFn = (e) => Boolean(e) && (e.code === '42883' || e.code === 'PGRST202' || /function|schema cache/i.test(e.message || ''));

/** Run a messages query built from the column list; if the new columns are not there yet, run it again without them. */
async function withCols(build) {
  for (;;) {
    const asked = actionsOn;
    const res = await build(cols());
    if (res.error && asked && missingCol(res.error)) { actionsOn = false; continue; }
    return res;
  }
}

/** Ids of the messages I deleted "for me" (all conversations, or only the given ones). */
async function myHides(meId, convIds) {
  if (!hidesOn) return new Set();
  let q = supabase.from('message_hides').select('message_id').eq('user_id', meId).limit(5000);
  if (convIds) q = q.in('conversation_id', convIds);
  const { data, error } = await q;
  if (error) { if (missingTable(error)) hidesOn = false; return new Set(); }
  return new Set(data.map((h) => h.message_id));
}

/**
 * "Delete chat" (supabase/message-actions.sql): the chats I deleted for myself and when, as conversation id -> time in ms.
 * Everything in such a chat up to that moment is gone for me; the other person keeps all of it. If the update has not
 * been run yet nothing counts as deleted.
 */
let clearsOn = true;
const missingRpc = (e) => Boolean(e) && (e.code === '42883' || e.code === 'PGRST202' || /could not find the function|does not exist/i.test(e.message || ''));
async function myClears() {
  if (!clearsOn) return new Map();
  const { data, error } = await supabase.rpc('my_chat_clears');
  if (error) {
    if (missingRpc(error)) { clearsOn = false; return new Map(); }
    throw error;
  }
  return new Map((data || []).map((r) => [r.conversation_id, new Date(r.cleared_at).getTime()]));
}
/** Is this message gone for me because I deleted its chat after it was sent? */
const cleared = (clears, m) => {
  const at = clears.get(m.conversation_id);
  return at !== undefined && new Date(m.created_at).getTime() <= at;
};

/**
 * Conversation list: [{ id, other, last, unread, deleted }] newest first.
 * `deleted` is a chat I deleted that has nothing new since: the page keeps it out of the list (it is still here so a chat
 * you open on purpose, from someone's profile or "New message", can be shown).
 */
export async function fetchConversations(meId) {
  const { data: convs, error } = await supabase
    .from('conversations')
    .select(`id, user_a, user_b, last_message_at, created_at, a:profiles!conversations_user_a_fkey(${MINI}), b:profiles!conversations_user_b_fkey(${MINI})`)
    .order('last_message_at', { ascending: false, nullsFirst: false });
  if (error) throw error;
  if (!convs.length) return [];

  const ids = convs.map((c) => c.id);
  const [{ data: msgs, error: e2 }, hidden, clears] = await Promise.all([
    withCols((c) => supabase.from('messages').select(c).in('conversation_id', ids).order('created_at', { ascending: false }).limit(600)),
    myHides(meId, ids),
    myClears(),
  ]);
  if (e2) throw e2;

  const last = {}, unread = {};
  for (const m of msgs) {
    if (cleared(clears, m)) continue; // from before I deleted this chat
    if (!last[m.conversation_id] && !hidden.has(m.id)) last[m.conversation_id] = m; // the preview skips what I deleted for me
    if (!m.read_at && m.sender_id !== meId && !m.unsent_at) unread[m.conversation_id] = (unread[m.conversation_id] || 0) + 1;
  }
  return convs.map((c) => ({
    id: c.id,
    other: c.user_a === meId ? c.b : c.a,
    last: last[c.id] || null,
    unread: unread[c.id] || 0,
    sortTs: last[c.id]?.created_at || c.created_at,
    hasMessages: Boolean(last[c.id]),
    deleted: clears.has(c.id) && !last[c.id],
  })).sort((x, y) => new Date(y.sortTs) - new Date(x.sortTs));
}

/** Find or create the conversation between me and another user. Returns its id. */
export async function openConversation(meId, otherId) {
  const [user_a, user_b] = sortPair(meId, otherId);
  const { data: existing, error } = await supabase.from('conversations').select('id').eq('user_a', user_a).eq('user_b', user_b).maybeSingle();
  if (error) throw error;
  if (existing) return existing.id;
  const { data, error: e2 } = await supabase.from('conversations').insert({ user_a, user_b }).select('id').single();
  if (e2) {
    if (e2.code === '23505') return openConversation(meId, otherId);
    throw e2;
  }
  return data.id;
}

/**
 * The messages of one chat, oldest first, without the ones I deleted for me. A reply carries `quote`: the
 * message it answers ({ id, sender_id, body, image_url, unsent } or { id, gone: true } when that one is out of reach).
 */
export async function fetchMessages(conversationId, meId) {
  const [{ data: all, error }, hidden, clears] = await Promise.all([
    withCols((c) => supabase.from('messages').select(c).eq('conversation_id', conversationId).order('created_at', { ascending: true }).limit(500)),
    myHides(meId, [conversationId]),
    myClears(),
  ]);
  if (error) throw error;
  const data = all.filter((m) => !cleared(clears, m)); // a chat I deleted starts empty again
  const byId = new Map(data.map((m) => [m.id, m]));
  // a message I replied to / was replied to about can be older than the 500 loaded: fetch just those
  const need = [...new Set(data.map((m) => m.reply_to).filter((id) => id && !byId.has(id)))];
  if (need.length) {
    const { data: older } = await supabase.from('messages').select('id, conversation_id, created_at, sender_id, body, image_url, unsent_at').in('id', need.slice(0, 200));
    for (const m of older || []) if (!cleared(clears, m)) byId.set(m.id, m); // what I deleted is not quoted back to me
  }
  return data.filter((m) => !hidden.has(m.id)).map((m) => {
    if (!m.reply_to) return m;
    const q = byId.get(m.reply_to);
    return { ...m, quote: q ? { id: q.id, sender_id: q.sender_id, body: q.body, image_url: q.image_url, unsent: Boolean(q.unsent_at) } : { id: m.reply_to, gone: true } };
  });
}

/**
 * Send a message. `file` is a photo to upload; `imageUrl` an already-uploaded one (forwarding);
 * `replyTo` the id of the message being answered; `forwarded` marks it "Forwarded".
 */
export async function sendMessage(meId, conversationId, { body, file, imageUrl, replyTo, forwarded } = {}) {
  if ((replyTo || forwarded) && !actionsOn) throw new Error(SETUP_HINT);
  const image_url = imageUrl || (file ? await uploadImage('chat-media', meId, file, 1400) : null);
  const row = { conversation_id: conversationId, sender_id: meId, body: body?.trim() || null, image_url };
  if (replyTo) row.reply_to = replyTo;
  if (forwarded) row.forwarded = true;
  const { data, error } = await withCols((c) => supabase.from('messages').insert(row).select(c).single());
  if (error) {
    if ((replyTo || forwarded) && missingCol(error)) { actionsOn = false; throw new Error(SETUP_HINT); }
    throw error;
  }
  return data;
}

/** Forward a message into the chat with `personId`. A photo is copied into my own folder so it survives the original being unsent. */
export async function forwardMessage(meId, personId, msg) {
  if (!actionsOn) throw new Error(SETUP_HINT);
  let imageUrl = null;
  if (msg.image_url) {
    let blob;
    try {
      const res = await fetch(msg.image_url);
      if (!res.ok) throw new Error('bad status');
      blob = await res.blob();
    } catch { throw new Error('That photo could not be forwarded. Try again.'); }
    imageUrl = await uploadImage('chat-media', meId, new File([blob], 'photo', { type: blob.type || 'image/jpeg' }), 1400);
  }
  const conversationId = await openConversation(meId, personId);
  await sendMessage(meId, conversationId, { body: msg.body, imageUrl, forwarded: true });
  return conversationId;
}

/** Send a message to a user directly (used for story replies). */
export async function sendDirect(meId, otherId, body) {
  const id = await openConversation(meId, otherId);
  return sendMessage(meId, id, { body });
}

/** Remove my own message row completely (only used when the database update below has not been run yet). */
async function deleteRow(id) {
  const { error } = await supabase.from('messages').delete().eq('id', id);
  if (error) throw error;
}

/**
 * "Delete for everyone" (my own message): the text / photo is wiped for both of us and the chat says it was unsent.
 * Resolves 'unsent'. If supabase/message-actions.sql has not been run yet there is nothing to leave a note with,
 * so the message is removed completely instead and it resolves 'deleted'.
 */
export async function deleteForEveryone(id) {
  const { data, error } = await supabase.rpc('unsend_message', { msg: id });
  if (error) {
    if (!missingFn(error)) throw error;
    await deleteRow(id);
    return 'deleted';
  }
  if (data) removeByUrls([data]); // best effort: take the photo file away as well
  return 'unsent';
}

/** "Delete for me": hide a message for myself only. */
export async function hideMessage(meId, conversationId, id) {
  const { error } = await supabase.from('message_hides').insert({ user_id: meId, message_id: id, conversation_id: conversationId });
  if (error && error.code !== '23505') {
    if (missingTable(error)) { hidesOn = false; throw new Error(SETUP_HINT); }
    throw error;
  }
}

/**
 * "Delete chat" for me, like Messenger: the chat leaves my list and starts empty again; the other person keeps everything.
 * Needs supabase/message-actions.sql.
 */
export async function deleteChat(conversationId) {
  const { error } = await supabase.rpc('delete_chat', { _conv: conversationId });
  if (error) {
    if (missingRpc(error)) { clearsOn = false; throw new Error(SETUP_HINT); }
    throw error;
  }
  clearsOn = true;
}

export async function markRead(conversationId, meId) {
  const { error } = await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .neq('sender_id', meId)
    .is('read_at', null);
  if (error) throw error;
}

/**
 * The Chat badge, like Facebook's: how many CHATS have something new, not how many messages.
 * Ten unread messages from one person count as 1.
 */
export async function unreadMessageCount(meId) {
  const [{ data, error }, clears] = await Promise.all([
    supabase
      .from('messages')
      .select('conversation_id, created_at')
      .neq('sender_id', meId)
      .is('read_at', null)
      .is('unsent_at', null)
      .order('created_at', { ascending: false })
      .limit(1000),
    myClears(),
  ]);
  if (error) throw error;
  return new Set((data || []).filter((m) => !cleared(clears, m)).map((m) => m.conversation_id)).size; // a chat I deleted does not count
}

export async function searchMessages(meId, q) {
  const term = q.trim().replace(/[%_]/g, ' ');
  if (!term) return new Set();
  const [{ data, error }, clears] = await Promise.all([
    supabase.from('messages').select('conversation_id, created_at').ilike('body', `%${term}%`).limit(200),
    myClears(),
  ]);
  if (error) throw error;
  return new Set(data.filter((m) => !cleared(clears, m)).map((m) => m.conversation_id)); // not what I deleted
}

/** Live changes to messages I can see. Returns an unsubscribe function. */
export function subscribeMessages(meId, onChange, onRejoin) {
  let joined = false;
  const ch = supabase
    .channel(`messages-${meId}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, onChange)
    .subscribe((status) => {
      if (status !== 'SUBSCRIBED') return;
      // joined again after the connection dropped (a phone asleep, wifi gone): what happened meanwhile was never delivered
      if (joined && onRejoin) onRejoin();
      joined = true;
    });
  return () => supabase.removeChannel(ch);
}

/**
 * "Typing…" signal for one conversation. It travels over a Realtime broadcast channel, so nothing is stored.
 * onTyping(true|false) fires when the other person starts / stops typing. Returns { send(isTyping), leave() }.
 */
export function joinTyping(conversationId, meId, otherId, onTyping) {
  const ch = supabase.channel(`typing-${conversationId}`, { config: { broadcast: { self: false } } });
  let ready = false;
  ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
    if (payload?.user === otherId && payload.user !== meId) onTyping(Boolean(payload.typing));
  }).subscribe((status) => { ready = status === 'SUBSCRIBED'; });
  return {
    send: (typing) => { if (ready) ch.send({ type: 'broadcast', event: 'typing', payload: { user: meId, typing } }); },
    leave: () => { ready = false; supabase.removeChannel(ch); },
  };
}
