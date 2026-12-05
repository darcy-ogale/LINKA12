import { supabase } from '../lib/supabase';
import { updateProfile, uploadAvatar, uploadCover } from './profiles';
import { removeByUrls } from './storage';

/**
 * Photos of a profile, like Facebook's Photos tab.
 * Every photo is one item: { id, kind: 'avatar' | 'cover' | 'post', url, date, current, historyId, postId }
 *   avatar / cover  profile pictures and cover photos, kept in `profile_photos` (supabase/photos.sql)
 *   post            pictures from the person's posts (what the viewer is allowed to see)
 */

/** True when the error means "supabase/photos.sql has not been run yet". */
export const photosMissing = (e) =>
  Boolean(e) && (e.code === 'PGRST205' || e.code === '42P01' || /profile_photos/.test(e.message || ''));

const COLUMN = { avatar: 'avatar_url', cover: 'cover_url' };
const time = (it) => (it.date ? Date.parse(it.date) : Infinity); // a photo with no date is the current one: newest

/** Remember a profile / cover photo in the album. Resolves false when the album table is not set up yet. */
export async function recordProfilePhoto(userId, kind, url) {
  if (!url) return true;
  const { error } = await supabase.from('profile_photos').insert({ user_id: userId, kind, url });
  if (!error || error.code === '23505') return true; // already in the album
  if (photosMissing(error)) return false;
  throw error;
}

/**
 * Call once the profile points at `newUrl`. Keeps both the old and the new photo in the album.
 * Resolves true when `oldUrl` is safely in the album, i.e. its file must NOT be deleted.
 */
export async function archiveProfilePhoto(userId, kind, oldUrl, newUrl) {
  const keptOld = await recordProfilePhoto(userId, kind, oldUrl).catch(() => false);
  await recordProfilePhoto(userId, kind, newUrl).catch(() => false);
  return keptOld;
}

/** Upload a new profile picture / cover, keep the previous one in the album and return the updated profile. */
export async function changeProfilePhoto(profile, kind, file) {
  const col = COLUMN[kind];
  const old = profile[col];
  const url = await (kind === 'avatar' ? uploadAvatar : uploadCover)(profile.id, file);
  const updated = await updateProfile(profile.id, { [col]: url });
  const kept = await archiveProfilePhoto(profile.id, kind, old, url);
  if (old && !kept) removeByUrls([old]); // no album yet (photos.sql not run): free the space like before
  return updated;
}

/** Make an earlier profile picture / cover the current one again. The photo it replaces stays in the album. */
export async function setCurrentPhoto(profile, kind, url) {
  const col = COLUMN[kind];
  const old = profile[col];
  if (old && old !== url) await recordProfilePhoto(profile.id, kind, old).catch(() => false);
  return updateProfile(profile.id, { [col]: url });
}

/** Delete an old profile picture / cover from the album and from storage. The current one can not be deleted. */
export async function deleteProfilePhoto(item) {
  if (!item.historyId || item.current) throw new Error('This photo can not be deleted.');
  const { error } = await supabase.from('profile_photos').delete().eq('id', item.historyId);
  if (error) throw error;
  removeByUrls([item.url]);
}

/** The current profile picture and cover as items (used when the album can not be loaded). */
export function currentPhotos(profile) {
  return ['avatar', 'cover']
    .filter((kind) => profile[COLUMN[kind]])
    .map((kind) => ({ id: `current-${kind}`, historyId: null, kind, url: profile[COLUMN[kind]], date: null, current: true }));
}

/** Everything to show on the Photos tab. `historyOk` is false when supabase/photos.sql has not been run. */
export async function fetchProfilePhotos(profile) {
  const [hist, posts] = await Promise.all([
    supabase.from('profile_photos').select('id, kind, url, created_at').eq('user_id', profile.id).order('created_at', { ascending: false }).limit(300),
    supabase.from('posts').select('id, images, created_at').eq('author_id', profile.id).neq('images', '{}').order('created_at', { ascending: false }).limit(200),
  ]);
  if (posts.error) throw posts.error;
  let historyOk = true;
  let rows = [];
  if (hist.error) {
    if (!photosMissing(hist.error)) throw hist.error;
    historyOk = false;
  } else rows = hist.data || [];

  const items = [];
  const seen = new Set();
  const add = (it) => { if (it.url && !seen.has(it.url)) { seen.add(it.url); items.push(it); } };

  for (const r of rows) {
    add({ id: r.id, historyId: r.id, kind: r.kind, url: r.url, date: r.created_at, current: r.url === profile[COLUMN[r.kind]] });
  }
  // the current picture / cover may predate the album: still show it
  currentPhotos(profile).forEach(add);
  for (const p of posts.data || []) {
    (p.images || []).forEach((url, i) => add({ id: `${p.id}:${i}`, kind: 'post', url, date: p.created_at, postId: p.id, current: false }));
  }
  items.sort((a, b) => time(b) - time(a));
  return { items, historyOk };
}

/** Albums for the "Albums" view: only the ones that have photos. */
export function albumsOf(items) {
  const defs = [
    { key: 'avatar', title: 'Profile pictures' },
    { key: 'cover', title: 'Cover photos' },
    { key: 'post', title: 'Post photos' },
  ];
  return defs
    .map((d) => ({ ...d, items: items.filter((x) => x.kind === d.key) }))
    .filter((a) => a.items.length);
}
