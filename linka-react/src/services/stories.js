import { supabase } from '../lib/supabase';
import { MINI } from './profiles';
import { uploadImage, uploadFile, removeByUrls } from './storage';

export const REACTIONS = ['like', 'heart', 'care', 'haha', 'wow', 'sad', 'mad'];
export const REACTION_LABELS = { like: 'Like', heart: 'Love', care: 'Care', haha: 'Haha', wow: 'Wow', sad: 'Sad', mad: 'Angry' };

/**
 * Facebook-style spamming: one person can send up to this many reactions to a story IN TOTAL (not per kind).
 * Past that, a new kind takes the place of the one they sent longest ago, so the total stays at this number.
 * The database enforces it too (supabase/story-reactions.sql).
 */
export const MAX_STORY_REACTIONS = 5;

/**
 * Sending more than one reaction needs supabase/story-reactions.sql (`amount` and `tapped_at` columns). Until it
 * has been run a story keeps taking one reaction per person: the first time the database says a column is
 * missing we step down for the session (no `tapped_at`: kinds are ranked by when they were first sent; no
 * `amount`: one reaction per person).
 */
let multi = true;
let ordered = true;
export const storyReactionsMulti = () => multi;
const missingCol = (e) => Boolean(e) && (e.code === '42703' || e.code === 'PGRST204' || /column|schema cache/i.test(e.message || ''));

/** Run a story_reactions query built from a column list, with `amount` / `tapped_at` when the database has them. */
async function withAmount(build) {
  for (;;) {
    // decided from what THIS request asked for: two requests can be in flight and fail for the same missing column
    const askedAmount = multi;
    const askedOrder = multi && ordered;
    const cols = ['story_id, user_id, reaction', askedAmount && 'amount', askedOrder && 'tapped_at', 'created_at'].filter(Boolean).join(', ');
    const res = await build(cols);
    if (!(res.error && missingCol(res.error))) return res;
    if (askedOrder && /tapped_at/.test(res.error.message || '')) ordered = false;
    else if (askedAmount) { multi = false; ordered = false; }
    else return res;
  }
}

/** How many reactions in total a { reaction: times } map holds. */
export const storyReactionTotal = (c) => Object.values(c || {}).reduce((a, b) => a + b, 0);

/** The kinds a person sent to one story, oldest first (by when each was last sent). */
function recency(rows) {
  return [...rows]
    .sort((a, b) => String(a.tapped_at || a.created_at || '').localeCompare(String(b.tapped_at || b.created_at || '')) || REACTIONS.indexOf(a.reaction) - REACTIONS.indexOf(b.reaction))
    .map((r) => r.reaction);
}

/**
 * One more tap of `key`. `counts` is { reaction: times } and `order` the kinds oldest-sent first.
 * Under the limit the tap simply adds one. At the limit the kind sent longest ago (never `key` itself) gives
 * one up, so 3 Haha + 2 Love, then a Sad, becomes 3 Haha + 1 Love + 1 Sad. Returns { next, order }.
 */
export function tapStoryReaction(counts, order, key) {
  const next = {};
  for (const k of REACTIONS) if (counts[k] > 0) next[k] = counts[k];
  const known = order.filter((k) => next[k]);
  const others = [...known, ...REACTIONS.filter((k) => next[k] && !known.includes(k))].filter((k) => k !== key);
  next[key] ||= 0;
  while (storyReactionTotal(next) >= MAX_STORY_REACTIONS) {
    const victim = others.find((k) => next[k] > 0);
    if (!victim) break;
    next[victim] -= 1;
  }
  if (storyReactionTotal(next) < MAX_STORY_REACTIONS) next[key] += 1;
  next[key] = Math.min(next[key], MAX_STORY_REACTIONS);
  for (const k of Object.keys(next)) if (next[k] <= 0) delete next[k];
  return { next, order: [...others.filter((k) => next[k]), ...(next[key] ? [key] : [])] };
}

/**
 * Active (non-expired) stories from you and your connections, grouped by author.
 * Returns [{ author, stories:[...], allSeen }] with your own group first.
 * With `authorId` only that person's group (the ring on their profile picture); [] when they have none you can see.
 */
