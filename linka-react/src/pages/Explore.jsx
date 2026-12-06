import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import PersonCard from '../components/PersonCard';
import PostCard from '../components/PostCard';
import { EmptyState, Loading, ErrorBox } from '../components/EmptyState';
import { IconPalette, IconGamepad, IconMusic, IconPeople } from '../components/Icons';
import { trendingHashtags, fetchPosts } from '../services/posts';
import { searchPeople } from '../services/profiles';
import { suggestedPeople, sendRequest, acceptRequest, fetchMyConnections, listBlocked } from '../services/connections';
import { fetchCommunities } from '../services/communities';
import { friendlyError, plural } from '../lib/format';

const COMM_ICON = { 'creative-hub': IconPalette, gaming: IconGamepad, music: IconMusic };

export default function Explore() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const [tab, setTab] = useState('all');
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState({});
  const [rels, setRels] = useState({}); // person id -> { state: 'connected' | 'pending_in' | 'pending_out', id }
  const navigate = useNavigate();


  const load = useCallback(async () => {
    setState(null); setError(null);
    try {
      if (q) {
        const [people, posts, blocked, mine] = await Promise.all([
          searchPeople(q, user.id), fetchPosts(user.id, { search: q }),
          listBlocked(user.id).then((rows) => new Set(rows.map((r) => r.blocked_id))).catch(() => new Set()),
          fetchMyConnections(user.id).catch(() => null), // who I am already connected with (or have a request with)
        ]);
        const map = {};
        for (const r of mine?.accepted || []) if (r.other) map[r.other.id] = { state: 'connected', id: r.id };
        for (const r of mine?.incoming || []) if (r.other) map[r.other.id] = { state: 'pending_in', id: r.id };
        for (const r of mine?.outgoing || []) if (r.other) map[r.other.id] = { state: 'pending_out', id: r.id };
        setRels(map);
        setState({ search: true, people: people.filter((p) => !blocked.has(p.id)), posts });
      } else {
        const [tags, people, communities] = await Promise.all([trendingHashtags(8), suggestedPeople(12), fetchCommunities()]);
        setState({ search: false, tags, people, communities });
      }
    } catch (e) { setError(e); }
  }, [q, user.id]);
  useEffect(() => { load(); }, [load]);

  const connect = async (p) => {
    try { await sendRequest(user.id, p.id); setSent((s) => ({ ...s, [p.id]: true })); toast(`Request sent to ${p.full_name.split(' ')[0]}`); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  const accept = async (p) => {
    try { await acceptRequest(rels[p.id].id); setRels((m) => ({ ...m, [p.id]: { state: 'connected', id: m[p.id].id } })); toast(`You and ${p.full_name} are now connected`); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  // the button follows the real relationship: already connected -> Message, they asked me -> Accept, I asked -> Request sent
  const btn = (p) => {
    const rel = rels[p.id]?.state;
    if (rel === 'connected') return <button type="button" className="fb-btn pri" onClick={() => navigate(`/messages?with=${p.id}`)}>Message</button>;
    if (rel === 'pending_in') return <button type="button" className="fb-btn pri" onClick={() => accept(p)}>Accept request</button>;
    const asked = rel === 'pending_out' || sent[p.id];
    return <button type="button" className="fb-btn pri" disabled={asked} onClick={() => connect(p)}>{asked ? 'Request sent' : 'Connect'}</button>;
  };
  const show = (k) => tab === 'all' || tab === k;

  return (
    <SectionLayout>
      <PageHead title={q ? 'Search results' : 'Explore'} subtitle={q ? `Results for “${q}”` : 'Find people, topics and communities on LINKA'}>
        {q && <button type="button" className="fb-btn sec" onClick={() => setParams({})}>Clear search</button>}
      </PageHead>
      {error && <ErrorBox error={error} onRetry={load} />}
      {!state && !error && <Loading />}

      {state?.search && (
        <>
          <section className="fb-card">
            <h2>People</h2>
            {!state.people.length && <EmptyState title="No people found">Try a different name or @username.</EmptyState>}
            {state.people.length > 0 && <div className="fb-grid">{state.people.map((p) => <PersonCard key={p.id} person={p} note={`@${p.username}`} action={btn(p)} />)}</div>}
          </section>
          <section className="fb-card" style={{ padding: 0, background: 'transparent', boxShadow: 'none' }}>
            <h2 style={{ padding: '0 4px 8px' }}>Posts</h2>
            {!state.posts.length && <div className="fb-card"><EmptyState title="No posts found">No posts you can see match “{q}”.</EmptyState></div>}
            {state.posts.map((p) => <PostCard key={p.id} post={p} variant="fb" onDeleted={() => load()} />)}
          </section>
        </>
      )}

      {state && !state.search && (
        <>
          <div className="fb-tabs">
            {[['all', 'For you'], ['trend', 'Trending'], ['ppl', 'People'], ['com', 'Communities']].map(([k, l]) => (
              <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          {show('trend') && (
            <section className="fb-card">
              <h2>Trending now</h2>
              {!state.tags.length && <EmptyState title="Nothing is trending yet">Hashtags used in recent public posts will appear here.</EmptyState>}
              {state.tags.map((t, i) => (
                <Link key={t.tag} className="fb-line" to={`/explore?q=${encodeURIComponent(`#${t.tag}`)}`}>
                  <span className="fb-n">{i + 1}</span>
                  <div><b>#{t.tag}</b><small>{plural(Number(t.uses), 'post')}</small></div>
                </Link>
              ))}
            </section>
          )}
          {show('ppl') && (
            <section className="fb-card">
              <h2>People you may like</h2>
              {!state.people.length && <EmptyState title="No suggestions right now">As more people join LINKA, you will see them here.</EmptyState>}
              {state.people.length > 0 && <div className="fb-grid">{state.people.map((p) => <PersonCard key={p.id} person={p} note={p.mutual > 0 ? plural(p.mutual, 'mutual connection') : `@${p.username}`} action={btn(p)} />)}</div>}
            </section>
          )}
          {show('com') && (
            <section className="fb-card">
              <h2>Communities for you</h2>
              {!state.communities.length && <EmptyState title="No communities yet" />}
              {state.communities.map((c) => {
                const Ic = COMM_ICON[c.slug] || IconPeople;
                return (
                  <Link key={c.slug} className="fb-row" to={`/communities/${c.slug}`}>
                    <span className="fb-ic blue"><Ic /></span>
                    <div className="g"><b>{c.name}</b><small>{c.description} · {plural(c.members, 'member')}</small></div>
                    <span className="fb-btn sec">View</span>
                  </Link>
                );
              })}
            </section>
          )}
        </>
      )}
    </SectionLayout>
  );
}
