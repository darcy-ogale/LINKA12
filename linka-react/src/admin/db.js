import { createClient } from '@supabase/supabase-js';
import verifiedImg from '../assets/badge/Verified.png';
import founderImg from '../assets/badge/Fbadge.png';
import coFounderImg from '../assets/badge/Cbadge.png';
import alphaImg from '../assets/badge/badge.png';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * The control panel's own Supabase client. It keeps its sign-in under a different storage key than the app, so the
 * panel and LINKA are signed in separately: an admin account here, your own account (or nobody) in the app.
 * Only the publishable (anon) key is used. What an admin may do is decided by the database (supabase/admin.sql):
 * every admin_* function refuses anyone who is not in private.admins.
 */
export const adminDb = createClient(url, key, {
  auth: { storageKey: 'linka-admin-session', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

const call = async (fn, args) => {
  const { data, error } = await adminDb.rpc(fn, args);
  if (error) throw error;
  return data;
};

export const PAGE = 50;

export const api = {
  isAdmin: () => call('is_admin'),
  overview: () => call('admin_overview'),
  users: (q, filter, offset = 0) => call('admin_users', { _q: q, _filter: filter, _limit: PAGE, _offset: offset }),
  user: (id) => call('admin_user', { _id: id }),
  setBadges: (id, badges) => call('admin_set_badges', { _id: id, _badges: badges }),
  setUsername: (id, username) => call('admin_set_username', { _id: id, _username: username }),
  deactivate: (id, reason) => call('admin_deactivate', { _id: id, _reason: reason }),
  reactivate: (id) => call('admin_reactivate', { _id: id }),
  addViolation: (id, category, severity, note) => call('admin_add_violation', { _id: id, _category: category, _severity: severity, _note: note }),
  resolveViolation: (vid, resolution) => call('admin_resolve_violation', { _vid: vid, _resolution: resolution }),
  violations: (status, user = null, offset = 0) => call('admin_violations', { _status: status, _user: user, _limit: PAGE, _offset: offset }),
  activity: (user = null, actions = null, before = null) => call('admin_activity', { _user: user, _actions: actions, _before: before, _limit: PAGE }),
  conversations: (id) => call('admin_conversations', { _id: id }),
  messages: (conversation, reason, before = null) => call('admin_messages', { _conversation: conversation, _reason: reason, _before: before, _limit: 200 }),
  posts: (id, before = null) => call('admin_posts', { _id: id, _before: before, _limit: 30 }),
  deletePost: (post, reason) => call('admin_delete_post', { _post: post, _reason: reason }),
  actions: (user = null, before = null) => call('admin_actions', { _user: user, _before: before, _limit: PAGE }),
};

export function adminError(e) {
  const m = e?.message || '';
  if (e?.code === 'PGRST202' || /could not find the function/i.test(m)) {
    return 'The control panel is not set up in the database yet. Run supabase/admin.sql in the Supabase SQL editor.';
  }
  if (e?.code === '42501') return 'Only admins can do this.';
  if (/failed to fetch|network/i.test(m)) return 'Network problem. Check your connection and try again.';
  if (/invalid login credentials/i.test(m)) return 'Incorrect email or password.';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Please wait a minute and try again.';
  return m || 'Something went wrong. Please try again.';
}

/* ---------- labels ---------- */

export const BADGES = [
  { key: 'verified', label: 'Verified', img: verifiedImg, text: 'A real, confirmed person or organisation' },
  // Founder and Co-Founder: one person each (the database refuses a second one); Alpha Tester: 5 people at most
  { key: 'founder', label: 'Founder', img: founderImg, text: 'The person who started LINKA', onePerson: true },
  { key: 'co_founder', label: 'Co-Founder', img: coFounderImg, text: 'Started LINKA with the Founder', onePerson: true },
  { key: 'alpha_tester', label: 'Alpha Tester', img: alphaImg, text: 'Helped test LINKA early', limited: true },
];

export const CATEGORIES = {
  spam: 'Spam',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech',
  nudity: 'Nudity or sexual content',
  violence: 'Violence or threats',
  scam: 'Scam or fraud',
  impersonation: 'Fake account or impersonation',
  other: 'Other',
};

export const SEVERITY = { low: 'Low', medium: 'Medium', high: 'High' };

// What a user did. `to` is the word before the other person, when there is one.
export const ACTIVITY = {
  signed_in: { label: 'Signed in' },
  joined: { label: 'Joined LINKA' },
  post_created: { label: 'Posted' },
  post_shared: { label: 'Shared a post', to: 'by' },
  post_edited: { label: 'Edited a post' },
  post_deleted: { label: 'Deleted a post' },
  commented: { label: 'Commented on a post', to: 'by' },
  comment_deleted: { label: 'Deleted a comment' },
  liked_post: { label: 'Liked a post', to: 'by' },
  my_day_added: { label: 'Added to My Day' },
  my_day_reacted: { label: 'Reacted to the My Day of', to: '' },
  message_sent: { label: 'Sent a message', to: 'to' },
  message_unsent: { label: 'Unsent a message', to: 'to' },
  call_started: { label: 'Started a call', to: 'with' },
  connection_requested: { label: 'Sent a connection request', to: 'to' },
  connection_accepted: { label: 'Accepted a connection request', to: 'from' },
  connection_removed: { label: 'Removed the connection with', to: '' },
  request_canceled: { label: 'Canceled a connection request', to: 'to' },
  request_declined: { label: 'Declined a connection request', to: 'from' },
  blocked_user: { label: 'Blocked', to: '' },
  unblocked_user: { label: 'Unblocked', to: '' },
  profile_updated: { label: 'Changed their profile' },
  joined_community: { label: 'Joined a community' },
  left_community: { label: 'Left a community' },
};

export const ACTIVITY_GROUPS = [
  { key: 'all', label: 'Everything', actions: null },
  { key: 'signin', label: 'Sign-ins', actions: ['signed_in', 'joined'] },
  { key: 'posts', label: 'Posts', actions: ['post_created', 'post_shared', 'post_edited', 'post_deleted'] },
  { key: 'comments', label: 'Comments and likes', actions: ['commented', 'comment_deleted', 'liked_post'] },
  { key: 'messages', label: 'Messages and calls', actions: ['message_sent', 'message_unsent', 'call_started'] },
  { key: 'myday', label: 'My Day', actions: ['my_day_added', 'my_day_reacted'] },
  { key: 'people', label: 'Connections and blocks', actions: ['connection_requested', 'connection_accepted', 'connection_removed', 'request_canceled', 'request_declined', 'blocked_user', 'unblocked_user'] },
  { key: 'profile', label: 'Profile and communities', actions: ['profile_updated', 'joined_community', 'left_community'] },
];

// What an admin did, followed by the person it was about.
export const ADMIN_ACTIONS = {
  badges_changed: 'Changed the badges of',
  username_changed: 'Changed the username of',
  deactivated: 'Deactivated',
  reactivated: 'Reactivated',
  violation_added: 'Recorded a violation for',
  violation_resolved: 'Resolved a violation of',
  viewed_chats: 'Looked at the chat list of',
  read_messages: 'Opened a chat of',
  post_removed: 'Removed a post by',
};
