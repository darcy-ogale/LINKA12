import { supabase } from '../lib/supabase';
import { MINI } from './profiles';

export async function fetchNotifications(meId) {
  const { data, error } = await supabase
    .from('notifications')
    .select(`id, type, post_id, story_id, snippet, read_at, created_at, actor_id, actor:profiles!notifications_actor_id_fkey(${MINI})`)
    .eq('user_id', meId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data;
}

export async function unreadNotificationCount(meId) {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', meId)
    .is('read_at', null);
  if (error) throw error;
  return count || 0;
}

export async function markRead(id) {
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null);
  if (error) throw error;
}

export async function markAllRead(meId) {
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', meId).is('read_at', null);
  if (error) throw error;
}

export async function removeNotification(id) {
  const { error } = await supabase.from('notifications').delete().eq('id', id);
  if (error) throw error;
}

export function subscribeNotifications(meId, onChange) {
  const ch = supabase
    .channel(`notifications-${meId}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${meId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'connections' }, onChange)
    .subscribe();
  return () => supabase.removeChannel(ch);
}
