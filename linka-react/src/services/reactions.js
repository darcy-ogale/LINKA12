import { supabase } from '../lib/supabase';
import { MINI } from './profiles';
import { REACTIONS, REACTION_LABELS } from './stories';

export { REACTIONS, REACTION_LABELS };

/**
 * Reactions on comments and on chat messages (the same seven as stories).
 * The tables come from supabase/reactions.sql. Until that has been run the app keeps working, just
 * without a react button: the first "table not found" answer switches the feature off for the session.
 */
const KINDS = {
  comment: { table: 'comment_reactions', col: 'comment_id' },
  message: { table: 'message_reactions', col: 'message_id' },
};
const off = { comment: false, message: false };

export const reactionsAvailable = (kind) => !off[kind];
const tableMissing = (e) => Boolean(e) && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message || ''));

/** Counts → { counts, total, mine, top } where `top` lists the (up to three) most used reactions, most used first. */
export function summarize(counts, mine) {
  const entries = Object.entries(counts).filter(([, n]) => n > 0);
  entries.sort((a, b) => b[1] - a[1] || REACTIONS.indexOf(a[0]) - REACTIONS.indexOf(b[0]));
  return {
    counts: Object.fromEntries(entries),
    total: entries.reduce((sum, [, n]) => sum + n, 0),
    mine: mine || null,
    top: entries.slice(0, 3).map(([k]) => k),
  };
}

/** The summary after I switch to `next` (a key, or null to take my reaction back). Used for instant feedback. */
export function withMine(summary, next) {
  const counts = { ...(summary?.counts || {}) };
  const prev = summary?.mine;
  if (prev) counts[prev] = (counts[prev] || 1) - 1;
  if (next) counts[next] = (counts[next] || 0) + 1;
  return summarize(counts, next);
}

/** { [id]: summary } for the given comments / messages. Ids nobody reacted to are left out. A failure just means "no reactions shown". */
export async function fetchReactions(kind, ids, meId) {
  const { table, col } = KINDS[kind];
  if (!ids.length || off[kind]) return {};
  const { data, error } = await supabase.from(table).select(`${col}, user_id, reaction`).in(col, ids);
  if (error) {
    if (tableMissing(error)) off[kind] = true;
    return {};
  }
  const groups = {};
  for (const r of data) {
    const g = (groups[r[col]] ||= { counts: {}, mine: null });
    g.counts[r.reaction] = (g.counts[r.reaction] || 0) + 1;
    if (r.user_id === meId) g.mine = r.reaction;
  }
  return Object.fromEntries(Object.entries(groups).map(([id, g]) => [id, summarize(g.counts, g.mine)]));
}

/** Set my reaction (a key) or take it back (null). */
export async function setReaction(kind, id, meId, reaction) {
  const { table, col } = KINDS[kind];
  if (!reaction) {
    const { error } = await supabase.from(table).delete().eq(col, id).eq('user_id', meId);
    if (error) throw error;
    return;
  }
  // change the one I already have, otherwise add it (twice at most, in case two taps race)
  for (let i = 0; i < 2; i += 1) {
    const upd = await supabase.from(table).update({ reaction }).eq(col, id).eq('user_id', meId).select('user_id');
    if (upd.error) throw upd.error;
    if (upd.data.length) return;
    const ins = await supabase.from(table).insert({ [col]: id, user_id: meId, reaction });
    if (!ins.error) return;
    if (ins.error.code !== '23505') throw ins.error;
  }
}

/** Everyone who reacted, newest first: [{ reaction, created_at, user }]. */
export async function fetchReactors(kind, id) {
  const { table, col } = KINDS[kind];
  const { data, error } = await supabase
    .from(table)
    .select(`reaction, created_at, user:profiles!${table}_user_id_fkey(${MINI})`)
    .eq(col, id)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw error;
  return data.filter((r) => r.user);
}

/** Live changes to reactions I can see. Returns an unsubscribe function. */
export function subscribeReactions(kind, meId, onChange) {
  const { table } = KINDS[kind];
  const ch = supabase
    .channel(`${table}-${meId}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table }, onChange)
    .subscribe();
  return () => supabase.removeChannel(ch);
}
