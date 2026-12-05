import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStyles } from '../hooks/useStyles';
import photosCss from '../styles/photos.css?inline';
import { initialOf } from './Avatar';

const CAPTION = { avatar: 'Profile picture', cover: 'Cover photo', post: 'Photo from a post' };
const when = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * Full-screen photo viewer: previous / next (buttons, arrow keys, swipe), who and when, and for your own
 * profile pictures and covers "Make profile picture" / "Make cover photo" and "Delete".
 * `items` come from services/photos.js; the parent owns the list, so it updates live after a delete.
 */
export default function PhotoViewer({ items, start = 0, owner, isMe, busy, onClose, onMakeCurrent, onDelete, onOpenPost }) {
  useStyles([photosCss]);
  const [i, setI] = useState(start);
  const [broken, setBroken] = useState({});
  const closeRef = useRef(null);
  const swipe = useRef(null);
  const n = items.length;
  const idx = Math.max(0, Math.min(i, n - 1));
  const it = items[idx];

  const go = (d) => setI(() => (n ? (idx + d + n) % n : 0));
  const latest = useRef({});
  latest.current = { go, onClose, n };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') latest.current.onClose();
      else if (e.key === 'ArrowRight') latest.current.go(1);
      else if (e.key === 'ArrowLeft') latest.current.go(-1);
    };
    window.addEventListener('keydown', onKey);
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (before && before.focus) before.focus();
    };
  }, []);

  // everything was deleted
  useEffect(() => { if (!n) onClose(); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  // warm up the next photo
  useEffect(() => {
    if (n > 1) { const next = new Image(); next.src = items[(idx + 1) % n].url; }
  }, [idx, n, items]);

  if (!it) return null;
  const canMake = isMe && !it.current && (it.kind === 'avatar' || it.kind === 'cover');
  const canDelete = canMake && Boolean(it.historyId);
  const caption = [CAPTION[it.kind], when(it.date)].filter(Boolean).join(' · ');

  return createPortal(
    <div className="pv" role="dialog" aria-modal="true" aria-label={`${CAPTION[it.kind]} by ${owner.full_name}`}>
      <div className="pv-top">
        <button type="button" className="pv-x" ref={closeRef} aria-label="Close photo viewer" onClick={onClose}>✕</button>
        <div className="pv-who">
          <span className="pv-av">{owner.avatar_url ? <img src={owner.avatar_url} alt="" /> : initialOf(owner)}</span>
          <span className="pv-who-text">
            <strong>{owner.full_name}</strong>
            <small>{caption}{it.current && <em className="pv-cur">Current</em>}</small>
          </span>
        </div>
      </div>

      <div
        className="pv-stage"
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        onTouchStart={(e) => { swipe.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (swipe.current === null || n < 2) return;
          const dx = e.changedTouches[0].clientX - swipe.current;
          swipe.current = null;
          if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        }}
      >
        {n > 1 && <button type="button" className="pv-nav prev" aria-label="Previous photo" onClick={() => go(-1)}>‹</button>}
        {broken[it.url]
          ? <p className="pv-broken">This photo could not be loaded.</p>
          : <img key={it.url} src={it.url} alt={`${CAPTION[it.kind]}${it.date ? ` from ${when(it.date)}` : ''}`} onError={() => setBroken((b) => ({ ...b, [it.url]: true }))} />}
        {n > 1 && <button type="button" className="pv-nav next" aria-label="Next photo" onClick={() => go(1)}>›</button>}
      </div>

      <div className="pv-bar">
        <span className="pv-count" aria-live="polite">{idx + 1} / {n}</span>
        <div className="pv-actions">
          {it.kind === 'post' && it.postId && <button type="button" className="pv-btn" onClick={() => onOpenPost(it)}>View post</button>}
          {canMake && (
            <button type="button" className="pv-btn primary" disabled={busy} onClick={() => onMakeCurrent(it)}>
              {it.kind === 'avatar' ? 'Make profile picture' : 'Make cover photo'}
            </button>
          )}
          {canDelete && <button type="button" className="pv-btn danger" disabled={busy} onClick={() => onDelete(it)}>Delete photo</button>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
