import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AvatarImg } from './Avatar';
import { connectionCount } from '../services/profiles';
import { trendingHashtags } from '../services/posts';
import { suggestedPeople, sendRequest } from '../services/connections';
import { supabase } from '../lib/supabase';
import { friendlyError, plural } from '../lib/format';

export default function HomeSidebarRight({ postsVersion }) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [connections, setConnections] = useState(null);
  const [posts, setPosts] = useState(null);
  const [trends, setTrends] = useState(null);
  const [people, setPeople] = useState(null);
  const [sent, setSent] = useState({});

  useEffect(() => { connectionCount(user.id).then(setConnections).catch(() => setConnections(0)); }, [user.id]);
  useEffect(() => {
    supabase.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', user.id).then(({ count }) => setPosts(count || 0));
  }, [user.id, postsVersion]);
  useEffect(() => { trendingHashtags(3).then(setTrends).catch(() => setTrends([])); }, [postsVersion]);
  useEffect(() => { suggestedPeople(3).then(setPeople).catch(() => setPeople([])); }, []);

  const connect = async (p) => {
    try { await sendRequest(user.id, p.id); setSent((s) => ({ ...s, [p.id]: true })); toast(`Request sent to ${p.full_name.split(' ')[0]}`); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };

  return (
    <aside className="sidebar-right">
      <div className="right-card profile-card">
        <div className="cover" style={profile?.cover_url ? { backgroundImage: `url("${profile.cover_url}")` } : undefined} />
        <div className="right-profile-avatar"><AvatarImg profile={profile} /></div>
        <div className="right-profile-info">
          <strong>{profile?.full_name}</strong>
          <span>@{profile?.username}</span>
        </div>
        <div className="profile-numbers">
          <div><strong>{connections ?? '–'}</strong><span>Connections</span></div>
          <div><strong>{posts ?? '–'}</strong><span>Posts</span></div>
        </div>
        <button type="button" className="view-profile" onClick={() => navigate('/profile')}>View Profile</button>
      </div>

      <div className="right-card trending-card">
        <div className="right-card-header"><strong>What's happening</strong></div>
        {trends && !trends.length && <p className="lk-muted" style={{ padding: '4px 4px 12px', margin: 0, fontSize: 13 }}>No trending topics yet. Use a #hashtag in a post to start one.</p>}
        {trends?.map((t) => (
          <Link key={t.tag} className="trend lk-link-reset" to={`/explore?q=${encodeURIComponent(`#${t.tag}`)}`} style={{ display: 'block' }}>
            <span className="trend-category">TRENDING</span>
            <strong>#{t.tag}</strong>
            <small>{plural(Number(t.post_count), 'post')}</small>
          </Link>
        ))}
        {trends?.length > 0 && <button type="button" className="show-more" onClick={() => navigate('/explore')}>Show more</button>}
      </div>

      <div className="right-card suggestions-card">
        <div className="right-card-header">
          <strong>People you may know</strong>
          {people?.length > 0 && <button type="button" onClick={() => navigate('/connections')}>See all</button>}
        </div>
        {people && !people.length && <p className="lk-muted" style={{ padding: '4px 4px 12px', margin: 0, fontSize: 13 }}>No suggestions yet. They appear as more people join LINKA.</p>}
        {people?.map((p) => (
          <div className="suggestion" key={p.id}>
            <Link className="suggestion-avatar" to={`/u/${p.username}`}><AvatarImg profile={p} /></Link>
            <div className="suggestion-info">
              <strong>{p.full_name}</strong>
              <span>{p.mutual > 0 ? `${plural(p.mutual, 'mutual connection')}` : `@${p.username}`}</span>
            </div>
            <button type="button" className="connect-btn" disabled={sent[p.id]} aria-label={`Connect with ${p.full_name}`} onClick={() => connect(p)}>
              {sent[p.id] ? '✓' : '+'}
            </button>
          </div>
        ))}
      </div>

      <div className="right-footer">
        <Link to="/privacy" className="lk-link-reset">Privacy</Link>
        <Link to="/help" className="lk-link-reset">Help</Link>
      </div>
    </aside>
  );
}
