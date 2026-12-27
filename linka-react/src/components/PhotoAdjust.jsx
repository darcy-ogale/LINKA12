import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import UiModal from './UiModal';

const MAX_ZOOM = 3;
const OUT_MAX = 512; // the finished picture is at most 512 x 512 (it is shown small everywhere)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * "Choose profile picture", like Facebook's: the photo you picked sits behind a round window. Drag the photo to move it, use the
 * slider (or the mouse wheel, or the + and - keys) to zoom, then Save. Only what is inside the circle is kept.
 *
 *   file     the image the person chose
 *   onSave   async (croppedFile) => void: upload it. The dialog stays open (and shows the error) if this throws.
 *   onCancel closes it
 *   busy     true while the parent is uploading
 */
export default function PhotoAdjust({ file, onSave, onCancel, busy = false }) {
  const [pic, setPic] = useState(null);        // { el, w, h, url } once the file has loaded
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(1);          // 1 = the photo just covers the circle
  const [centre, setCentre] = useState({ x: 0.5, y: 0.5 }); // the point of the photo in the middle of the circle (0..1 of its width / height)
  const [box, setBox] = useState({ w: 340, h: 300 });
  const [saving, setSaving] = useState(false);
  const stage = useRef(null);
  const drag = useRef(null);

  // load the chosen file
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    let alive = true;
    el.onload = () => { if (alive) setPic({ el, w: el.naturalWidth, h: el.naturalHeight, url }); };
    el.onerror = () => { if (alive) setError('That file could not be read as an image.'); };
    el.src = url;
    return () => { alive = false; URL.revokeObjectURL(url); };
  }, [file]);

  // the size of the stage (it shrinks on a small phone)
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return undefined;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pic]);

  // Escape closes only this dialog, not the Edit profile dialog under it
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onCancel?.(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  const D = Math.round(Math.min(box.w, box.h) * 0.86);          // the diameter of the round window
  const base = pic ? D / Math.min(pic.w, pic.h) : 1;             // photo pixels -> screen pixels when zoom is 1
  const scale = base * zoom;
  const dw = pic ? pic.w * scale : 0;                            // how big the photo is on screen
  const dh = pic ? pic.h * scale : 0;
  // the centre may not go so far that the circle would hang off the photo
  const cx = pic ? clamp(centre.x * dw, D / 2, dw - D / 2) : 0;
  const cy = pic ? clamp(centre.y * dh, D / 2, dh - D / 2) : 0;
  const left = box.w / 2 - cx;
  const top = box.h / 2 - cy;

  const moveBy = (dx, dy) => setCentre({ x: (cx - dx) / dw, y: (cy - dy) / dh });
  const zoomTo = (z) => {
    // keep what is in the circle where it is: store the (already limited) centre before the scale changes
    setCentre({ x: cx / dw, y: cy / dh });
    setZoom(clamp(z, 1, MAX_ZOOM));
  };

  const onDown = (e) => {
    if (!pic || e.button > 0) return;
    drag.current = { x: e.clientX, y: e.clientY, cx, cy };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not an active pointer: the move events still arrive */ }
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setCentre({ x: (d.cx - (e.clientX - d.x)) / dw, y: (d.cy - (e.clientY - d.y)) / dh });
  };
  const onUp = () => { drag.current = null; };

  // the mouse wheel zooms (a native listener, because React's wheel events can not be cancelled)
  const wheelRef = useRef(null);
  wheelRef.current = (e) => { e.preventDefault(); zoomTo(zoom - e.deltaY * 0.0015); };
  useEffect(() => {
    const el = stage.current;
    if (!el || !pic) return undefined;
    const h = (e) => wheelRef.current(e);
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, [pic]);

  const onKey = (e) => {
    const step = 12;
    if (e.key === 'ArrowLeft') moveBy(step, 0);
    else if (e.key === 'ArrowRight') moveBy(-step, 0);
    else if (e.key === 'ArrowUp') moveBy(0, step);
    else if (e.key === 'ArrowDown') moveBy(0, -step);
    else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.1);
    else if (e.key === '-' || e.key === '_') zoomTo(zoom - 0.1);
    else return;
    e.preventDefault();
  };

  const save = async () => {
    if (!pic || saving || busy) return;
    setSaving(true);
    setError('');
    try {
      const side = Math.min(pic.w, pic.h) / zoom;                // the square of the photo inside the circle, in photo pixels
      const sx = (cx / dw) * pic.w - side / 2;
      const sy = (cy / dh) * pic.h - side / 2;
      const out = clamp(Math.round(side), 128, OUT_MAX);
      const keepsAlpha = file.type === 'image/png' || file.type === 'image/gif';
      const type = keepsAlpha ? 'image/png' : 'image/jpeg';
      const c = document.createElement('canvas');
      c.width = out; c.height = out;
      const g = c.getContext('2d');
      if (!keepsAlpha) { g.fillStyle = '#fff'; g.fillRect(0, 0, out, out); } // a transparent WebP must not turn black
      g.imageSmoothingQuality = 'high';
      g.drawImage(pic.el, sx, sy, side, side, 0, 0, out, out);
      const blob = await new Promise((res) => c.toBlob(res, type, 0.92));
      if (!blob) throw new Error('The picture could not be prepared. Try another one.');
      await onSave(new File([blob], keepsAlpha ? 'profile.png' : 'profile.jpg', { type }));
    } catch (e) {
      setError(e?.message || 'The picture could not be saved.');
    }
    setSaving(false);
  };

  const working = saving || busy;
  const pct = Math.round(((zoom - 1) / (MAX_ZOOM - 1)) * 100);

  return (
    <UiModal title="Choose profile picture" onClose={onCancel} className="pa-modal" overlayClass="pa-overlay">
      <div className="pa">
        {!pic && !error && <div className="pa-load">Opening your photo…</div>}
        {pic && (
          <>
            <div
              className="pa-stage" ref={stage} tabIndex={0} role="group"
              aria-label="Adjust your photo. Drag it to move it. Use the arrow keys to move it and plus and minus to zoom."
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey}
            >
              <img
                src={pic.url} alt="" draggable="false"
                style={{ width: dw, height: dh, transform: `translate(${left}px, ${top}px)` }}
              />
              <i className="pa-ring" aria-hidden="true" style={{ width: D, height: D }} />
            </div>

            <div className="pa-zoom">
              <button type="button" className="pa-step" aria-label="Zoom out" onClick={() => zoomTo(zoom - 0.2)} disabled={zoom <= 1}>−</button>
              <input
                type="range" min="1" max={MAX_ZOOM} step="0.01" value={zoom} aria-label="Zoom"
                aria-valuetext={`${pct} percent`}
                onChange={(e) => zoomTo(Number(e.target.value))}
              />
              <button type="button" className="pa-step" aria-label="Zoom in" onClick={() => zoomTo(zoom + 0.2)} disabled={zoom >= MAX_ZOOM}>+</button>
            </div>

            <p className="pa-note">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></svg>
              Your profile picture is public.
            </p>
          </>
        )}
        {error && <p className="lk-field-err" role="alert">{error}</p>}
        <div className="ui-actions pa-actions">
          <button type="button" className="ui-btn" onClick={onCancel} disabled={working}>Cancel</button>
          <button type="button" className="ui-btn primary" onClick={save} disabled={!pic || working}>{working ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </UiModal>
  );
}
