import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { usePosting } from '../hooks/usePosting';
import { discardPosting, retryPosting } from '../lib/posting';
import { friendlyError } from '../lib/format';
import { AvatarImg } from './Avatar';

/**
 * What you see when you tap the "Sharing…" card: your story dimmed behind "Posting story…", like Facebook.
 * It closes by itself when the story is up. If it could not be sent: Try again / Discard.
 */
export default function PostingScreen({ id, onClose, onAdd }) {
  const { profile } = useAuth();
  const items = usePosting();
  const it = items.find((x) => x.id === id);

  useEffect(() => { if (!it) onClose(); }, [it, onClose]);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  if (!it) return null;

  const failed = it.status === 'failed';
  const p = it.preview || {};
  return createPortal(
    <div className="pst" role="dialog" aria-modal="true" aria-label={failed ? 'Story not shared' : 'Posting story'} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pst-head">
        <span className="pst-av"><AvatarImg profile={profile} /></span>
        <b>{profile.full_name}</b>
        <small>{failed ? 'Not shared' : 'Just now'}</small>
        <button type="button" className="pst-x" aria-label="Close" onClick={onClose}>✕</button>
      </div>

      <div className="pst-stage">
        <div className="pst-media">
          {it.kind === 'photo' && p.url && <img src={p.url} alt="" />}
          {it.kind === 'video' && p.url && <video src={`${p.url}#t=0.1`} muted playsInline preload="metadata" />}
          {it.kind === 'text' && <div className="pst-text" style={{ background: `linear-gradient(135deg,${p.bg?.[0]},${p.bg?.[1]})` }}>{p.text}</div>}
          <div className="pst-veil" />
        </div>
        <div className="pst-msg">
          {failed ? (
            <>
              <strong>Couldn&apos;t share your story</strong>
              <span>{friendlyError(it.error)}</span>
              <div className="pst-actions">
                <button type="button" className="pst-btn pri" onClick={() => retryPosting(id)}>Try again</button>
                <button type="button" className="pst-btn" onClick={() => { discardPosting(id); }}>Discard</button>
              </div>
            </>
          ) : (
            <>
              <i className="pst-spin" aria-hidden="true" />
              <strong>Posting story…</strong>
              <span>Keep LINKA open while your upload finishes.</span>
            </>
          )}
        </div>
      </div>

      {onAdd && (
        <button type="button" className="pst-add" onClick={onAdd}>
          <span aria-hidden="true">+</span>
          Add new
        </button>
      )}
    </div>,
    document.body,
  );
}
