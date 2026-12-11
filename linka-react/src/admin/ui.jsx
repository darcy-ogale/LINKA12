import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { activeAgo, timeAgoLong } from '../lib/format';
import { BADGES, SEVERITY, adminDb } from './db';

/* ---------- icons (24px line icons) ---------- */
const PATHS = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  users: 'M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.6a3.5 3.5 0 0 1 0 6.8',
  flag: 'M5 21V4M5 4h11l-1.5 4L16 12H5',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  shield: 'M12 3l7 3v6c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6z',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5',
  back: 'M15 18l-6-6 6-6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  chat: 'M7.9 20A9 9 0 1 0 4 16.1L2 22Z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 7h16M4 12h16M4 17h16',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1.5 1.5 0 1 0 0-.01',
  // what people do (the small icon on a picture in the activity list)
  thumb: 'M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 3 2l-1 4h5.5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.3 20H7',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  login: 'M10 17l5-5-5-5M15 12H3M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4',
  userplus: 'M15 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-4A3.5 3.5 0 0 0 4 18.5V20M9.5 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19 8v6M16 11h6',
  user: 'M18 20v-1.5a4 4 0 0 0-4-4h-4a4 4 0 0 0-4 4V20M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  ring: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  share: 'M14 5l6 6-6 6M20 11h-9a7 7 0 0 0-7 7',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
};
export const Icon = ({ name, size = 20, stroke = 1.8 }) => (
  <svg className="adm-ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

/** The address itself if it is a web address (or, with pictures, an image data address); otherwise null. */
function safeUrl(src, picture) {
  try {
    const url = new URL(src, window.location.origin);
    if (['https:', 'http:', 'blob:'].includes(url.protocol)) return url.href;
    if (picture && url.protocol === 'data:' && /^data:image\//i.test(src)) return src;
  } catch { /* not an address */ }
  return null;
}

/**
 * A photo that opens full size in a new tab. Its address comes from what people saved, so it is checked
 * first: a stored javascript: address must never run inside the admin panel.
 */
export function Photo({ src, alt, className, loading, onLoad, children }) {
  const view = safeUrl(src, true);
  const open = safeUrl(src, false);
  const pic = view
    ? <img src={view} alt={alt} loading={loading} onLoad={onLoad} onError={onLoad} />
    : <span className="adm-photo-bad">Photo can't be shown</span>;
  if (!open) return <span className={className}>{pic}{children}</span>;
  return <a href={open} target="_blank" rel="noreferrer" className={className}>{pic}{children}</a>;
}

/** A picture's address if it is safe to show (for cover photos), otherwise null. */
export const safeImage = (src) => (src ? safeUrl(src, true) : null);

/* ---------- people ---------- */
export function Avatar({ src, name, size = 36 }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  const url = src ? safeUrl(src, true) : null;
  if (url) return <img className="adm-av" src={url} alt="" style={style} loading="lazy" />;
  return <span className="adm-av adm-av-letter" style={style} aria-hidden="true">{(name || '?').trim().charAt(0).toUpperCase()}</span>;
}

/**
 * A picture with a small coloured icon in its corner saying what happened, like Facebook's notifications.
 * The sentence next to it always says it in words too; the icon only helps the eye.
 */
export function ActionAvatar({ src, name, size = 40, icon, tone = 'slate' }) {
  return (
    <span className="adm-actav" style={{ width: size, height: size }}>
      <Avatar src={src} name={name} size={size} />
      {icon && <span className={`adm-actbadge adm-tone-${tone}`}><Icon name={icon} size={11} stroke={2.4} /></span>}
    </span>
  );
}

export function BadgeIcons({ badges }) {
  const mine = BADGES.filter((b) => (badges || []).includes(b.key));
  if (!mine.length) return null;
  return (
    <span className="adm-badges">
      {mine.map((b) => <img key={b.key} src={b.img} alt={`${b.label} badge`} title={b.label} />)}
    </span>
  );
}

/** Avatar + name + @username, linking to the person's page in the panel. */
export function Person({ id, name, username, avatar, badges, size = 36, sub }) {
  const body = (
    <>
      <Avatar src={avatar} name={name || username} size={size} />
      <span className="adm-person-text">
        <span className="adm-person-name">{name || 'Deleted account'}<BadgeIcons badges={badges} /></span>
        <span className="adm-person-sub">{sub ?? (username ? `@${username}` : '')}</span>
      </span>
    </>
  );
  if (!id || !username) return <span className="adm-person">{body}</span>;
  return <Link className="adm-person" to={`/admin/users/${id}`}>{body}</Link>;
}

/** An inline link to a person by name. */
export const PersonLink = ({ id, name, username }) => (
  id && username ? <Link className="adm-link" to={`/admin/users/${id}`}>{name || `@${username}`}</Link> : <span>{name || 'someone'}</span>
);

/* ---------- page title ---------- */
export function PageHead({ title, text, children }) {
  return (
    <div className="adm-head">
      <div><h1>{title}</h1>{text && <p className="adm-muted">{text}</p>}</div>
      {children && <div className="adm-head-actions">{children}</div>}
    </div>
  );
}

/* ---------- status ---------- */
// A pill always says what it means in words; the colour only backs it up.
export const Pill = ({ tone = 'gray', children, title }) => (
  <span className={`adm-pill adm-pill-${tone}`} title={title}><i aria-hidden="true" />{children}</span>
);

/* ---------- who has LINKA open right now ---------- */
const OnlineContext = createContext(new Set());

/**
 * The people who have LINKA open right now: the app's own live list, the same one that shows "Active now" in chats.
 * The panel only listens to it: the admin is never added to it.
 */
export function OnlineProvider({ children }) {
  const [ids, setIds] = useState(() => new Set());
  useEffect(() => {
    const ch = adminDb.channel('linka-presence');
    ch.on('presence', { event: 'sync' }, () => setIds(new Set(Object.keys(ch.presenceState()))));
    ch.subscribe();
    return () => { adminDb.removeChannel(ch); };
  }, []);
  return <OnlineContext.Provider value={ids}>{children}</OnlineContext.Provider>;
}

// The app notes the time every minute while LINKA is on screen, so a time this recent means they're on it now
// (it also covers a moment when the live list isn't connected).
const ONLINE_WINDOW = 150000;

/** Deactivated, or whether they're on LINKA right now: "Active now" / "Offline" (hover: when they last were). */
export function StatusPill({ deactivatedAt, id, lastActiveAt }) {
  const online = useContext(OnlineContext);
  if (deactivatedAt) return <Pill tone="red">Deactivated</Pill>;
  const recent = lastActiveAt && Date.now() - new Date(lastActiveAt).getTime() < ONLINE_WINDOW;
  if (online.has(id) || recent) return <Pill tone="green" title="Has LINKA open now">Active now</Pill>;
  const last = lastActiveAt ? (activeAgo(lastActiveAt) || `Last active ${fullDate(lastActiveAt)}`) : 'Not on LINKA recently';
  return <Pill tone="gray" title={last}>Offline</Pill>;
}
export const SeverityPill = ({ severity }) => (
  <Pill tone={severity === 'high' ? 'red' : severity === 'medium' ? 'amber' : 'gray'}>{SEVERITY[severity] || severity}</Pill>
);

/* ---------- time ---------- */
export const fullDate = (ts) => (ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const When = ({ at, empty = '—' }) => (
  at ? <time dateTime={at} title={fullDate(at)}>{timeAgoLong(at)}</time> : <span className="adm-muted">{empty}</span>
);

/* ---------- states ---------- */
export const Loading = ({ text = 'Loading…' }) => <div className="adm-state" role="status"><span className="adm-spin" />{text}</div>;
export const Empty = ({ title, text, icon = 'check' }) => (
  <div className="adm-state adm-empty">
    <span className="adm-empty-ic" aria-hidden="true"><Icon name={icon} size={22} /></span>
    <strong>{title}</strong>{text && <span>{text}</span>}
  </div>
);
export const ErrorNote = ({ text, onRetry }) => (
  <div className="adm-error" role="alert">
    <span>{text}</span>
    {onRetry && <button type="button" className="adm-btn adm-btn-small" onClick={onRetry}>Try again</button>}
  </div>
);

/* ---------- toasts ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }) {
  const [items, setItems] = useState([]);
  const show = useCallback((text, tone = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setItems((l) => [...l, { id, text, tone }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), 3800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="adm-toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`adm-toast adm-toast-${t.tone}`}><Icon name={t.tone === 'error' ? 'x' : 'check'} size={18} />{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- dialogs ---------- */
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => { // once, when it opens: focus inside it, and give the focus back when it closes
    const prev = document.activeElement;
    const box = ref.current;
    (box.querySelector('[data-autofocus]') || box.querySelector('textarea, input, select, button'))?.focus();
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); }
      if (e.key === 'Tab') { // keep the keyboard inside the dialog
        const f = [...box.querySelectorAll('button, [href], input, select, textarea')].filter((el) => !el.disabled);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    box.addEventListener('keydown', key);
    return () => { box.removeEventListener('keydown', key); prev?.focus?.(); };
  }, []);
  return (
    <div className="adm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={`adm-modal${wide ? ' adm-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="adm-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Asks for a written reason before an action (deactivating, opening a chat, removing a post…).
 * onSubmit(reason) may throw: the error is shown in the dialog and it stays open.
 */
export function ReasonDialog({ title, text, label = 'Reason', placeholder, confirm, danger = false, optional = false, onSubmit, onClose }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fieldId = useId();
  const ok = optional || reason.trim().length >= 3;
  const submit = async (e) => {
    e.preventDefault();
    if (!ok) { setErr('Write a short reason (at least 3 characters).'); return; }
    setBusy(true); setErr('');
    try { await onSubmit(reason.trim()); } catch (ex) { setErr(ex.message || String(ex)); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form className="adm-form" onSubmit={submit}>
        {text && <p className="adm-modal-text">{text}</p>}
        <label htmlFor={fieldId}>{label}{optional && <span className="adm-muted"> (optional)</span>}</label>
        <textarea id={fieldId} data-autofocus rows={3} maxLength={500} value={reason} placeholder={placeholder}
          onChange={(e) => { setReason(e.target.value); setErr(''); }} />
        {err && <p className="adm-field-error" role="alert">{err}</p>}
        <div className="adm-modal-actions">
          <button type="button" className="adm-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className={`adm-btn ${danger ? 'adm-btn-danger' : 'adm-btn-primary'}`} disabled={busy}>{busy ? 'Working…' : confirm}</button>
        </div>
      </form>
    </Modal>
  );
}

/** A yes / no question before an action. onConfirm may throw: the error is shown and the dialog stays open. */
export function ConfirmDialog({ title, text, confirm, danger = false, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { await onConfirm(); } catch (ex) { setErr(ex.message || String(ex)); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      {text && <p className="adm-modal-text">{text}</p>}
      {err && <p className="adm-field-error" role="alert">{err}</p>}
      <div className="adm-modal-actions">
        <button type="button" className="adm-btn" onClick={onClose}>Cancel</button>
        <button type="button" data-autofocus className={`adm-btn ${danger ? 'adm-btn-danger' : 'adm-btn-primary'}`} disabled={busy} onClick={go}>{busy ? 'Working…' : confirm}</button>
      </div>
    </Modal>
  );
}
