import { supabase } from '../lib/supabase';
import { MINI } from './profiles';
import { uploadImage, uploadFile, removeByUrls } from './storage';

export const REACTIONS = ['like', 'heart', 'care', 'haha', 'wow', 'sad', 'mad'];
export const REACTION_LABELS = { like: 'Like', heart: 'Love', care: 'Care', haha: 'Haha', wow: 'Wow', sad: 'Sad', mad: 'Angry' };

/**
 * Active (non-expired) stories from you and your connections, grouped by author.
 * Returns [{ author, stories:[...], allSeen }] with your own group first.
 */
export async function fetchStoryGroups(meId) {
  const { data, error } = await supabase
    .from('stories')
    .select(`*, author:profiles!stories_author_id_fkey(${MINI})`)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: true });
  if (error) throw error;
  if (!data.length) return [];

  const ids = data.map((s) => s.id);
  const [views, reacts] = await Promise.all([
    supabase.from('story_views').select('story_id').eq('viewer_id', meId).in('story_id', ids),
    supabase.from('story_reactions').select('story_id, reaction').eq('user_id', meId).in('story_id', ids),
  ]);
  if (views.error) throw views.error;
  if (reacts.error) throw reacts.error;
  const seen = new Set(views.data.map((v) => v.story_id));
  const mine = Object.fromEntries(reacts.data.map((r) => [r.story_id, r.reaction]));

  const groups = new Map();
  for (const s of data) {
    const story = { ...s, seen: seen.has(s.id) || s.author_id === meId, myReaction: mine[s.id] || null };
    if (!groups.has(s.author_id)) groups.set(s.author_id, { author: s.author, stories: [] });
    groups.get(s.author_id).stories.push(story);
  }
  const list = [...groups.values()].map((g) => ({ ...g, allSeen: g.stories.every((s) => s.seen) }));
  // yours first, then unseen, then seen (newest activity first)
  list.sort((a, b) => {
    if (a.author.id === meId) return -1;
    if (b.author.id === meId) return 1;
    if (a.allSeen !== b.allSeen) return a.allSeen ? 1 : -1;
    return new Date(b.stories.at(-1).created_at) - new Date(a.stories.at(-1).created_at);
  });
  return list;
}

/**
 * A video story can play just part of the file: the range is kept on the media URL as a standard
 * media fragment (`video.mp4#t=5.00,20.00`), which browsers honour when they play it.
 */
export function mediaBase(url) { return String(url || '').split('#')[0]; }
export function mediaTrim(url) {
  const m = /#t=([0-9.]+),([0-9.]+)/.exec(url || '');
  if (!m) return null;
  const from = Number(m[1]); const to = Number(m[2]);
  return to > from ? { from, to } : null;
}

const missingColumn = (e) => e && (e.code === '42703' || e.code === 'PGRST204' || /column .*(does not exist|schema cache)|could not find the .* column/i.test(e.message || ''));

/**
 * kind: 'photo' | 'video' | 'text'. For a video, trim is [from, to] in seconds.
 * alt (photo) and aiLabel need the optional stories.alt_text / ai_label columns (see supabase/schema.sql);
 * if the database doesn't have them yet the story is still shared and `dropped` is true.
 */
export async function createStory(meId, { kind, file, text, caption, bg, alt, aiLabel, trim }) {
  let media_url = null;
  if (kind === 'photo') media_url = await uploadImage('story-media', meId, file, 1400);
  if (kind === 'video') {
    media_url = await uploadFile('story-media', meId, file);
    if (trim) media_url += `#t=${trim[0].toFixed(2)},${trim[1].toFixed(2)}`;
  }
  const row = {
    author_id: meId,
    kind,
    media_url,
    text_content: kind === 'text' ? text.trim() : null,
    caption: caption?.trim() || null,
    bg_from: kind === 'text' ? bg[0] : null,
    bg_to: kind === 'text' ? bg[1] : null,
  };
  const extras = {};
  if (alt?.trim()) extras.alt_text = alt.trim();
  if (aiLabel) extras.ai_label = true;

  let { error } = await supabase.from('stories').insert({ ...row, ...extras });
  let dropped = false;
  if (error && Object.keys(extras).length && missingColumn(error)) {
    ({ error } = await supabase.from('stories').insert(row));
    dropped = true;
  }
  if (error) {
    if (media_url) removeByUrls([media_url]);
    throw error;
  }
  return { dropped };
}

export async function deleteStory(story) {
  const { error } = await supabase.from('stories').delete().eq('id', story.id);
  if (error) throw error;
  if (story.media_url) removeByUrls([story.media_url]);
}

export async function markViewed(meId, storyId) {
  const { error } = await supabase.from('story_views').insert({ story_id: storyId, viewer_id: meId });
  if (error && error.code !== '23505') throw error;
}

export async function setReaction(meId, storyId, reaction) {
  if (!reaction) {
    const { error } = await supabase.from('story_reactions').delete().eq('story_id', storyId).eq('user_id', meId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('story_reactions').upsert({ story_id: storyId, user_id: meId, reaction }, { onConflict: 'story_id,user_id' });
  if (error) throw error;
}

/** Who viewed / reacted to one of your stories. */
export async function fetchStoryStats(storyId) {
  const [v, r] = await Promise.all([
    supabase.from('story_views').select('viewer_id', { count: 'exact', head: true }).eq('story_id', storyId),
    supabase.from('story_reactions').select('reaction').eq('story_id', storyId),
  ]);
  return { views: v.count || 0, reactions: r.data?.length || 0 };
}

/** Real viewers of one of your stories, with the reaction each left (if any). */
export async function fetchStoryViewers(storyId) {
  const [v, r] = await Promise.all([
    supabase.from('story_views').select(`viewer_id, viewed_at, viewer:profiles!story_views_viewer_id_fkey(${MINI})`).eq('story_id', storyId).order('viewed_at', { ascending: false }),
    supabase.from('story_reactions').select('user_id, reaction').eq('story_id', storyId),
  ]);
  if (v.error) throw v.error;
  if (r.error) throw r.error;
  const react = Object.fromEntries((r.data || []).map((x) => [x.user_id, x.reaction]));
  return v.data.map((x) => ({ ...x, reaction: react[x.viewer_id] || null }));
}