export async function fetchStoryGroups(meId, authorId) {
  let query = supabase
    .from('stories')
    .select(`*, author:profiles!stories_author_id_fkey(${MINI})`)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: true });
  if (authorId) query = query.eq('author_id', authorId);
  const { data, error } = await query;
  if (error) throw error;
  if (!data.length) return [];

  const ids = data.map((s) => s.id);
  const [views, reacts] = await Promise.all([
    supabase.from('story_views').select('story_id').eq('viewer_id', meId).in('story_id', ids),
    withAmount((cols) => supabase.from('story_reactions').select(cols).eq('user_id', meId).in('story_id', ids)),
  ]);
  if (views.error) throw views.error;
  if (reacts.error) throw reacts.error;
  const seen = new Set(views.data.map((v) => v.story_id));
  const mine = {}; // story id -> { reaction: how many times I sent it }
  const rows = {}; // story id -> my reaction rows
  for (const r of reacts.data) { (mine[r.story_id] ||= {})[r.reaction] = r.amount ?? 1; (rows[r.story_id] ||= []).push(r); }

  const groups = new Map();
  for (const s of data) {
    const story = { ...s, seen: seen.has(s.id) || s.author_id === meId, myReactions: mine[s.id] || {}, myOrder: recency(rows[s.id] || []) };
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

/**
 * Make my reactions on a story `next` ({ reaction: times }), writing only what changed from `prev`.
 * `order` is the kinds oldest-sent first; it decides each kind's `tapped_at`.
 * Taking everything back (Undo) removes the rows.
 */
export async function saveStoryReactions(meId, storyId, next, prev = {}, order = []) {
  const table = () => supabase.from('story_reactions');
  if (!multi) {
    // one reaction per person
    const key = Object.keys(next).find((k) => next[k] > 0);
    const q = key
      ? table().upsert({ story_id: storyId, user_id: meId, reaction: key }, { onConflict: 'story_id,user_id' })
      : table().delete().eq('story_id', storyId).eq('user_id', meId);
    const { error } = await q;
    if (error) throw error;
    return;
  }
  const want = (k) => Math.min(MAX_STORY_REACTIONS, next[k] || 0);
  const changed = REACTIONS.filter((k) => want(k) !== (prev[k] || 0));
  const fewer = changed.filter((k) => want(k) < (prev[k] || 0));
  const more = changed.filter((k) => !fewer.includes(k)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  // Taking away first: the database never lets the total go past MAX_STORY_REACTIONS, not even for a moment.
  const t0 = Date.now();
  for (const key of [...fewer, ...more]) {
    const n = want(key);
    let q;
    if (!n) q = table().delete().eq('story_id', storyId).eq('user_id', meId).eq('reaction', key);
    else {
      const row = { story_id: storyId, user_id: meId, reaction: key, amount: n };
      if (ordered && more.includes(key)) row.tapped_at = new Date(t0 + more.indexOf(key)).toISOString(); // this one is the newest
      q = table().upsert(row, { onConflict: 'story_id,user_id,reaction' });
    }
    const { error } = await q;
    if (error) throw error;
  }
}

/**
 * When somebody else last viewed any of these (your own, still active) stories: an ISO time, or null when nobody has.
 * Used by the per-device fallback of myDayHasNewViews / markMyDaySeen.
 */
export async function fetchLatestStoryView(meId, storyIds) {
  if (!storyIds.length) return null;
  const { data, error } = await supabase.from('story_views').select('viewed_at').in('story_id', storyIds).neq('viewer_id', meId).order('viewed_at', { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0]?.viewed_at || null;
}

/*
 * The ring around your own My Day on Home: lit when you posted a story or somebody viewed it after you last opened it.
 * "Last opened" is kept on the server (supabase/myday-seen.sql), so all your devices agree: open your My Day on
 * your phone and the ring is gone on your computer too. Until that file has been run, each device remembers on
 * its own (localStorage); the first "function not found" switches to that for the rest of the session.
 */
let seenOnServer = true;
const noFunction = (e) => Boolean(e) && (['PGRST202', 'PGRST205', '42883', '42P01'].includes(e.code) || /could not find the function|schema cache/i.test(e.message || ''));
const seenKey = (uid) => `linka.myDayViewsSeen.${uid}`;
const readSeen = (uid) => { try { return localStorage.getItem(seenKey(uid)) || ''; } catch { return ''; } };
const saveSeen = (uid, at) => { try { localStorage.setItem(seenKey(uid), at); } catch { /* private mode: the ring just lights up again next time */ } };

/** The time of the newest of these stories (ISO), or null: a story I posted after I last opened my My Day lights the ring too. */
export const newestStoryAt = (stories) => (stories || []).reduce((a, s) => (!a || new Date(s.created_at) > new Date(a) ? s.created_at : a), null);
const later = (a, b) => (!a ? b : !b ? a : new Date(a) > new Date(b) ? a : b);

/**
 * Is there something new in my (active) My Day since I last opened it: a story I posted, or somebody who viewed it?
 * `storyIds` are my active stories, `newestAt` the time of the newest one (only used while the database update is missing).
 */
export async function myDayHasNewViews(meId, storyIds, newestAt = null) {
  if (!storyIds.length) return false;
  if (seenOnServer) {
    const { data, error } = await supabase.rpc('my_day_has_new_views');
    if (!error) return Boolean(data);
    if (!noFunction(error)) throw error;
    seenOnServer = false;
  }
  const latest = later(await fetchLatestStoryView(meId, storyIds), newestAt);
  const seen = readSeen(meId);
  return Boolean(latest) && (!seen || new Date(latest) > new Date(seen));
}

/** I opened my own My Day: my stories and every view so far count as seen. */
export async function markMyDaySeen(meId, storyIds, newestAt = null) {
  if (seenOnServer) {
    const { error } = await supabase.rpc('mark_my_day_seen');
    if (!error) return;
    if (!noFunction(error)) throw error;
    seenOnServer = false;
  }
  const at = later(await fetchLatestStoryView(meId, storyIds), newestAt);
  if (at) saveSeen(meId, at);
}

/** How many people viewed one of your stories. */
export async function fetchStoryStats(storyId) {
  const v = await supabase.from('story_views').select('viewer_id', { count: 'exact', head: true }).eq('story_id', storyId);
  return { views: v.count || 0 };
}

const solidKind = (list) => {
  if (!list?.length) return null;
  if (!multi) return list[0].reaction; // one reaction per person: that one is the whole reaction
  return list.length === 1 && list[0].amount >= MAX_STORY_REACTIONS ? list[0].reaction : null;
};

/**
 * Real viewers of one of your stories, with the reactions each left (if any).
 * `solid` is the kind to show as a small badge on their picture: only when ALL of their reactions are that one
 * kind (5 Love). A mix (4 Love + 1 Like) is not solid, so it gets no badge.
 */
export async function fetchStoryViewers(storyId) {
  const [v, r] = await Promise.all([
    supabase.from('story_views').select(`viewer_id, viewed_at, viewer:profiles!story_views_viewer_id_fkey(${MINI})`).eq('story_id', storyId).order('viewed_at', { ascending: false }),
    withAmount((cols) => supabase.from('story_reactions').select(cols).eq('story_id', storyId)),
  ]);
  if (v.error) throw v.error;
  if (r.error) throw r.error;
  const rows = {}; // viewer id -> their reaction rows
  for (const x of r.data || []) (rows[x.user_id] ||= []).push(x);
  const react = {}; // viewer id -> [{ reaction, amount }] (most sent first), at most MAX_STORY_REACTIONS in all
  for (const [who, list] of Object.entries(rows)) {
    let room = MAX_STORY_REACTIONS; // rows from before the limit existed: keep the newest ones that fit
    const keep = [];
    for (const k of recency(list).reverse()) {
      const amount = Math.min(room, list.find((x) => x.reaction === k).amount ?? 1);
      if (amount > 0) { keep.push({ reaction: k, amount }); room -= amount; }
    }
    react[who] = keep.sort((a, b) => b.amount - a.amount || REACTIONS.indexOf(a.reaction) - REACTIONS.indexOf(b.reaction));
  }
  return v.data.map((x) => ({ ...x, reactions: react[x.viewer_id] || [], solid: solidKind(react[x.viewer_id]) }));
}
