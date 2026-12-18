import { supabase } from '../lib/supabase';

/**
 * Voice / video calls. The audio and video go straight between the two browsers (WebRTC);
 * this table only carries the "ring" and the connection offer / answer. See supabase/calls.sql.
 */

const COLS = 'id, conversation_id, caller_id, callee_id, kind, status, offer, answer, created_at';

/** A call older than this is not "ringing" any more, even if its row says so. */
export const RING_STALE_MS = 60 * 1000;

/** True when the error means "supabase/calls.sql has not been run yet". */
export const callsMissing = (error) =>
  Boolean(error) && (error.code === 'PGRST205' || error.code === '42P01' || /public\.calls|relation .*calls/i.test(error.message || ''));

/**
 * "permission denied for table calls": the table's permissions were wiped (running supabase/schema.sql again resets them) and
 * supabase/calls.sql was not run after it. Nobody can start or answer a call until it is.
 */
export const callsNoAccess = (error) => Boolean(error) && /permission denied for (table )?calls/i.test(error.message || '');

/** The database refused this call on purpose: you can't call this person (one of you blocked the other, or there is no chat between you). */
export const callsRefused = (error) => Boolean(error) && error.code === '42501' && /row-level security/i.test(error.message || '');

export async function createCall({ conversationId, callerId, calleeId, kind, offer }) {
  const row = { conversation_id: conversationId, caller_id: callerId, callee_id: calleeId, kind, offer };
  let res = await supabase.from('calls').insert(row).select(COLS).single();
  // A call we left ringing (closed tab, lost connection) still blocks a new one: cancel it and try again.
  if (res.error?.code === '23505') {
    await supabase.from('calls').update({ status: 'canceled' }).eq('caller_id', callerId).eq('callee_id', calleeId).eq('status', 'ringing');
    res = await supabase.from('calls').insert(row).select(COLS).single();
  }
  if (res.error) throw res.error;
  return res.data;
}

/**
 * Answer (status 'accepted' + answer), decline, cancel or end a call. The database decides what is allowed.
 * Resolves to the updated row, or null when nothing changed (the call was already over).
 */
export async function setCallStatus(id, status, answer) {
  const patch = answer ? { status, answer } : { status };
  const { data, error } = await supabase.from('calls').update(patch).eq('id', id).select('id, status').maybeSingle();
  if (error) throw error;
  return data;
}

/** Calls ringing for me right now (for when the page was closed or reloaded while someone was calling). */
export async function fetchRingingCalls(meId) {
  const since = new Date(Date.now() - RING_STALE_MS).toISOString();
  const { data, error } = await supabase.from('calls').select(COLS)
    .eq('callee_id', meId).eq('status', 'ringing').gt('created_at', since).order('created_at', { ascending: false }).limit(3);
  if (error) throw error;
  return data || [];
}

export async function fetchCall(id) {
  const { data, error } = await supabase.from('calls').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Live changes to my calls: someone is calling me (INSERT) and the status of calls I'm part of (UPDATE).
 * onChange({ type: 'INSERT'|'UPDATE', row }). onReady() fires once the channel is open. Returns an unsubscribe function.
 */
export function subscribeCalls(meId, onChange, onReady) {
  const pass = (p) => onChange({ type: p.eventType || p.type, row: p.new });
  const ch = supabase
    .channel(`calls-${meId}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls', filter: `callee_id=eq.${meId}` }, pass)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `callee_id=eq.${meId}` }, pass)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `caller_id=eq.${meId}` }, pass)
    .subscribe((status) => { if (status === 'SUBSCRIBED' && onReady) onReady(); });
  return () => supabase.removeChannel(ch);
}
