import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Avatar from './Avatar';
import UiModal from './UiModal';
import { ReactionPicker } from './Reactions';
import { fetchMyConnections } from '../services/connections';
import { parseCallLine } from '../lib/callLine';

/**
 * Chat message actions, like Facebook / Messenger:
 *   - on a phone you hold a message and a sheet slides up (reactions + actions)  -> MessageSheet
 *   - on a computer the same actions sit behind a "..." that shows when you hover  -> MessageMenu
 * Reply, Forward, Copy, Delete for me, Delete for everyone (which is the "unsend").
 * The look is in styles/message-actions.css (classes start with "ma-").
 */

/** Solid icons. They carry their own size / fill / stroke inline because page-wide `svg {}` rules would otherwise outline them. */
const SOLID = { fill: 'currentColor', stroke: 'none', display: 'block', flex: 'none' };
const Glyph = ({ d, size = 20 }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ ...SOLID, width: size, height: size }}><path d={d} /></svg>
);
const PATHS = {
  reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
  forward: 'M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z',
  copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
  more: 'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  trashAll: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zm2.46-7.12l1.41-1.41L12 12.59l2.12-2.12 1.41 1.41L13.41 14l2.12 2.12-1.41 1.41L12 15.41l-2.12 2.12-1.41-1.41L10.59 14l-2.13-2.12zM15.5 4l-1-1h-5l-1 1H5v2h14V4z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  block: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9C4.63 15.55 4 13.85 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1C19.37 8.45 20 10.15 20 12c0 4.42-3.58 8-8 8z',
};
export const MaIcon = ({ name, size }) => <Glyph d={PATHS[name]} size={size} />;

/** What can be done with this message. `copyable`: it has text. An unsent message can only be deleted for me.
 *  `call`: a call card ("Voice call, 6 sec"): there is nothing to reply to or unsend, it can only be removed from my side. */
export function messageItems({ mine, unsent, copyable, call }) {
  const items = [];
  if (call) return [{ key: 'hide', label: 'Delete for me', icon: 'trash', danger: true }];
  if (!unsent) {
    items.push({ key: 'reply', label: 'Reply', icon: 'reply' });
    items.push({ key: 'forward', label: 'Forward', icon: 'forward' });
    if (copyable) items.push({ key: 'copy', label: 'Copy', icon: 'copy' });
  }
  items.push({ key: 'hide', label: 'Delete for me', icon: 'trash', danger: true });
  if (mine && !unsent) items.push({ key: 'delete', label: 'Delete for everyone', icon: 'trashAll', danger: true });
  return items;
}

/** What can be done with a whole conversation in the Messages list (like Messenger): block the person, or delete the chat from my side. */
export const chatItems = () => [
  { key: 'blockUser', label: 'Block', icon: 'block', danger: true },
  { key: 'deleteChat', label: 'Delete chat', icon: 'trash', danger: true },
];

/** What a message says in one line (for previews, quotes and the reply bar). */
export function snippet(m) {
  if (!m) return '';
  if (m.unsent || m.unsent_at) return 'Message unsent';
  return parseCallLine(m.body)?.preview || m.body || (m.image_url ? '📷 Photo' : '');
}

function useDismiss(ref, onClose, { scroll = false, ignore = null } = {}) {
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target) && !ignore?.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', onClose);
    if (scroll) window.addEventListener('scroll', onClose, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', onClose);
      if (scroll) window.removeEventListener('scroll', onClose, true);
    };
  }, [ref, onClose, scroll, ignore]);
}

/** Up / Down move between the items of a menu. */
function arrowKeys(e) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...e.currentTarget.querySelectorAll('button.ma-item')];
  const at = all.indexOf(document.activeElement);
  e.preventDefault();
  all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
}

function Items({ items, onPick }) {
  return items.map((it) => (
    <button key={it.key} type="button" role="menuitem" className={`ma-item${it.danger ? ' danger' : ''}`} onClick={() => onPick(it.key)}>
      <span className="ma-ico"><MaIcon name={it.icon} size={20} /></span>
      <span>{it.label}</span>
    </button>
  ));
}

/** Phone: the sheet that slides up when a message is held. */
export function MessageSheet({ preview, mine, items, reactions, onReact, onPick, onClose, label = 'Message actions' }) {
  const born = useRef(Date.now());
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  return createPortal(
    <div className="ma-backdrop" onClick={(e) => { if (e.target === e.currentTarget && Date.now() - born.current > 350) onClose(); }}>
      <div className="ma-sheet" role="dialog" aria-modal="true" aria-label={label}>
        <span className="ma-grab" aria-hidden="true" />
        {reactions && (
          <div className="ma-react-row"><ReactionPicker value={reactions.value} onPick={onReact} /></div>
        )}
        {preview && <div className={`ma-preview${mine ? ' mine' : ''}`}>{preview}</div>}
        <div className="ma-list" role="menu" onKeyDown={arrowKeys}><Items items={items} onPick={onPick} /></div>
      </div>
    </div>,
    document.body,
  );
}

