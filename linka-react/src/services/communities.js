import { supabase } from '../lib/supabase';

export async function fetchCommunity(slug, meId) {
  const [c, count, mine] = await Promise.all([
    supabase.from('communities').select('slug, name, description').eq('slug', slug).maybeSingle(),
    supabase.from('community_members').select('user_id', { count: 'exact', head: true }).eq('community', slug),
    supabase.from('community_members').select('user_id').eq('community', slug).eq('user_id', meId).maybeSingle(),
  ]);
  if (c.error) throw c.error;
  if (count.error) throw count.error;
  return { ...c.data, members: count.count || 0, joined: Boolean(mine.data) };
}

export async function fetchCommunities() {
  const { data, error } = await supabase.from('communities').select('slug, name, description').order('name');
  if (error) throw error;
  const counts = await Promise.all(
    data.map((c) => supabase.from('community_members').select('user_id', { count: 'exact', head: true }).eq('community', c.slug)),
  );
  return data.map((c, i) => ({ ...c, members: counts[i].count || 0 }));
}

export async function setMembership(slug, meId, join) {
  const q = join
    ? supabase.from('community_members').insert({ community: slug, user_id: meId })
    : supabase.from('community_members').delete().eq('community', slug).eq('user_id', meId);
  const { error } = await q;
  if (error && error.code !== '23505') throw error;
}
