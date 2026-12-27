import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { markViewed, saveStoryReactions, deleteStory, fetchStoryViewers, fetchStoryStats, mediaTrim, storyReactionsMulti, tapStoryReaction, MAX_STORY_REACTIONS, REACTIONS, REACTION_LABELS } from '../services/stories';
import { useStyles } from '../hooks/useStyles';
import { useMediaQuery } from '../hooks/useMediaQuery';
import storyReactionsCss from '../styles/story-reactions.css?inline';
import { sendDirect } from '../services/messages';
import { REACTION_IMG } from './reactionImages';
import { AvatarImg } from './Avatar';
import { timeAgo, friendlyError, plural } from '../lib/format';

/**
 * Full-screen My Day viewer (original #lk-sv design).
 * groups: story groups from fetchStoryGroups; start: index of the group to open.
 */
export default function StoryViewer({ groups: openedWith, start = 0, onClose, onChanged, onOwnShown, ownLit = false }) {
  useStyles([storyReactionsCss]);
  // The strip reloads (and re-sorts: seen authors move back) as soon as a story is marked seen. The viewer keeps the
  // list it was opened with, otherwise it would jump to another person's story under your finger.
  const [groups] = useState(openedWith);
  // The small picture in the header has a thin blue ring when the circle outside had a highlight at the moment it was opened (otherwise a thin grey one):
  // somebody else's story I had not watched yet, or my own My Day when it was lit. Opening it clears the outside highlight, so this is kept as it was.
  const [ownWasLit] = useState(Boolean(ownLit));
  const [unseenAtOpen] = useState(() => new Set(openedWith.filter((g) => !g.allSeen).map((g) => g.author.id)));
  const { user } = useAuth();
  const { toast, confirm } = useToast();
  const [gi, setGi] = useState(start);
  const [si, setSi] = useState(0);
  const [reply, setReply] = useState('');
  const [stats, setStats] = useState(null);
  const [sheet, setSheet] = useState(null);
  const phone = useMediaQuery('(max-width: 600px), (hover: none) and (pointer: coarse)'); // Undo is a phone thing, like on Facebook
  const [flyers, setFlyers] = useState([]); // the little reactions floating up after a tap
  const [undo, setUndo] = useState(null); // id of the story whose Undo button is showing
  const [, redraw] = useState(0); // the reactions live in refs; this shows a change in them
  const cardRef = useRef(null);
  const saved = useRef({}); // story id -> reactions the database has
  const wanted = useRef({}); // story id -> reactions the person has tapped so far
  const orders = useRef({}); // story id -> the kinds they sent, oldest first (the oldest gives way at the limit)
  const storyOf = useRef({}); // story id -> the story object (kept in step so reopening the viewer shows the right counts)
  const timers = useRef({}); // story id -> pending save (taps are saved together)
  const chain = useRef(Promise.resolve()); // saves run one after another
  const writing = useRef(0);
  const burst = useRef(null); // { id, base, baseOrder, taps }: what the reactions were before the current run of taps (what Undo goes back to)
  const undoTimer = useRef(0);
  const confirming = useRef(false); // the delete box is open: the story stays put
  const seq = useRef(0);
  const barRef = useRef(null);
  const videoRef = useRef(null);
  const raf = useRef(0);
  const state = useRef({ elapsed: 0, t0: 0, paused: false, dur: 5000 });

  const group = groups[gi];
  const story = group?.stories[si];
  const isMine = story?.author_id === user.id;

  // Taps are saved together a moment after the last one, so spamming a reaction sends one request, not twenty.
  const flush = useCallback((id) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    const target = wanted.current[id];
    if (!target) return;
    writing.current += 1;
    chain.current = chain.current.then(async () => {
      const prev = saved.current[id] || {};
      try { await saveStoryReactions(user.id, id, target, prev, orders.current[id] || []); saved.current[id] = target; }
      catch (e) {
        toast(friendlyError(e), 'error');
        wanted.current[id] = prev;
        orders.current[id] = (orders.current[id] || []).filter((k) => prev[k]);
        if (storyOf.current[id]) { storyOf.current[id].myReactions = prev; storyOf.current[id].myOrder = orders.current[id]; }
        redraw((n) => n + 1);
      } finally { writing.current -= 1; }
    });
  }, [user.id, toast]);
  // close once everything tapped has been saved (the feed reloads on close and must see it)
  const finish = useCallback(() => {
    Object.keys(timers.current).forEach(flush);
    if (writing.current) chain.current.then(onClose); else onClose();
  }, [flush, onClose]);

  const go = useCallback((dg, ds) => {
    setSheet(null);
    setReply('');
    if (ds !== undefined) { setGi(dg); setSi(ds); return; }
  }, []);

  const next = useCallback(() => {
    const g = groups[gi];
    if (si < g.stories.length - 1) go(gi, si + 1);
    else if (gi < groups.length - 1) go(gi + 1, 0);
    else finish();
  }, [gi, si, groups, go, finish]);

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
    if (isMine) { onOwnShown?.(); fetchStoryStats(story.id).then(setStats).catch(() => {}); }
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // leaving a story (or closing the viewer) saves any taps still waiting; its Undo goes away
  useEffect(() => {
    setUndo(null);
    burst.current = null;
    clearTimeout(undoTimer.current);
    return () => Object.keys(timers.current).forEach(flush);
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
      if (confirming.current) return; // the delete box handles Escape itself
      const typing = document.activeElement?.tagName === 'INPUT';
      if (e.key === 'Escape') finish();
      else if (typing) return;
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [next, prev, finish]);

  if (!story) return null;
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the effect of a tap: the reaction pops and a copy floats up from the button
  const fly = (key, btn) => {
    if (reduced) return;
    btn.querySelector('img')?.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.55) rotate(-8deg)', offset: 0.4 }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'cubic-bezier(.2,1.6,.4,1)' },
    );
    const c = cardRef.current?.getBoundingClientRect();
    if (!c) return;
    const b = btn.getBoundingClientRect();
    seq.current += 1;
    const id = seq.current;
    const f = { id, key, x: b.left - c.left + b.width / 2, y: b.top - c.top, dx: Math.round((Math.random() - 0.5) * 90), rot: Math.round((Math.random() - 0.5) * 50), s: 0.9 + Math.random() * 0.5 };
    setFlyers((l) => [...l.slice(-23), f]);
    setTimeout(() => setFlyers((l) => l.filter((x) => x.id !== id)), 1300);
  };

  // Every tap sends one more, up to MAX_STORY_REACTIONS in all; at the limit the kind sent longest ago is swapped
  // for the new one. The effect always plays.
  const react = (key, e) => {
    const id = story.id;
    fly(key, e.currentTarget);
    if (phone) navigator.vibrate?.(8);
    const cur = wanted.current[id] ?? story.myReactions ?? {};
    const curOrder = orders.current[id] ?? story.myOrder ?? [];
    const { next, order } = storyReactionsMulti() ? tapStoryReaction(cur, curOrder, key) : { next: { [key]: 1 }, order: [key] };
    if (REACTIONS.every((k) => (next[k] || 0) === (cur[k] || 0))) return; // nothing to change (already at the limit with this kind)
    if (!(id in saved.current)) saved.current[id] = cur;
    if (burst.current?.id !== id) burst.current = { id, base: cur, baseOrder: curOrder, taps: 0 };
    burst.current.taps += 1;
    wanted.current[id] = next;
    orders.current[id] = order;
    storyOf.current[id] = story;
    story.myReactions = next;
    story.myOrder = order;
    redraw((n) => n + 1);
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => flush(id), 350);
    setUndo(id);
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => { setUndo(null); burst.current = null; }, 4500);
  };

  // Undo (phones): back to how the reactions were before this run of taps
  const undoBurst = () => {
    const b = burst.current;
    if (!b) return;
    clearTimeout(undoTimer.current);
    burst.current = null;
    setUndo(null);
    wanted.current[b.id] = b.base;
    orders.current[b.id] = b.baseOrder;
    if (storyOf.current[b.id]) { storyOf.current[b.id].myReactions = b.base; storyOf.current[b.id].myOrder = b.baseOrder; }
    flush(b.id);
  };
  const sentNow = burst.current && burst.current.id === story.id ? Math.min(burst.current.taps, MAX_STORY_REACTIONS) : 0;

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
    if (confirming.current) return;
    confirming.current = true;
    state.current.paused = true;
    try {
      const ok = await confirm({ title: 'Delete this story?', message: 'It will be removed for everyone.', confirmLabel: 'Delete', danger: true });
      if (!ok) return;
      await deleteStory(story); toast('Story deleted'); onChanged?.(); finish();
    } catch (err) { toast(friendlyError(err), 'error'); }
    finally { confirming.current = false; state.current.paused = false; }
  };

  const openSheet = async () => {
    setSheet({ loading: true, items: [] });
    try { setSheet({ loading: false, items: await fetchStoryViewers(story.id) }); } catch (err) { toast(friendlyError(err), 'error'); setSheet(null); }
  };

  const hold = (v) => () => { if (!sheet && !confirming.current) state.current.paused = v; };

  return createPortal(
    <div id="lk-sv" className="open" onClick={(e) => { if (e.target.id === 'lk-sv') finish(); }}>
      <button type="button" className="sv-nav sv-prev" aria-label="Previous" onClick={prev}>‹</button>
      <div className="sv-card" ref={cardRef} onMouseDown={hold(true)} onMouseUp={hold(false)} onMouseLeave={hold(false)} onTouchStart={hold(true)} onTouchEnd={hold(false)}>
        <div className="sv-bars" ref={barRef}>
          {group.stories.map((s, i) => <div key={s.id} className={`sv-bar${i < si ? ' done' : ''}`}><i /></div>)}
        </div>
        <div className="sv-head">
          <div className="sv-avatar-wrap" style={{ width: 38, height: 38, borderRadius: '50%', overflow: 'hidden', flex: '0 0 38px', border: (isMine ? ownWasLit : unseenAtOpen.has(group.author.id)) ? '2px solid #2585ff' : '2px solid #a8abb0' }}>
            <AvatarImg profile={group.author} />
          </div>
          <div className="sv-who"><b>{isMine ? 'Your story' : group.author.full_name}</b><small>{timeAgo(story.created_at)}{story.ai_label && <em className="sv-ai" title="This story has AI-generated or AI-edited content">AI info</em>}</small></div>
          {isMine && <button type="button" className="sv-del" aria-label="Delete My Day" title="Delete" onClick={remove}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
          </button>}
          <button type="button" className="sv-x" aria-label="Close" onClick={finish}>✕</button>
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
            {phone && undo === story.id && sentNow > 0 && (
              <div className="sv-undo" role="status">
                <button type="button" aria-label="Undo reaction" onClick={undoBurst}>Undo</button>
              </div>
            )}
            <div className="sv-react">
              {REACTIONS.map((k) => (
                <button key={k} type="button" title={REACTION_LABELS[k]} aria-label={REACTION_LABELS[k]} onClick={(e) => react(k, e)}>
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

        <div className="sv-flyers" aria-hidden="true">
          {flyers.map((f) => (
            <img key={f.id} className="sv-fl" src={REACTION_IMG[f.key]} alt="" draggable="false" style={{ left: f.x, top: f.y, '--dx': `${f.dx}px`, '--rot': `${f.rot}deg`, '--s': f.s }} />
          ))}
        </div>

        {sheet && (
          <div className="sv-sheet" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
            <div className="sv-sh-head"><b>Story details</b><button type="button" className="sv-sh-x" aria-label="Close" onClick={() => setSheet(null)}>✕</button></div>
            <div className="sv-sh-tab"><span className="sv-sh-n">Viewers {sheet.items.length}</span></div>
            <div className="sv-sh-list">
              {sheet.loading && <div className="sv-none">Loading…</div>}
              {!sheet.loading && !sheet.items.length && <div className="sv-none">No viewers yet.<br />Viewers and their reactions will show up here.</div>}
              {sheet.items.map((v) => (
                <div className="sv-row" key={v.viewer_id}>
                  <div className="sv-av"><AvatarImg profile={v.viewer} />{v.solid && <img className="sv-badge" src={REACTION_IMG[v.solid]} alt={REACTION_LABELS[v.solid]} />}</div>
                  <div><b>{v.viewer.full_name}</b><small>{timeAgo(v.viewed_at)}</small></div>
                  {v.reactions.length > 0 && (
                    <div className="sv-rxs">
                      {v.reactions.map((r) => (
                        <span className="sv-rx" key={r.reaction} role="img" aria-label={`${REACTION_LABELS[r.reaction]} ${r.amount} times`} title={REACTION_LABELS[r.reaction]}>
                          {Array.from({ length: Math.min(r.amount, MAX_STORY_REACTIONS) }, (_, i) => (
                            <img key={i} src={REACTION_IMG[r.reaction]} alt="" draggable="false" />
                          ))}
                        </span>
                      ))}
                    </div>
                  )}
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
