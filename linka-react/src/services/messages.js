import { supabase } from '../lib/supabase';
import { MINI } from './profiles';
import { uploadImage } from './storage';

const sortPair = (a, b) => (a < b ? [a, b] : [b, a]);

/** Conversation list: [{ id, other, last, unread, last_message_at }] newest first. */
export async function fetchConversations(meId) {
  const { data: convs, error } = await supabase
    .from('conversations')
    .select(`id, user_a, user_b, last_message_at, created_at, a:profiles!conversations_user_a_fkey(${MINI}), b:profiles!conversations_user_b_fkey(${MINI})`)
    .order('last_message_at', { ascending: false, nullsFirst: false });
  if (error) throw error;
  if (!convs.length) return [];

  const ids = convs.map((c) => c.id);
  const { data: msgs, error: e2 } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, image_url, created_at, read_at')
    .in('conversation_id', ids)
    .order('created_at', { ascending: false })
    .limit(600);
  if (e2) throw e2;

  const last = {}, unread = {};
  for (const m of msgs) {
    if (!last[m.conversation_id]) last[m.conversation_id] = m;
    if (!m.read_at && m.sender_id !== meId) unread[m.conversation_id] = (unread[m.conversation_id] || 0) + 1;
  }
  return convs.map((c) => ({
    id: c.id,
    other: c.user_a === meId ? c.b : c.a,
    last: last[c.id] || null,
    unread: unread[c.id] || 0,
    sortTs: last[c.id]?.created_at || c.created_at,
    hasMessages: Boolean(last[c.id]),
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

export async function fetchMessages(conversationId) {
  const { data, error } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, image_url, created_at, read_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw error;
  return data;
}

export async function sendMessage(meId, conversationId, { body, file }) {
  const image_url = file ? await uploadImage('chat-media', meId, file, 1400) : null;
  const { data, error } = await supabase
    .from('messages')
    .insert({ conversation_id: conversationId, sender_id: meId, body: body?.trim() || null, image_url })
    .select('id, conversation_id, sender_id, body, image_url, created_at, read_at')
    .single();
  if (error) throw error;
  return data;
}

/** Send a message to a user directly (used for story replies). */
export async function sendDirect(meId, otherId, body) {
  const id = await openConversation(meId, otherId);
  return sendMessage(meId, id, { body });
}

export async function deleteMessage(id) {
  const { error } = await supabase.from('messages').delete().eq('id', id);
  if (error) throw error;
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

export async function unreadMessageCount(meId) {
  const { count, error } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .neq('sender_id', meId)
    .is('read_at', null);
  if (error) throw error;
  return count || 0;
}

export async function searchMessages(meId, q) {
  const term = q.trim().replace(/[%_]/g, ' ');
  if (!term) return new Set();
  const { data, error } = await supabase.from('messages').select('conversation_id').ilike('body', `%${term}%`).limit(200);
  if (error) throw error;
  return new Set(data.map((m) => m.conversation_id));
}

/** Live changes to messages I can see. Returns an unsubscribe function. */
export function subscribeMessages(meId, onChange) {
  const ch = supabase
    .channel(`messages-${meId}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, onChange)
    .subscribe();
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
