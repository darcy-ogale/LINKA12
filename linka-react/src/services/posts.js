import { supabase } from '../lib/supabase';
import { MINI } from './profiles';
import { prepareImage, uploadFile, removeByUrls } from './storage';

const BASE_COLS = 'id, author_id, body, images, audience, community, feeling, place, edited_at, created_at';
const RELATED = `author:profiles!posts_author_id_fkey(${MINI}), likes:post_likes(count), comments:comments(count)`;

/**
 * Shared posts need the columns from supabase/shares.sql. Until that has been run the feed must keep working,
 * so the first time the database says they are missing we stop asking for them.
 */
let sharesOn = true;
const postSelect = () => `${BASE_COLS}${sharesOn ? ', shared_post_id, is_share' : ''}, ${RELATED}`;
export const sharesMissing = (e) =>
  Boolean(e) && (e.code === '42703' || e.code === 'PGRST204' || /shared_post_id|is_share/.test(e.message || ''));
/** True unless the database has told us shares.sql has not been run. */
export const sharingAvailable = () => sharesOn;

/** Run a posts query built from a select string; retry once without the share columns if they do not exist yet. */
async function runPosts(build) {
  const asked = sharesOn; // two feeds loading at once: the one that loses the race must still retry
  let res = await build(postSelect());
  if (res.error && asked && sharesMissing(res.error)) { sharesOn = false; res = await build(postSelect()); }
  return res;
}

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

  // shared posts: the original each one points at (null when it was deleted or you may not see it) and how often a post was shared
  const origIds = [...new Set(rows.map((p) => p.shared_post_id).filter(Boolean))];
  const [orig, shares] = await Promise.all([
    origIds.length
      ? supabase.from('posts').select(`id, author_id, body, images, audience, community, feeling, place, created_at, author:profiles!posts_author_id_fkey(${MINI})`).in('id', origIds)
      : { data: [] },
    sharesOn ? supabase.from('posts').select('shared_post_id').in('shared_post_id', ids) : { data: [] },
  ]);
  const originals = new Map((orig.data || []).map((p) => [p.id, p])); // a failed lookup just shows "not available"
  const shareCounts = new Map();
  for (const r of shares.data || []) shareCounts.set(r.shared_post_id, (shareCounts.get(r.shared_post_id) || 0) + 1);

  return rows.map((p) => ({
    ...p,
    likeCount: p.likes?.[0]?.count ?? 0,
    commentCount: p.comments?.[0]?.count ?? 0,
    liked: likedSet.has(p.id),
    saved: savedSet.has(p.id),
    shared: p.shared_post_id ? originals.get(p.shared_post_id) || null : null,
    shareCount: shareCounts.get(p.id) || 0,
  }));
}

export const PAGE_SIZE = 12;

/**
 * Fetch a page of posts.
 * opts: { community, homeOnly, authorId, withImages, search, before }
 */
export async function fetchPosts(meId, opts = {}) {
  const { data, error } = await runPosts((select) => {
    let q = supabase.from('posts').select(select).order('created_at', { ascending: false }).limit(PAGE_SIZE);
    if (opts.community) q = q.eq('community', opts.community);
    if (opts.homeOnly) q = q.is('community', null);
    if (opts.authorId) q = q.eq('author_id', opts.authorId);
    if (opts.withImages) q = q.neq('images', '{}');
    if (opts.search) q = q.ilike('body', `%${opts.search.replace(/[%_]/g, ' ')}%`);
    if (opts.before) q = q.lt('created_at', opts.before);
    return q;
  });
  if (error) throw error;
  return hydrate(data, meId);
}

export async function fetchPost(meId, id) {
  const { data, error } = await runPosts((select) => supabase.from('posts').select(select).eq('id', id).maybeSingle());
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
  const { data, error } = await runPosts((select) => supabase.from('posts').select(select).in('id', ids));
  if (error) throw error;
  const hydrated = await hydrate(data, meId);
  const order = new Map(ids.map((id, i) => [id, i]));
  return hydrated.sort((a, b) => order.get(a.id) - order.get(b.id));
}

export async function createPost(meId, { body, files = [], audience = 'public', community = null, feeling = null, place = null }) {
  // Shrink the photos one after the other (a phone cannot hold several big pictures in memory at once),
  // then send them together. If one cannot be read, say which one, and clean up the ones already sent.
  const ready = [];
  for (let i = 0; i < files.length; i++) {
    try { ready.push(await prepareImage(files[i])); }
    catch (e) { throw files.length > 1 ? new Error(`Photo ${i + 1}: ${e.message} Remove it and try again.`) : e; }
  }
  const sent = await Promise.allSettled(ready.map((f) => uploadFile('post-images', meId, f)));
  const images = sent.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const failed = sent.find((r) => r.status === 'rejected');
  if (failed) { removeByUrls(images); throw failed.reason; }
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

/**
 * Share a post to your own profile, like Facebook's "Share now": your caption on top, the original underneath.
 * Sharing a share shares the original post. Resolves to the new post (hydrated like any other).
 */
export async function sharePost(meId, post, { body = '', audience = 'public' } = {}) {
  const target = post.is_share ? post.shared_post_id : post.id;
  if (!target) throw new Error('This post is no longer available to share.');
  const { data, error } = await supabase
    .from('posts')
    .insert({ author_id: meId, body: body.trim() || null, audience, shared_post_id: target })
    .select('id')
    .single();
  if (error) {
    if (sharesMissing(error)) sharesOn = false;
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

// comments.edited_at comes from supabase/comment-edit.sql. Until that is run the comments still load, just without "Edited".
let commentsHaveEditedAt = true;
export async function fetchComments(postId) {
  const run = (withEdited) => supabase
    .from('comments')
    .select(`id, post_id, author_id, body, ${withEdited ? 'edited_at, ' : ''}created_at, author:profiles!comments_author_id_fkey(${MINI})`)
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(200);
  let { data, error } = await run(commentsHaveEditedAt);
  if (error && commentsHaveEditedAt && (error.code === '42703' || /edited_at/i.test(error.message || ''))) {
    commentsHaveEditedAt = false;
    ({ data, error } = await run(false));
  }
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

/** Change the words of my own comment. Returns { body, edited_at } as the database saved them. */
export async function updateComment(id, body) {
  const { data, error } = await supabase.from('comments').update({ body: body.trim() }).eq('id', id).select('id, body, edited_at').single();
  if (error) {
    if (error.code === 'PGRST116') throw new Error('That comment can no longer be edited.');
    // supabase/comment-edit.sql has not been run: there is no edited_at column yet (or no permission to change comments)
    if (error.code === '42703' || /edited_at|permission denied for (table|relation) comments/i.test(error.message || '')) {
      throw new Error('Editing comments needs a one-time database update. Run supabase/all.sql in the Supabase SQL Editor, then reload.');
    }
    throw error;
  }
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
