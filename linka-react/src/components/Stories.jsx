import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchStoryGroups, mediaBase, mediaTrim } from '../services/stories';
import { AvatarImg } from './Avatar';
import StoryViewer from './StoryViewer';
import StoryCreator from './StoryCreator';
import { firstName } from '../lib/format';

const chev = (d) => <svg viewBox="0 0 24 24"><path d={d} /></svg>;

/** "Stories" (My Day) card at the top of the Home feed. Only real, non-expired stories are shown. */
export default function Stories() {
  const { user, profile } = useAuth();
  const [groups, setGroups] = useState([]);
  const [viewer, setViewer] = useState(null);
  const [creating, setCreating] = useState(false);
  const [arrows, setArrows] = useState({ prev: false, next: false });
  const boxRef = useRef(null);

  const load = useCallback(() => fetchStoryGroups(user.id).then(setGroups).catch((e) => console.error('stories', e)), [user.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000); // pick up new / expired stories
    return () => clearInterval(t);
  }, [load]);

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
        {groups.length > 0 && <button type="button" onClick={() => setViewer(firstUnseen >= 0 ? firstUnseen : 0)}>View all</button>}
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
              <div key={g.author.id} className={`story${g.allSeen ? ' viewed' : ''}${own ? ' my-own' : ''}`} onClick={() => setViewer(i)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setViewer(i); }}>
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

      {viewer !== null && <StoryViewer groups={groups} start={viewer} onClose={() => { setViewer(null); load(); }} onChanged={load} />}
      {creating && <StoryCreator onClose={() => setCreating(false)} onCreated={load} />}
    </section>
  );
}

export { StoryCreator };
