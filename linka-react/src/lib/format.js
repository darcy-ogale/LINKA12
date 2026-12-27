/* Time + text helpers (display only). */

export function timeAgo(ts) {
  const t = new Date(ts).getTime();
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: d > 330 ? 'numeric' : undefined });
}

/** Messenger-style "Active 20m ago" from when someone last had LINKA open ("Last active Dec 8" after a week); '' when unknown. */
export function activeAgo(ts) {
  if (!ts) return '';
  const m = Math.max(1, Math.floor((Date.now() - new Date(ts).getTime()) / 60000));
  if (m < 60) return `Active ${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `Active ${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `Active ${d}d ago`;
  return `Last active ${new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric', year: d > 330 ? 'numeric' : undefined })}`;
}

/** Minutes since someone was last active while that is under an hour (1 to 59), otherwise 0: the green "40m" badge on a profile picture. */
export function activeMins(ts) {
  if (!ts) return 0;
  const m = Math.max(1, Math.floor((Date.now() - new Date(ts).getTime()) / 60000));
  return m < 60 ? m : 0;
}

/** Notification-style: "8 min ago", "1 hr ago", "Yesterday" */
export function timeAgoLong(ts) {
  const t = new Date(ts).getTime();
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayDiff = (ts) => Math.round((startOfDay(Date.now()) - startOfDay(ts)) / 86400000);

export const formatClock = (ts) =>
  new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Conversation list: 10:42 AM / Yesterday / Monday / Sep 3 */
export function formatListTime(ts) {
  const diff = dayDiff(ts);
  if (diff <= 0) return formatClock(ts);
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return new Date(ts).toLocaleDateString([], { weekday: 'long' });
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** Divider inside a chat: Today / Yesterday / Monday, Sep 3 */
export function formatDayLabel(ts) {
  const diff = dayDiff(ts);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Date(ts).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** A count the short way, like Facebook: 8, 950, 1.2K, 12K, 3.4M. */
export function countShort(n) {
  const v = Math.max(0, Number(n) || 0);
  const cut = (x, unit) => `${x < 10 ? Math.floor(x * 10) / 10 : Math.floor(x)}`.replace(/\.0$/, '') + unit;
  if (v < 1000) return String(v);
  if (v < 1e6) return cut(v / 1e3, 'K');
  return cut(v / 1e6, 'M');
}

export const firstName = (p) => (p?.full_name || p?.username || '').split(' ')[0];

/** Split text into [{t:'text'|'tag'|'mention', v}] so React can render links safely. */
export function tokenize(text = '') {
  const out = [];
  const re = /(#[A-Za-z0-9_]{2,50})|(@[a-z0-9_]{3,30})/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) });
    out.push({ t: m[1] ? 'tag' : 'mention', v: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: 'text', v: text.slice(last) });
  return out;
}

export function friendlyError(err) {
  const msg = (err && (err.message || err.error_description)) || String(err || '');
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'Network problem. Check your connection and try again.';
  // "permission denied for table ...": the database lost the permissions of a feature (running schema.sql on its own does that).
  // That is a setup problem, not something the person did wrong, and one file puts it right.
  if (/permission denied for (table|relation|function) /i.test(msg)) return 'Part of LINKA\'s database setup is missing. Run supabase/all.sql in the Supabase SQL Editor, then reload.';
  if (/row-level security|permission denied/i.test(msg)) return 'You are not allowed to do that.';
  if (/duplicate key|already exists/i.test(msg)) return 'That already exists.';
  return msg || 'Something went wrong. Please try again.';
}
