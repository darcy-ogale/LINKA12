import { supabase } from '../lib/supabase';
import { uploadImage } from './storage';

export const PROFILE_COLUMNS =
  'id, username, full_name, bio, location, occupation, website, avatar_url, cover_url, searchable, default_audience, dark_mode, notify_activity, notify_messages, badges, created_at';

export const MINI = 'id, username, full_name, avatar_url, badges';

export async function getProfile(id) {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getProfileByUsername(username) {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('username', username.toLowerCase()).maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateProfile(id, patch) {
  const { data, error } = await supabase.from('profiles').update(patch).eq('id', id).select(PROFILE_COLUMNS).single();
  if (error) {
    if (error.code === '23505') throw new Error('That username is already taken.');
    if (error.code === '23514') throw new Error('One of the values is not valid (check username and lengths).');
    throw error;
  }
  return data;
}

export const uploadAvatar = (userId, file) => uploadImage('avatars', userId, file, 512);
export const uploadCover = (userId, file) => uploadImage('covers', userId, file, 1800);

export async function usernameAvailable(u) {
  const { data, error } = await supabase.rpc('username_available', { u });
  if (error) throw error;
  return data;
}

export async function connectionCount(uid) {
  const { data, error } = await supabase.rpc('connection_count', { uid });
  if (error) throw error;
  return Number(data) || 0;
}

/** People search by name or @username (respects "search visibility"). */
export async function searchPeople(q, meId, limit = 20) {
  const term = q.trim().replace(/^@/, '').replace(/[%,()]/g, ' ');
  if (!term) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select(MINI)
    .eq('searchable', true)
    .neq('id', meId)
    .or(`full_name.ilike.%${term}%,username.ilike.%${term}%`)
    .limit(limit);
  if (error) throw error;
  return data;
}

/**
 * People for the search-as-you-type dropdown: names or usernames that START with what was typed
 * (or any word of the name does, so "ogale" finds "Darcy Ogale") come first, then names that merely contain it.
 */
export async function suggestPeople(q, meId, limit = 7) {
  const term = q.trim().replace(/^@/, '').replace(/[%,()*\\"]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!term) return [];
  const base = () => supabase.from('profiles').select(MINI).eq('searchable', true).neq('id', meId);

  const first = await base()
    .or(`full_name.ilike.${term}%,full_name.ilike.% ${term}%,username.ilike.${term}%`)
    .order('full_name', { ascending: true })
    .limit(limit);
  if (first.error) throw first.error;
  const found = first.data || [];
  if (found.length >= limit) return found;

  const have = found.map((p) => p.id).join(',');
  let more = base()
    .or(`full_name.ilike.%${term}%,username.ilike.%${term}%`)
    .order('full_name', { ascending: true })
    .limit(limit - found.length);
  if (have) more = more.not('id', 'in', `(${have})`);
  const second = await more;
  if (second.error) throw second.error;
  return [...found, ...(second.data || [])];
}

/** Posts count visible to me for a given author. */
export async function postCount(authorId) {
  const { count, error } = await supabase.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', authorId);
  if (error) throw error;
  return count || 0;
}
