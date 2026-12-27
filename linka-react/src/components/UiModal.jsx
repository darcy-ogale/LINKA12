import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** Dialog built from the original ui.css classes (.ui-overlay / .ui-modal / .ui-head / .ui-body). */
export default function UiModal({ title, onClose, children, width, className = '', overlayClass = '', headless = false }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setOpen(true));
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return createPortal(
    <div className={`ui-overlay${open ? ' open' : ''}${overlayClass ? ` ${overlayClass}` : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`ui-modal ${className}`} role="dialog" aria-modal="true" aria-label={title} style={width ? { width: Math.min(width, 9999) } : undefined}>
        {!headless && (
          <div className="ui-head">
            <h2>{title}</h2>
            <button type="button" className="ui-close" aria-label="Close" onClick={onClose}>×</button>
          </div>
        )}
        <div className="ui-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
