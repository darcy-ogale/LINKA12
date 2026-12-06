import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchStoryGroups, fetchLatestStoryView, mediaBase, mediaTrim } from '../services/stories';
import { AvatarImg } from './Avatar';
import StoryViewer from './StoryViewer';
import StoryCreator from './StoryCreator';
import { firstName } from '../lib/format';

const chev = (d) => <svg viewBox="0 0 24 24"><path d={d} /></svg>;

/* When I last opened my own My Day on this device = the time of the newest view I had seen then (server time, so a wrong phone clock cannot matter). */
const seenKey = (uid) => `linka.myDayViewsSeen.${uid}`;
const readSeen = (uid) => { try { return localStorage.getItem(seenKey(uid)) || ''; } catch { return ''; } };
const saveSeen = (uid, at) => { try { localStorage.setItem(seenKey(uid), at); } catch { /* private mode: the circle just lights up again next time */ } };
const isFresh = (latest, seen) => !!latest && (!seen || new Date(latest) > new Date(seen));

/** "Stories" (My Day) card at the top of the Home feed. Only real, non-expired stories are shown. */
export default function Stories() {
  const { user, profile } = useAuth();
  const [groups, setGroups] = useState([]);
  const [viewer, setViewer] = useState(null);
  const [creating, setCreating] = useState(false);
  const [arrows, setArrows] = useState({ prev: false, next: false });
  const [newViews, setNewViews] = useState(false); // somebody viewed my My Day since I last opened it
  const boxRef = useRef(null);
  const turn = useRef(0); // the newest load wins
  const ownIds = useRef([]); // my active stories
  const lastLoad = useRef(0);

  const load = useCallback(async () => {
    const id = ++turn.current;
    lastLoad.current = Date.now();
    try {
      const list = await fetchStoryGroups(user.id);
      if (id !== turn.current) return;
      setGroups(list);
      const mine = list.find((g) => g.author.id === user.id);
      ownIds.current = mine ? mine.stories.map((s) => s.id) : [];
      if (!mine) { setNewViews(false); return; }
      const latest = await fetchLatestStoryView(user.id, ownIds.current).catch(() => undefined); // could not ask: keep what the circle shows
      if (id === turn.current && latest !== undefined) setNewViews(isFresh(latest, readSeen(user.id)));
    } catch (e) { console.error('stories', e); }
  }, [user.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000); // pick up new / expired stories (and new viewers)
    // views are not pushed live, so look again when the app comes back to the front
    const back = () => { if (document.visibilityState !== 'hidden' && Date.now() - lastLoad.current > 5000) load(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('online', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); window.removeEventListener('online', back); };
  }, [load]);

  // I opened my own My Day: everything viewed up to now counts as seen, so the circle goes back to normal
  const ownShown = useCallback(() => {
    setNewViews(false);
    fetchLatestStoryView(user.id, ownIds.current).then((at) => { if (at) saveSeen(user.id, at); }).catch(() => {});
  }, [user.id]);

  const update = useCallback(() => {
    const b = boxRef.current;
    if (!b) return;
    const max = b.scrollWidth - b.clientWidth;
    setArrows({ prev: b.scrollLeft > 2, next: b.scrollLeft < max - 2 });
  }, []);
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [groups, update]);

  const scrollBy = (dir) => {
    const b = boxRef.current;
    const card = b.querySelector('.story');
    b.scrollBy({ left: dir * (card ? (card.offsetWidth + 14) * 3 : b.clientWidth * 0.8), behavior: 'smooth' });
  };

  const firstUnseen = groups.findIndex((g) => !g.allSeen && g.author.id !== user.id);

  return (
    <section className="stories-card">
      <div className="stories-header">
        <h2>Stories</h2>
        {groups.length > 0 && <button type="button" className="stories-viewall" onClick={() => setViewer(firstUnseen >= 0 ? firstUnseen : 0)}>View all</button>}
      </div>

      <div className="stories-wrap">
        <div className="stories-container" ref={boxRef} onScroll={update}>
          <div className="story create-story" onClick={() => setCreating(true)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setCreating(true); }}>
            <div className="story-image">
              <div className="story-avatar"><AvatarImg profile={profile} /></div>
              <button type="button" className="add-story" aria-label="Add to your story">+</button>
            </div>
            <span>Your story</span>
          </div>

          {groups.map((g, i) => {
            const own = g.author.id === user.id;
            const cover = g.stories.at(-1);
            return (
              <div key={g.author.id} className={`story${g.allSeen ? ' viewed' : ''}${own ? ' my-own' : ''}${own && newViews ? ' has-views' : ''}`} aria-label={own && newViews ? 'Your story, someone viewed it' : undefined} onClick={() => setViewer(i)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setViewer(i); }}>
                <div className="story-image">
                  {cover.kind === 'photo' && <img className="story-cover" src={cover.media_url} alt={`${g.author.full_name} story`} loading="lazy" />}
                  {cover.kind === 'video' && <video className="story-cover" src={`${mediaBase(cover.media_url)}#t=${((mediaTrim(cover.media_url)?.from || 0) + 0.1).toFixed(2)}`} preload="metadata" muted playsInline />}
                  {cover.kind === 'text' && <div className="story-text-card" style={{ background: `linear-gradient(135deg,${cover.bg_from},${cover.bg_to})` }}>{cover.text_content}</div>}
                  <div className="story-ring"><AvatarImg profile={g.author} /></div>
                </div>
                <span>{own ? 'You' : firstName(g.author)}</span>
              </div>
            );
          })}
        </div>
        <button type="button" className="myday-arrow myday-prev" aria-label="Previous My Day" hidden={!arrows.prev} onClick={(e) => { e.stopPropagation(); scrollBy(-1); }}>{chev('M15 5l-7 7 7 7')}</button>
        <button type="button" className="myday-arrow myday-next" aria-label="Next My Day" hidden={!arrows.next} onClick={(e) => { e.stopPropagation(); scrollBy(1); }}>{chev('M9 5l7 7-7 7')}</button>
      </div>

      {viewer !== null && <StoryViewer groups={groups} start={viewer} onClose={() => { setViewer(null); load(); }} onChanged={load} onOwnShown={ownShown} />}
      {creating && <StoryCreator onClose={() => setCreating(false)} onCreated={load} />}
    </section>
  );
}

export { StoryCreator };
