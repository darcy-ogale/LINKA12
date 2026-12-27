import { supabase } from '../lib/supabase';
import { MINI } from './profiles';

// Partner invitations (supabase/relationship.sql). Everything goes through the database's own functions, which check the
// rules (you can only invite a connection, one partner at a time, they have to confirm).
const NEEDS_SQL = 'Partner invitations need a one-time database update. Run supabase/all.sql in the Supabase SQL Editor, then try again.';
const setupMissing = (e) => !!e && (['PGRST202', 'PGRST205', '42P01', '42883', '42501'].includes(e.code)
  || (/relationship/.test(e.message || '') && /schema cache|does not exist|permission denied/.test(e.message || '')));

async function call(name, args) {
  const { error } = await supabase.rpc(name, args);
  if (error) throw setupMissing(error) ? new Error(NEEDS_SQL) : error;
}

/** Ask a connection to be listed as my partner. Their confirmation is what makes it show on both profiles. */
export const invitePartner = (partnerId, kind) => call('relationship_invite', { _partner: partnerId, _kind: kind });
/** Answer an invitation somebody sent me. */
export const respondInvitation = (requesterId, accept) => call('relationship_respond', { _requester: requesterId, _accept: accept });
/** Take back the invitation I sent. */
export const cancelInvitation = () => call('relationship_cancel');
/** Stop being listed together (both of you keep your status). */
export const removePartner = () => call('relationship_unlink');

/** The invitations I sent / received that are waiting for an answer. Empty (not an error) until the database update has been run. */
export async function myInvitations(meId) {
  const { data, error } = await supabase
    .from('relationship_requests')
    .select(`id, kind, created_at, requester_id, addressee_id, requester:profiles!relationship_requests_requester_id_fkey(${MINI}), addressee:profiles!relationship_requests_addressee_id_fkey(${MINI})`)
    .order('created_at', { ascending: false });
  if (error) { if (setupMissing(error)) return { incoming: [], outgoing: [] }; throw error; }
  return {
    incoming: data.filter((r) => r.addressee_id === meId).map((r) => ({ ...r, other: r.requester })),
    outgoing: data.filter((r) => r.requester_id === meId).map((r) => ({ ...r, other: r.addressee })),
  };
}

/** The person I am listed with (name and picture), or null. */
export async function getPartner(id) {
  if (!id) return null;
  const { data, error } = await supabase.from('profiles').select(MINI).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
