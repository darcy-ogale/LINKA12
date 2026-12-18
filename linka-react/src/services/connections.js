import { supabase } from '../lib/supabase';
import { MINI } from './profiles';

/** All my connection rows with the *other* person's profile attached. */
export async function fetchMyConnections(meId) {
  const { data, error } = await supabase
    .from('connections')
    .select(`id, requester_id, addressee_id, status, created_at, requester:profiles!connections_requester_id_fkey(${MINI}), addressee:profiles!connections_addressee_id_fkey(${MINI})`)
    .order('created_at', { ascending: false });
  if (error) throw error;
  const rows = data.map((r) => ({ ...r, other: r.requester_id === meId ? r.addressee : r.requester, incoming: r.addressee_id === meId }));
  return {
    accepted: rows.filter((r) => r.status === 'accepted'),
    incoming: rows.filter((r) => r.status === 'pending' && r.incoming),
    outgoing: rows.filter((r) => r.status === 'pending' && !r.incoming),
  };
}

/** How many people are waiting for me to confirm their connection request (the number on the Connections menu). */
export async function pendingRequestCount(meId) {
  const { count, error } = await supabase
    .from('connections')
    .select('id', { count: 'exact', head: true })
    .eq('addressee_id', meId)
    .eq('status', 'pending');
  if (error) throw error;
  return count || 0;
}

export async function mutualCounts(ids) {
  if (!ids.length) return {};
  const { data, error } = await supabase.rpc('mutual_counts', { ids });
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.user_id, Number(r.mutual)]));
}

export async function suggestedPeople(limit = 12) {
  const { data, error } = await supabase.rpc('suggested_people', { limit_n: limit });
  if (error) throw error;
  return data.map((p) => ({ ...p, mutual: Number(p.mutual) }));
}

export async function sendRequest(meId, otherId) {
  const { error } = await supabase.from('connections').insert({ requester_id: meId, addressee_id: otherId });
  if (error) {
    if (error.code === '23505') throw new Error('A request between you two already exists.');
    throw error;
  }
}

export async function acceptRequest(id) {
  const { error } = await supabase.from('connections').update({ status: 'accepted', responded_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** Decline an incoming request, cancel an outgoing one, or remove a connection. */
export async function removeConnection(id) {
  const { error } = await supabase.from('connections').delete().eq('id', id);
  if (error) throw error;
}

/** Relationship between me and another user: none | pending_out | pending_in | connected */
export async function relationWith(meId, otherId) {
  const { data, error } = await supabase
    .from('connections')
    .select('id, status, requester_id')
    .or(`and(requester_id.eq.${meId},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${meId})`)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { state: 'none' };
  if (data.status === 'accepted') return { state: 'connected', id: data.id };
  return { state: data.requester_id === meId ? 'pending_out' : 'pending_in', id: data.id };
}

export async function listBlocked(meId) {
  const { data, error } = await supabase
    .from('blocks')
    .select(`blocked_id, created_at, profile:profiles!blocks_blocked_id_fkey(${MINI})`)
    .eq('blocker_id', meId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

/**
 * Who blocked whom between me and one other person: 'by_me', 'by_them' or null. Both people use it, so a chat and a profile can
 * say so (and switch off Message / Call) for the person who was blocked too. It needs the block_state function from
 * supabase/schema.sql; until that has been run it can only see the blocks I made myself.
 */
let blockStateOn = true;
export async function blockState(meId, otherId) {
  if (blockStateOn) {
    const { data, error } = await supabase.rpc('block_state', { _other: otherId });
    if (!error) return data || null;
    if (!(error.code === '42883' || error.code === 'PGRST202' || /could not find the function/i.test(error.message || ''))) throw error;
    blockStateOn = false;
  }
  const { data, error } = await supabase.from('blocks').select('blocked_id').eq('blocker_id', meId).eq('blocked_id', otherId).maybeSingle();
  if (error) throw error;
  return data ? 'by_me' : null;
}

export async function blockUser(meId, otherId) {
  const { error } = await supabase.from('blocks').insert({ blocker_id: meId, blocked_id: otherId });
  if (error && error.code !== '23505') throw error;
  // Blocking also drops any existing connection between the two of you.
  await supabase.from('connections').delete()
    .or(`and(requester_id.eq.${meId},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${meId})`);
}

export async function unblockUser(meId, otherId) {
  const { error } = await supabase.from('blocks').delete().eq('blocker_id', meId).eq('blocked_id', otherId);
  if (error) throw error;
}
