import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCounts } from '../context/CountsContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import { AvatarImg } from '../components/Avatar';
import { Loading, ErrorBox } from '../components/EmptyState';
import { fetchNotifications, markRead, markAllRead, removeNotification, subscribeNotifications } from '../services/notifications';
import { acceptRequest, relationWith } from '../services/connections';
import { timeAgoLong, friendlyError } from '../lib/format';
import { REACTION_LABELS } from '../services/reactions';

const TYPE_TABS = {
  all: () => true,
  mentions: (n) => n.type === 'mention' || n.type === 'comment' || n.type === 'share',
  connections: (n) => n.type === 'connection_request' || n.type === 'connection_accepted',
  system: (n) => n.type === 'system',
};

function describe(n) {
  const quote = n.snippet ? `“${n.snippet.length > 80 ? `${n.snippet.slice(0, 80)}…` : n.snippet}”` : '';
  switch (n.type) {
    case 'like': return ['reacted to your post', quote ? `Liked your post ${quote}` : 'Liked your post.'];
    case 'comment': return ['commented on your post', quote];
    case 'mention': return ['mentioned you', quote];
    case 'share': return ['shared your post', quote ? `Shared your post: ${quote}` : 'Shared your post to their profile.'];
    case 'connection_request': return ['sent you a connection request', 'You have a new connection request waiting for you.'];
    case 'connection_accepted': return ['accepted your connection request', 'You are now connected.'];
    case 'story_reaction': return ['reacted to your story', ''];
    case 'comment_reaction': {
      // the snippet is "<reaction>|<start of your comment>"
      const [key, ...rest] = (n.snippet || '').split('|');
      const text = rest.join('|');
      const label = REACTION_LABELS[key] || 'Liked';
      return ['reacted to your comment', text ? `${label}: “${text.length > 80 ? `${text.slice(0, 80)}…` : text}”` : label];
    }
    default: return ['', n.snippet || ''];
  }
}

export default function Notifications() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { refresh } = useCounts();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('all');
  const [accepted, setAccepted] = useState({});


  const load = useCallback(async () => {
    try { setItems(await fetchNotifications(user.id)); setError(null); } catch (e) { setError(e); }
  }, [user.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribeNotifications(user.id, () => { load(); refresh(); }), [user.id, load, refresh]);

  const read = async (n) => {
    if (n.read_at) return;
    setItems((l) => l.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
    try { await markRead(n.id); refresh(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const open = (n) => {
    read(n);
    if (n.post_id) navigate(`/post/${n.post_id}`);
    else if (n.type.startsWith('connection') && n.actor) navigate(`/u/${n.actor.username}`);
    else if (n.type === 'story_reaction') navigate('/');
  };

  const all = async () => {
    try { await markAllRead(user.id); setItems((l) => l.map((x) => ({ ...x, read_at: x.read_at || new Date().toISOString() }))); refresh(); toast('All notifications marked as read'); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };

  const accept = async (n) => {
    try {
      const rel = await relationWith(user.id, n.actor_id);
      if (rel.state === 'pending_in') await acceptRequest(rel.id);
      setAccepted((a) => ({ ...a, [n.id]: true }));
      read(n); toast(`You and ${n.actor.full_name} are now connected`); refresh();
    } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const remove = async (n) => {
    try { await removeNotification(n.id); setItems((l) => l.filter((x) => x.id !== n.id)); refresh(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const shown = (items || []).filter(TYPE_TABS[tab]);

  return (
    <SectionLayout base="notifications">
      <PageHead title="Notifications">
        <button id="markAll" className="fb-btn sec" type="button" onClick={all} disabled={!items?.some((n) => !n.read_at)}>Mark all as read</button>
      </PageHead>

      <section className="fb-card fb-npanel">
        <div className="filter-bar fb-tabs">
          {[['all', 'All'], ['mentions', 'Mentions'], ['connections', 'Connections'], ['system', 'System']].map(([k, label]) => (
            <button key={k} type="button" className={`filter${tab === k ? ' active' : ''}`} data-filter={k} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>

        {error && <ErrorBox error={error} onRetry={load} />}
        {!items && !error && <Loading />}

        <div id="notificationList">
          {shown.map((n) => {
            const [what, detail] = describe(n);
            const pending = n.type === 'connection_request' && !accepted[n.id];
            return (
              <article key={n.id} className={`notification${n.read_at ? '' : ' unread'}`} data-type={n.type}
                onClick={(e) => { if (!e.target.closest('button')) open(n); }} style={{ cursor: 'pointer' }}>
                <div className="notif-avatar">{n.actor ? <AvatarImg profile={n.actor} /> : <span className="fb-sysic">✓</span>}</div>
                <div className="notif-copy">
                  <strong>{n.actor && <b>{n.actor.full_name}</b>} {what}</strong>
                  {detail && <span>{detail}</span>}
                  <time dateTime={n.created_at}>{timeAgoLong(n.created_at)}</time>
                </div>
                {pending ? (
                  <button type="button" className="accept fb-btn pri" onClick={() => accept(n)}>Accept</button>
                ) : (
                  <button type="button" className="more" aria-label="Dismiss notification" title="Dismiss" onClick={() => remove(n)}>•••</button>
                )}
                <i className="fb-dot" style={n.read_at ? { display: 'none' } : undefined} />
              </article>
            );
          })}
        </div>

        {items && !shown.length && (
          <div className="empty" id="empty" style={{ display: 'block' }}>
            {tab === 'all' ? 'No notifications yet. Likes, comments, mentions and connection requests will show up here.' : 'No notifications in this category.'}
          </div>
        )}
      </section>
    </SectionLayout>
  );
}
