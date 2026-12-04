import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import Feed from '../components/Feed';
import PostComposer from '../components/PostComposer';
import { AvatarImg } from '../components/Avatar';
import { EmptyState, Loading, ErrorBox } from '../components/EmptyState';
import { fetchCommunity, setMembership } from '../services/communities';
import { friendlyError, plural } from '../lib/format';

const COVER = { 'creative-hub': 'cr', gaming: 'gm', music: 'ms' };

export default function Community() {
  const { slug } = useParams();
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [c, setC] = useState(undefined);
  const [error, setError] = useState(null);
  const [composer, setComposer] = useState(false);
  const [fresh, setFresh] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setC((await fetchCommunity(slug, user.id)) || null); setError(null); } catch (e) { setError(e); setC(null); }
  }, [slug, user.id]);
  useEffect(() => { setC(undefined); load(); }, [load]);

  const toggle = async () => {
    setBusy(true);
    try { await setMembership(slug, user.id, !c.joined); toast(c.joined ? `You left ${c.name}` : `Welcome to ${c.name}`); await load(); }
    catch (e) { toast(friendlyError(e), 'error'); }
    setBusy(false);
  };

  return (
    <SectionLayout>
      {c === undefined && <Loading />}
      {error && <ErrorBox error={error} onRetry={load} />}
      {c === null && !error && <section className="fb-card"><EmptyState title="Community not found" /></section>}
      {c && (
        <>
          <PageHead title={c.name} subtitle={c.description}>
            <button type="button" className={`fb-btn ${c.joined ? 'sec' : 'pri'} fb-join`} disabled={busy} onClick={toggle}>{c.joined ? 'Joined' : 'Join'}</button>
          </PageHead>
          <section className="fb-card fb-hero">
            <div className={`fb-cover ${COVER[slug] || 'cr'}`} />
            <div className="fb-hbody"><div><b>{c.name}</b><small>{plural(c.members, 'member')} · Public community</small></div></div>
          </section>
          {c.joined ? (
            <section className="fb-card fb-composer">
              <div className="fb-crow"><AvatarImg profile={profile} /><button type="button" className="fb-input" onClick={() => setComposer(true)}>Write something to the community…</button></div>
            </section>
          ) : (
            <section className="fb-card"><p className="fb-sec-note" style={{ margin: 0 }}>Join this community to post in it. Anyone can read what is shared here.</p></section>
          )}
          <Feed options={{ community: slug }} variant="fb" prepend={fresh}
            empty={<section className="fb-card"><EmptyState title="No posts yet">Be the first to share something in {c.name}.</EmptyState></section>} />
          {composer && <PostComposer community={slug} onClose={() => setComposer(false)} onPosted={(p) => { setComposer(false); setFresh(p); load(); }} />}
        </>
      )}
    </SectionLayout>
  );
}
