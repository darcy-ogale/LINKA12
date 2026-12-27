import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const Dots = (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
    <circle cx="5" cy="12" r="1.9" fill="currentColor" /><circle cx="12" cy="12" r="1.9" fill="currentColor" /><circle cx="19" cy="12" r="1.9" fill="currentColor" />
  </svg>
);

/**
 * The "..." beside a comment, like Facebook: it shows when you point at the comment, and opens a small menu with Edit and Delete.
 * Only the actions you are allowed to use are listed (you edit your own comment; you delete your own, or any comment on your post).
 * The menu is drawn on the page itself (a portal), so a post card can never cut it off.
 */
export default function CommentMenu({ canEdit, canDelete, onEdit, onDelete }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const menu = useRef(null);

  const close = (back) => { setOpen(false); setPos(null); if (back) btn.current?.focus(); };

  // put the menu under the dots (above them when there is no room below) and keep it on the screen
  useLayoutEffect(() => {
    if (!open || !btn.current || !menu.current) return;
    const b = btn.current.getBoundingClientRect();
    const m = menu.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = b.left - 14;
    left = Math.max(8, Math.min(left, vw - m.width - 8));
    let top = b.bottom + 6;
    if (top + m.height > vh - 8) top = Math.max(8, b.top - m.height - 6);
    setPos({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    menu.current?.querySelector('button')?.focus();
    const away = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) close(false); };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key === 'Tab') { close(false); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [...menu.current.querySelectorAll('button')];
        const at = items.indexOf(document.activeElement);
        items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const leave = () => close(false);
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', leave);
    window.addEventListener('scroll', leave, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', leave);
      window.removeEventListener('scroll', leave, true);
    };
  }, [open]);

  if (!canEdit && !canDelete) return null;
  const pick = (fn) => () => { close(false); fn(); };

  return (
    <>
      <button ref={btn} type="button" className="lk-cmore" aria-label="Comment actions" title="Edit or delete" aria-haspopup="menu" aria-expanded={open}
        onClick={() => (open ? close(false) : setOpen(true))}>{Dots}</button>
      {open && createPortal(
        <div ref={menu} className="lk-cmenu" role="menu" aria-label="Comment actions" style={{ left: pos ? pos.left : 0, top: pos ? pos.top : 0, visibility: pos ? 'visible' : 'hidden' }}>
          {canEdit && <button type="button" role="menuitem" className="lk-cmi" onClick={pick(onEdit)}>Edit</button>}
          {canDelete && <button type="button" role="menuitem" className="lk-cmi" onClick={pick(onDelete)}>Delete</button>}
        </div>,
        document.body,
      )}
    </>
  );
}
