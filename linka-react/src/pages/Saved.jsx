import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import { EmptyState, Loading, ErrorBox } from '../components/EmptyState';
import { AvatarImg } from '../components/Avatar';
import { IconBookmark } from '../components/Icons';
import { fetchSavedPosts, setSaved } from '../services/posts';
import { timeAgo, friendlyError } from '../lib/format';

export default function Saved() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('all');
  const load = useCallback(async () => { try { setPosts(await fetchSavedPosts(user.id)); setError(null); } catch (e) { setError(e); } }, [user.id]);
  useEffect(() => { load(); }, [load]);

  const remove = async (p) => {
    try { await setSaved(user.id, p.id, false); setPosts((l) => l.filter((x) => x.id !== p.id)); toast('Removed from saved'); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  const shown = (posts || []).filter((p) => tab === 'all' || (tab === 'photos' ? p.images?.length : !p.images?.length));

  return (
    <SectionLayout>
      <PageHead title="Saved" subtitle="Posts and photos you kept for later" />
      <div className="fb-tabs">
        {[['all', 'All'], ['posts', 'Text posts'], ['photos', 'Photos']].map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {error && <ErrorBox error={error} onRetry={load} />}
      {!posts && !error && <Loading />}
      {posts && !shown.length && (
        <section className="fb-card fb-empty">
          <div className="fb-bigic"><span className="fb-ic blue lg"><IconBookmark /></span></div>
          <h3>{posts.length ? 'Nothing in this category' : 'Nothing saved yet'}</h3>
          <p>Use the bookmark on any post to keep it here for later.</p>
        </section>
      )}
      {shown.length > 0 && (
        <section className="fb-card">
          {shown.map((p) => (
            <div className="fb-saved" key={p.id}>
              {p.images?.[0] ? <img src={p.images[0]} alt="" /> : <AvatarImg profile={p.author} />}
              <div className="g">
                <b><Link to={`/post/${p.id}`} style={{ color: 'inherit' }}>{p.author?.full_name}’s post</Link></b>
                <small>{timeAgo(p.created_at)}{p.images?.length ? ' · Photo' : ''}</small>
                <p>{(p.body || '').slice(0, 140)}</p>
              </div>
              <button type="button" className="fb-btn sec" onClick={() => remove(p)}>Remove</button>
            </div>
          ))}
        </section>
      )}
    </SectionLayout>
  );
}