/** Computer: the "..." menu, floating next to the button that opened it. `mine` lines its right edge up with the button's
 *  (a button at the right edge of a list); `label` names the menu for screen readers. */
export function MessageMenu({ anchor, mine, items, onPick, onClose, label = 'Message actions' }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useDismiss(ref, onClose, { scroll: true, ignore: anchor }); // the button that opened it toggles it itself

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const a = anchor.getBoundingClientRect();
    const w = ref.current.offsetWidth;
    const h = ref.current.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let left = mine ? a.right - w : a.left;
    left = Math.max(8, Math.min(left, vw - w - 8));
    const below = a.bottom + 6;
    const top = below + h <= vh - 8 ? below : Math.max(8, a.top - h - 6);
    setPos({ left, top });
  }, [anchor, mine]);
  useEffect(() => { if (pos) ref.current?.querySelector('button.ma-item')?.focus({ preventScroll: true }); }, [pos]); // keyboard users land on the first action

  return createPortal(
    <div ref={ref} className="ma-menu" role="menu" aria-label={label} onKeyDown={arrowKeys}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}>
      <Items items={items} onPick={onPick} />
    </div>,
    document.body,
  );
}

/** "Replying to ..." above the composer. */
export function ReplyBar({ name, msg, onCancel }) {
  return (
    <div className="ma-replybar" role="group" aria-label="Replying to a message">
      <div className="ma-rb-text">
        <strong>Replying to {name}</strong>
        <span>{snippet(msg)}</span>
      </div>
      <button type="button" className="ma-rb-x" aria-label="Cancel reply" onClick={onCancel}><MaIcon name="close" size={18} /></button>
    </div>
  );
}

/** The message a reply answers, shown at the top of the bubble. Clicking it scrolls to the original. */
export function Quote({ quote, fromMe, meId, name, onJump }) {
  const gone = quote.gone;
  const ofMine = quote.sender_id === meId;
  // who answered whom, in Messenger's words
  const label = fromMe
    ? (ofMine ? 'You replied to yourself' : `You replied to ${name}`)
    : (ofMine ? `${name} replied to you` : `${name} replied to themself`);
  const text = gone ? 'Original message is not available' : snippet({ ...quote, unsent_at: quote.unsent });
  const cls = `ma-quote${gone || quote.unsent ? ' dim' : ''}`;
  const inner = <span className="ma-quote-text">{text}</span>;
  return (
    <div className="ma-replied">
      <div className="ma-replied-label"><MaIcon name="reply" size={12} />{label}</div>
      {gone
        ? <div className={cls}>{inner}</div>
        : <button type="button" className={cls} onClick={(e) => { e.stopPropagation(); onJump(quote.id); }}>{inner}</button>}
    </div>
  );
}

/** Pick people to send a message to. `onSend(person)` resolves when it went through. */
export function ForwardModal({ meId, partners, preview, onSend, onClose }) {
  const [q, setQ] = useState('');
  const [connections, setConnections] = useState([]);
  const [state, setState] = useState({}); // person id -> 'sending' | 'sent' | 'error'

  useEffect(() => { fetchMyConnections(meId).then((c) => setConnections(c.accepted.map((r) => r.other))).catch(() => {}); }, [meId]);

  const people = useMemo(() => {
    const seen = new Set();
    return [...partners, ...connections].filter((p) => p && !seen.has(p.id) && seen.add(p.id));
  }, [partners, connections]);
  const term = q.toLowerCase().trim();
  const shown = people.filter((p) => !term || p.full_name.toLowerCase().includes(term) || p.username.toLowerCase().includes(term));

  const send = async (p) => {
    if (state[p.id] === 'sending' || state[p.id] === 'sent') return;
    setState((s) => ({ ...s, [p.id]: 'sending' }));
    try { await onSend(p); setState((s) => ({ ...s, [p.id]: 'sent' })); } catch { setState((s) => ({ ...s, [p.id]: 'error' })); }
  };

  return (
    <UiModal title="Forward message" onClose={onClose} width={440} className="ma-fwd-modal">
      <div className="ma-fwd-preview"><span>Forwarding</span><p>{preview}</p></div>
      <input type="text" className="ma-fwd-search" placeholder="Search people" aria-label="Search people" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="ma-fwd-list">
        {shown.map((p) => {
          const st = state[p.id];
          return (
            <div className="ma-fwd-row" key={p.id}>
              <Avatar profile={p} />
              <div className="ma-fwd-who"><strong>{p.full_name}</strong><small>@{p.username}</small></div>
              <button type="button" className={`ma-send${st === 'sent' ? ' done' : ''}`} disabled={st === 'sending' || st === 'sent'} onClick={() => send(p)}>
                {st === 'sending' ? 'Sending…' : st === 'sent' ? 'Sent' : st === 'error' ? 'Try again' : 'Send'}
              </button>
            </div>
          );
        })}
        {!shown.length && <div className="ui-empty">{people.length ? 'No people found.' : 'Connect with people to forward messages to them.'}</div>}
      </div>
    </UiModal>
  );
}
