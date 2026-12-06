/**
 * Recent searches: kept in this browser only, one list per account.
 * Shared by the top-bar search box (computer) and the full-screen search page (phone).
 * An entry is either a person  { t: 'person', id, username, full_name, avatar_url }
 * or a typed search            { t: 'q', q }.
 */
export const RECENT_MAX = 20;

const recentKey = (uid) => `linka.recentSearches.${uid}`;
const valid = (r) =>
  r && ((r.t === 'person' && typeof r.id === 'string' && typeof r.username === 'string' && typeof r.full_name === 'string')
    || (r.t === 'q' && typeof r.q === 'string' && r.q.trim()));

export const sameRecent = (a, b) => a.t === b.t && (a.t === 'person' ? a.id === b.id : a.q.toLowerCase() === b.q.toLowerCase());

export function loadRecent(uid) {
  try {
    const list = JSON.parse(localStorage.getItem(recentKey(uid)) || '[]');
    return Array.isArray(list) ? list.filter(valid).slice(0, RECENT_MAX) : [];
  } catch { return []; }
}

export function saveRecent(uid, list) {
  try { localStorage.setItem(recentKey(uid), JSON.stringify(list)); } catch { /* private mode: just do not remember */ }
}

/** The list with `entry` moved to the front. */
export const withRecent = (list, entry) => [entry, ...list.filter((r) => !sameRecent(r, entry))].slice(0, RECENT_MAX);
/** The list without `entry`. */
export const withoutRecent = (list, entry) => list.filter((r) => !sameRecent(r, entry));

export const personEntry = (p) => ({ t: 'person', id: p.id, username: p.username, full_name: p.full_name, avatar_url: p.avatar_url || null });
