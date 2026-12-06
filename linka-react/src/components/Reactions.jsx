import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import reactionsCss from '../styles/reactions.css?inline';
import UiModal from './UiModal';
import { AvatarImg } from './Avatar';
import { Loading } from './EmptyState';
import { REACTION_IMG } from './reactionImages';
import { REACTIONS, REACTION_LABELS, fetchReactors } from '../services/reactions';

/**
 * The reactions stylesheet, attached once however many comments / bubbles use it (it goes away with the last one).
 * Pages call it for the parts they draw themselves (the chat's smiley button).
 */
let styleUsers = 0;
let styleNode = null;
export function useReactionStyles() {
  useLayoutEffect(() => {
    if (!styleUsers) {
      styleNode = document.createElement('style');
      styleNode.setAttribute('data-linka-page-style', '');
      styleNode.textContent = reactionsCss;
      document.head.appendChild(styleNode);
    }
    styleUsers += 1;
    return () => {
      styleUsers -= 1;
      if (!styleUsers) { styleNode.remove(); styleNode = null; }
    };
  }, []);
}

/** The row of seven reactions (the same set as stories). `value` is the one I already picked. */
export function ReactionPicker({ value, onPick, className = '' }) {
  return (
    <div className={`rx-pick ${className}`.trim()} role="menu" aria-label="Choose a reaction">
      {REACTIONS.map((k, i) => (
        <button key={k} type="button" role="menuitemradio" aria-checked={value === k} className={value === k ? 'on' : ''}
          title={REACTION_LABELS[k]} aria-label={REACTION_LABELS[k]} style={{ '--i': i }}
          onClick={(e) => { e.stopPropagation(); onPick(k); }}>
          <img src={REACTION_IMG[k]} alt="" draggable="false" />
        </button>
      ))}
    </div>
  );
}

/** The little pill of the most used reactions and how many there are. Opens the "who reacted" list when `onClick` is given. */
export function ReactionBadge({ summary, onClick, className = '' }) {
  useReactionStyles();
  if (!summary || !summary.total) return null;
  const label = summary.total === 1 ? '1 reaction' : `${summary.total} reactions`;
  const names = summary.top.map((k) => REACTION_LABELS[k]).join(', ');
  const inner = (
    <>
      <span className="rx-icons">{summary.top.map((k) => <img key={k} src={REACTION_IMG[k]} alt="" draggable="false" />)}</span>
      {summary.total > 1 && <span className="rx-count">{summary.total}</span>}
    </>
  );
  return onClick
    ? <button type="button" className={`rx-badge ${className}`.trim()} title={`${names} · ${label}`} aria-label={`${label}: ${names}. See who reacted`} onClick={onClick}>{inner}</button>
    : <span className={`rx-badge ${className}`.trim()} title={`${names} · ${label}`} role="img" aria-label={`${label}: ${names}`}>{inner}</span>;
}

/**
 * Press-and-hold on a touch screen (mouse users hover or click instead). `onLong(element)` fires after `ms`;
 * the click that would follow the lift of the finger is swallowed. Spread the result on the element.
 */
