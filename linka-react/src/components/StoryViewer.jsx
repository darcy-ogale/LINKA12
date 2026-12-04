import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { markViewed, setReaction, deleteStory, fetchStoryViewers, fetchStoryStats, mediaTrim, REACTIONS, REACTION_LABELS } from '../services/stories';
import { sendDirect } from '../services/messages';
import { REACTION_IMG } from './reactionImages';
import { AvatarImg } from './Avatar';
import { timeAgo, friendlyError, plural } from '../lib/format';

/**
 * Full-screen My Day viewer (original #lk-sv design).
 * groups: story groups from fetchStoryGroups; start: index of the group to open.
 */
export default function StoryViewer({ groups, start = 0, onClose, onChanged }) {
  const { user } = useAuth();
  const { toast, confirm } = useToast();
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(0);
  const [reply, setReply] = useState('');
  const [mine, setMine] = useState({});
  const [stats, setStats] = useState(null);
  const [sheet, setSheet] = useState(null);
  const barRef = useRef(null);
  const videoRef = useRef(null);
  const raf = useRef(0);
  const state = useRef({ elapsed: 0, t0: 0, paused: false, dur: 5000 });

  const group = groups[gi];
  const story = group?.stories[si];
  const isMine = story?.author_id === user.id;

  const go = useCallback((dg, ds) => {
    setSheet(null);
    setReply('');
    if (ds !== undefined) { setGi(dg); setSi(ds); return; }
  }, []);

  const next = useCallback(() => {
    const g = groups[gi];
    if (si < g.stories.length - 1) go(gi, si + 1);
    else if (gi < groups.length - 1) go(gi + 1, 0);
    else onClose();
  }, [gi, si, groups, go, onClose]);

  const prev = useCallback(() => {
    if (si > 0) go(gi, si - 1);
    else if (gi > 0) go(gi - 1, groups[gi - 1].stories.length - 1);
    else { state.current.elapsed = 0; state.current.t0 = performance.now(); }
  }, [gi, si, groups, go]);

  // Mark as seen, load real counts for my own stories
  useEffect(() => {
    if (!story) return;
    if (!isMine && !story.seen) {
      markViewed(user.id, story.id).then(() => { story.seen = true; onChanged?.(); }).catch(() => {});
    }
    setStats(null);
    if (isMine) fetchStoryStats(story.id).then(setStats).catch(() => {});
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Progress bar timer
  useEffect(() => {
    if (!story) return undefined;
    const s = state.current;
    s.elapsed = 0; s.t0 = performance.now(); s.dur = 5000;
    const tick = () => {
      const now = performance.now();
      if (s.paused) s.t0 = now - s.elapsed; else s.elapsed = now - s.t0;
      const v = videoRef.current;
      if (story.kind === 'video' && v) {
        if (s.paused && !v.paused) v.pause();
        else if (!s.paused && v.paused && !v.ended) v.play().catch(() => {});
      }
      const bar = barRef.current?.querySelector(`.sv-bar:nth-child(${si + 1}) i`);
      if (bar) bar.style.width = `${Math.min((s.elapsed / s.dur) * 100, 100)}%`;
      if (s.elapsed >= s.dur) { next(); return; }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [story?.id, next]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { state.current.paused = Boolean(sheet); }, [sheet]);

  useEffect(() => {
    const onKey = (e) => {
      const typing = document.activeElement?.tagName === 'INPUT';
      if (e.key === 'Escape') onClose();
      else if (typing) return;
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [next, prev, onClose]);

  if (!story) return null;
  const myReaction = mine[story.id] !== undefined ? mine[story.id] : story.myReaction;

  const react = async (key) => {
    const on = myReaction === key ? null : key;
    setMine((m) => ({ ...m, [story.id]: on }));
    story.myReaction = on;
    try { await setReaction(user.id, story.id, on); } catch (e) { toast(friendlyError(e), 'error'); setMine((m) => ({ ...m, [story.id]: myReaction })); }
  };

  const sendReply = async (e) => {
    e.preventDefault();
    const t = reply.trim();
    if (!t) return;
    try {
      await sendDirect(user.id, story.author_id, `↩ Replied to your story: ${t}`);
      toast(`Reply sent to ${group.author.full_name.split(' ')[0]}`);
      setReply('');
    } catch (err) { toast(friendlyError(err), 'error'); }
  };

  const remove = async () => {
    state.current.paused = true;
    const ok = await confirm({ title: 'Delete this story?', message: 'It will be removed for everyone.', confirmLabel: 'Delete', danger: true });
    state.current.paused = false;
    if (!ok) return;
    try { await deleteStory(story); toast('Story deleted'); onChanged?.(); onClose(); } catch (err) { toast(friendlyError(err), 'error'); }
  };

  const openSheet = async () => {
    setSheet({ loading: true, items: [] });
    try { setSheet({ loading: false, items: await fetchStoryViewers(story.id) }); } catch (err) { toast(friendlyError(err), 'error'); setSheet(null); }
  };

  const hold = (v) => () => { if (!sheet) state.current.paused = v; };

  return createPortal(
    <div id="lk-sv" className="open" onClick={(e) => { if (e.target.id === 'lk-sv') onClose(); }}>
      <button type="button" className="sv-nav sv-prev" aria-label="Previous" onClick={prev}>‹</button>
      <div className="sv-card" onMouseDown={hold(true)} onMouseUp={hold(false)} onMouseLeave={hold(false)} onTouchStart={hold(true)} onTouchEnd={hold(false)}>
        <div className="sv-bars" ref={barRef}>
          {group.stories.map((s, i) => <div key={s.id} className={`sv-bar${i < si ? ' done' : ''}`}><i /></div>)}
        </div>
        <div className="sv-head">
          <div className="sv-avatar-wrap" style={{ width: 38, height: 38, borderRadius: '50%', overflow: 'hidden', flex: '0 0 38px', border: '2px solid #2585ff' }}>
            <AvatarImg profile={group.author} />
          </div>
          <div><b>{isMine ? 'Your story' : group.author.full_name}</b><small>{timeAgo(story.created_at)}{story.ai_label && <em className="sv-ai" title="This story has AI-generated or AI-edited content">AI info</em>}</small></div>
          {isMine && <button type="button" className="sv-del" aria-label="Delete My Day" title="Delete" onClick={remove}>🗑</button>}
          <button type="button" className="sv-x" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        {story.kind === 'photo' && <img className="sv-photo" alt={story.alt_text || `${group.author.full_name}'s story`} src={story.media_url} />}
        {story.kind === 'video' && (
          <video
            ref={videoRef} className="sv-video" src={story.media_url} playsInline autoPlay
            onLoadedMetadata={(e) => {
              const t = mediaTrim(story.media_url);
              if (t) { e.currentTarget.currentTime = t.from; state.current.dur = Math.max(1, Math.min(60, t.to - t.from)) * 1000; }
              else state.current.dur = Math.max(1, Math.min(60, e.currentTarget.duration || 10)) * 1000;
            }}
            onTimeUpdate={(e) => { const t = mediaTrim(story.media_url); if (t && e.currentTarget.currentTime >= t.to) e.currentTarget.pause(); }}
          />
        )}
        {story.kind === 'text' && (
          <div className="sv-textslide" style={{ background: `linear-gradient(135deg,${story.bg_from},${story.bg_to})` }}><span>{story.text_content}</span></div>
        )}
        {story.caption && <div className="sv-cap" style={{ display: 'block' }}>{story.caption}</div>}

        <div className="sv-hit l" onClick={prev} />
        <div className="sv-hit r" onClick={next} />

        {!isMine && (
          <div className="sv-foot" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
            <div className="sv-react">
              {REACTIONS.map((k) => (
                <button key={k} type="button" className={myReaction === k ? 'on' : ''} title={REACTION_LABELS[k]} aria-label={REACTION_LABELS[k]} onClick={() => react(k)}>
                  <img src={REACTION_IMG[k]} alt={REACTION_LABELS[k]} draggable="false" />
                </button>
              ))}
            </div>
            <form className="sv-reply" autoComplete="off" onSubmit={sendReply}>
              <input type="text" placeholder="Reply to story..." maxLength={200} value={reply} onChange={(e) => setReply(e.target.value)}
                onFocus={() => { state.current.paused = true; }} onBlur={() => { state.current.paused = false; }} />
              <button type="submit" disabled={!reply.trim()} aria-label="Send">➤</button>
            </form>
          </div>
        )}

        {isMine && (
          <div className="sv-views" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
            <button type="button" className="sv-vbtn" onClick={openSheet}>
              <span className="sv-eye">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3.2" /></svg>
              </span>
              <b className="sv-vcount">{stats ? plural(stats.views, 'viewer') : '…'}</b>
            </button>
          </div>
        )}

        {sheet && (
          <div className="sv-sheet" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
            <div className="sv-sh-head"><b>Story details</b><button type="button" className="sv-sh-x" aria-label="Close" onClick={() => setSheet(null)}>✕</button></div>
            <div className="sv-sh-tab"><span className="sv-sh-n">Viewers {sheet.items.length}</span></div>
            <div className="sv-sh-list">
              {sheet.loading && <div className="sv-none">Loading…</div>}
              {!sheet.loading && !sheet.items.length && <div className="sv-none">No viewers yet.<br />Viewers and their reactions will show up here.</div>}
              {sheet.items.map((v) => (
                <div className="sv-row" key={v.viewer_id}>
                  <div className="sv-av"><AvatarImg profile={v.viewer} />{v.reaction && <img className="sv-badge" src={REACTION_IMG[v.reaction]} alt={v.reaction} />}</div>
                  <div><b>{v.viewer.full_name}</b><small>{timeAgo(v.viewed_at)}</small></div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <button type="button" className="sv-nav sv-next" aria-label="Next" onClick={next}>›</button>
    </div>,
    document.body,
  );
}
