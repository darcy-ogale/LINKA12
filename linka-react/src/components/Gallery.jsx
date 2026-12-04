import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** Photo grid for a post + full-screen viewer (original .lk-gallery / #lk-lb design). */
export default function Gallery({ images = [] }) {
  const [open, setOpen] = useState(null);
  if (!images.length) return null;
  const n = Math.min(images.length, 4);
  return (
    <>
      <div className={`lk-gallery n${n}`}>
        {images.slice(0, 4).map((src, i) => (
          <button key={src} type="button" className="lk-cell" onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1}`}>
            <img src={src} alt={`Post photo ${i + 1}`} loading="lazy" />
            {i === 3 && images.length > 4 && <span className="lk-more">+{images.length - 4}</span>}
          </button>
        ))}
      </div>
      {open !== null && <Lightbox images={images} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function Lightbox({ images, start = 0, onClose }) {
  const [i, setI] = useState(start);
  const go = (d) => setI((x) => (x + d + images.length) % images.length);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return createPortal(
    <div id="lk-lb" className={`open${images.length < 2 ? ' single' : ''}`} onClick={(e) => { if (!e.target.matches('img')) onClose(); }}>
      <button type="button" className="lb-x" aria-label="Close" onClick={onClose}>✕</button>
      <button type="button" className="lb-p" aria-label="Previous" onClick={(e) => { e.stopPropagation(); go(-1); }}>‹</button>
      <img alt="" src={images[i]} />
      <button type="button" className="lb-n" aria-label="Next" onClick={(e) => { e.stopPropagation(); go(1); }}>›</button>
      <span className="lb-c">{i + 1} / {images.length}</span>
    </div>,
    document.body,
  );
}
