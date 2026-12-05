import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStyles } from '../hooks/useStyles';
import audienceCss from '../styles/audience.css?inline';
import AudienceIcon, { AUDIENCES } from './AudienceIcon';

const MENU_W = 290;

/**
 * "Who can see this": a button showing the current audience with its icon, and a list below it with an icon, a name and
 * a short line for each choice (like Facebook). It replaces a <select>, which cannot show icons.
 * variant "block" makes the button fill its row (forms); the default is a small pill (next to a name).
 */
export default function AudiencePicker({ value, onChange, id, label = 'Audience', variant }) {
  useStyles([audienceCss]);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const menu = useRef(null);
  const cur = AUDIENCES.find((a) => a.key === value) || AUDIENCES[0];

  const close = useCallback((refocus) => { setOpen(false); if (refocus) btn.current?.focus(); }, []);

  // below the button, or above it when there is no room; never off the sides of the screen
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - MENU_W - 8));
    const below = window.innerHeight - r.bottom;
    setPos(below < 230 && r.top > below ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
  }, [open]);

  // the chosen one takes focus when the list opens
  useEffect(() => {
    if (open && pos) menu.current?.querySelector('[aria-selected="true"]')?.focus();
  }, [open, pos]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) close(false); };
    const shut = (e) => { if (!menu.current?.contains(e.target)) close(false); };
    document.addEventListener('pointerdown', away);
    window.addEventListener('scroll', shut, true);
    window.addEventListener('resize', shut);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('scroll', shut, true); window.removeEventListener('resize', shut); };
  }, [open, close]);

  const choose = (key) => { if (key !== value) onChange(key); close(true); };

  const onMenuKey = (e) => {
    const items = [...menu.current.querySelectorAll('[role="option"]')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); } // not the dialog behind it
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
    else if (e.key === 'Tab') close(false);
  };

  return (
    <>
      <button ref={btn} id={id} type="button" className={`audp${variant === 'block' ? ' block' : ''}${open ? ' open' : ''}`}
        aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${cur.label}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}>
        <AudienceIcon kind={cur.key} size={variant === 'block' ? 18 : 14} decorative />
        <span>{cur.label}</span>
        <svg className="audp-chev" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style={{ width: 14, height: 14, flex: 'none', fill: 'currentColor', stroke: 'none' }}><path d="M7 10l5 5 5-5z" /></svg>
      </button>
      {open && createPortal(
        <div ref={menu} className="audp-menu" role="listbox" aria-label={label} style={pos ? { ...pos, width: MENU_W } : { visibility: 'hidden' }} onKeyDown={onMenuKey}
          onMouseDown={(e) => e.stopPropagation()}>
          {AUDIENCES.map((a) => (
            <button key={a.key} type="button" role="option" aria-selected={a.key === cur.key} className={`audp-opt${a.key === cur.key ? ' on' : ''}`} onClick={() => choose(a.key)}>
              <AudienceIcon kind={a.key} size={26} decorative />
              <span className="audp-txt"><b>{a.label}</b><small>{a.desc}</small></span>
              <i className="audp-radio" aria-hidden="true" />
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
