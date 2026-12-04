import { supabase } from '../lib/supabase';
import { MINI } from './profiles';
import { uploadImage, removeByUrls } from './storage';

const POST_SELECT = `id, author_id, body, images, audience, community, feeling, place, edited_at, created_at,
  author:profiles!posts_author_id_fkey(${MINI}), likes:post_likes(count), comments:comments(count)`;

async function hydrate(rows, meId) {
  if (!rows.length) return [];
  const ids = rows.map((p) => p.id);
  const [liked, saved] = await Promise.all([
    supabase.from('post_likes').select('post_id').eq('user_id', meId).in('post_id', ids),
    supabase.from('saved_posts').select('post_id').eq('user_id', meId).in('post_id', ids),
  ]);
  if (liked.error) throw liked.error;
  if (saved.error) throw saved.error;
  const likedSet = new Set(liked.data.map((r) => r.post_id));
  const savedSet = new Set(saved.data.map((r) => r.post_id));
  return rows.map((p) => ({
    ...p,
    likeCount: p.likes?.[0]?.count ?? 0,
    commentCount: p.comments?.[0]?.count ?? 0,
    liked: likedSet.has(p.id),
    saved: savedSet.has(p.id),
  }));
}

export const PAGE_SIZE = 12;

/**
 * Fetch a page of posts.
 * opts: { community, homeOnly, authorId, withImages, search, before }
 */
export async function fetchPosts(meId, opts = {}) {
  let q = supabase.from('posts').select(POST_SELECT).order('created_at', { ascending: false }).limit(PAGE_SIZE);
  if (opts.community) q = q.eq('community', opts.community);
  if (opts.homeOnly) q = q.is('community', null);
  if (opts.authorId) q = q.eq('author_id', opts.authorId);
  if (opts.withImages) q = q.neq('images', '{}');
  if (opts.search) q = q.ilike('body', `%${opts.search.replace(/[%_]/g, ' ')}%`);
  if (opts.before) q = q.lt('created_at', opts.before);
  const { data, error } = await q;
  if (error) throw error;
  return hydrate(data, meId);
}

export async function fetchPost(meId, id) {
  const { data, error } = await supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return (await hydrate([data], meId))[0];
}

/** Posts a user liked (own profile "Likes" tab). */
export async function fetchLikedPosts(meId) {
  const { data, error } = await supabase.from('post_likes').select('post_id, created_at').eq('user_id', meId).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return fetchByIds(meId, data.map((r) => r.post_id));
}

export async function fetchSavedPosts(meId) {
  const { data, error } = await supabase.from('saved_posts').select('post_id, created_at').eq('user_id', meId).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return fetchByIds(meId, data.map((r) => r.post_id));
}

async function fetchByIds(meId, ids) {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('posts').select(POST_SELECT).in('id', ids);
  if (error) throw error;
  const hydrated = await hydrate(data, meId);
  const order = new Map(ids.map((id, i) => [id, i]));
  return hydrated.sort((a, b) => order.get(a.id) - order.get(b.id));
}

export async function createPost(meId, { body, files = [], audience = 'public', community = null, feeling = null, place = null }) {
  const images = await Promise.all(files.map((f) => uploadImage('post-images', meId, f)));
  const { data, error } = await supabase
    .from('posts')
    .insert({ author_id: meId, body: body?.trim() || null, images, audience: community ? 'public' : audience, community, feeling, place })
    .select('id')
    .single();
  if (error) {
    removeByUrls(images);
    throw error;
  }
  return fetchPost(meId, data.id);
}

export async function updatePost(meId, id, { body, audience, feeling, place }) {
  const patch = { body: body?.trim() || null };
  if (audience) patch.audience = audience;
  if (feeling !== undefined) patch.feeling = feeling;
  if (place !== undefined) patch.place = place;
  const { error } = await supabase.from('posts').update(patch).eq('id', id);
  if (error) throw error;
  return fetchPost(meId, id);
}

export async function deletePost(post) {
  const { error } = await supabase.from('posts').delete().eq('id', post.id);
  if (error) throw error;
  removeByUrls(post.images);
}

export async function setLike(meId, postId, on) {
  const q = on
    ? supabase.from('post_likes').insert({ post_id: postId, user_id: meId })
    : supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', meId);
  const { error } = await q;
  if (error && error.code !== '23505') throw error;
}

export async function setSaved(meId, postId, on) {
  const q = on
    ? supabase.from('saved_posts').insert({ post_id: postId, user_id: meId })
    : supabase.from('saved_posts').delete().eq('post_id', postId).eq('user_id', meId);
  const { error } = await q;
  if (error && error.code !== '23505') throw error;
}

export async function fetchComments(postId) {
  const { data, error } = await supabase
    .from('comments')
    .select(`id, post_id, author_id, body, created_at, author:profiles!comments_author_id_fkey(${MINI})`)
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return data;
}

export async function addComment(meId, postId, body) {
  const { data, error } = await supabase
    .from('comments')
    .insert({ post_id: postId, author_id: meId, body: body.trim() })
    .select(`id, post_id, author_id, body, created_at, author:profiles!comments_author_id_fkey(${MINI})`)
    .single();
  if (error) throw error;
  return data;
}

export async function deleteComment(id) {
  const { error } = await supabase.from('comments').delete().eq('id', id);
  if (error) throw error;
}

export async function trendingHashtags(limit = 5) {
  const { data, error } = await supabase.rpc('trending_hashtags', { limit_n: limit });
  if (error) throw error;
  return data;
}