export function useLongPress(onLong, ms = 450, withMouse = false) {
  const timer = useRef(0);
  const fired = useRef(false);
  const cb = useRef(onLong);
  cb.current = onLong;
  const clear = () => clearTimeout(timer.current);
  useEffect(() => clear, []);
  return {
    onPointerDown: (e) => {
      fired.current = false;
      if (e.pointerType === 'mouse' && (!withMouse || e.button !== 0)) return;
      clear();
      const el = e.currentTarget;
      timer.current = setTimeout(() => { fired.current = true; cb.current(el); }, ms);
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onClickCapture: (e) => { if (fired.current) { fired.current = false; e.stopPropagation(); e.preventDefault(); } },
    onContextMenu: (e) => { if (fired.current) e.preventDefault(); },
  };
}

/**
 * Facebook's "Like" under a comment. Tap = like (or take it back); hover (mouse), press-and-hold (touch) or
 * the up-arrow key opens the seven reactions. `onChange(key | null)`.
 */
export function ReactButton({ value, onChange }) {
  useReactionStyles();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const timer = useRef(0);
  const press = useLongPress(() => setOpen(true));
  const clear = () => clearTimeout(timer.current);
  useEffect(() => clear, []);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const pick = (k) => { clear(); setOpen(false); onChange(k === value ? null : k); };

  return (
    <span className="rx-wrap" ref={wrap}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { clear(); timer.current = setTimeout(() => setOpen(true), 380); } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') { clear(); timer.current = setTimeout(() => setOpen(false), 260); } }}>
      {open && <ReactionPicker value={value} onPick={pick} className="rx-up" />}
      <button type="button" className={`rx-btn${value ? ' on' : ''}`} data-r={value || ''} aria-haspopup="true" aria-expanded={open}
        title="Hold or hover to choose a reaction" {...press}
        onClick={() => { clear(); setOpen(false); onChange(value ? null : 'like'); }}
        onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } }}>
        {value ? REACTION_LABELS[value] : 'Like'}
      </button>
    </span>
  );
}

/**
 * The seven reactions floating next to an element (a chat bubble), so no scroll area can cut them off.
 * It sits above the element (below when there is no room), on its right edge for `align="end"`.
 */
export function FloatingPicker({ anchor, align = 'start', value, onPick, onClose }) {
  useReactionStyles();
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const a = anchor.getBoundingClientRect();
    const w = ref.current.offsetWidth;
    const h = ref.current.offsetHeight;
    const vw = document.documentElement.clientWidth;
    let left = align === 'end' ? a.right - w : a.left;
    left = Math.max(8, Math.min(left, vw - w - 8));
    const above = a.top - h - 8;
    setPos({ left, top: above >= 8 ? above : a.bottom + 8, below: above < 8 });
  }, [anchor, align]);

  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  return createPortal(
    <div ref={ref} className={`rx-float${pos?.below ? ' below' : ''}`} style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}>
      <ReactionPicker value={value} onPick={onPick} />
    </div>,
    document.body,
  );
}

/** "Who reacted": everyone, or filter by one reaction. */
export function ReactionsModal({ kind, id, onClose }) {
  useReactionStyles();
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState('all');

  useEffect(() => {
    let off = false;
    fetchReactors(kind, id).then((r) => { if (!off) setRows(r); }).catch(() => { if (!off) setRows([]); });
    return () => { off = true; };
  }, [kind, id]);

  const counts = {};
  for (const r of rows || []) counts[r.reaction] = (counts[r.reaction] || 0) + 1;
  const kinds = REACTIONS.filter((k) => counts[k]);
  const shown = (rows || []).filter((r) => tab === 'all' || r.reaction === tab);

  return (
    <UiModal title="Reactions" onClose={onClose} width={420}>
      {!rows && <Loading />}
      {rows && !rows.length && <div className="ui-empty">No reactions yet.</div>}
      {rows && rows.length > 0 && (
        <>
          <div className="rx-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>All <span>{rows.length}</span></button>
            {kinds.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} title={REACTION_LABELS[k]} onClick={() => setTab(k)}>
                <img src={REACTION_IMG[k]} alt={REACTION_LABELS[k]} draggable="false" /> <span>{counts[k]}</span>
              </button>
            ))}
          </div>
          <div className="rx-people">
            {shown.map((r) => (
              <Link key={r.user.id} className="rx-person" to={`/u/${r.user.username}`} onClick={onClose}>
                <span className="rx-pav"><AvatarImg profile={r.user} /><img className="rx-pbadge" src={REACTION_IMG[r.reaction]} alt={REACTION_LABELS[r.reaction]} draggable="false" /></span>
                <span className="rx-pname"><strong>{r.user.full_name}</strong><small>@{r.user.username}</small></span>
              </Link>
            ))}
          </div>
        </>
      )}
    </UiModal>
  );
}
