import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { startPosting } from '../lib/posting';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { IMAGE_TYPES, VIDEO_TYPES } from '../services/storage';
import { AvatarImg } from './Avatar';
import { friendlyError } from '../lib/format';

const BGS = [['#1264e8', '#6aa9ff'], ['#7c3aed', '#ec4899'], ['#0f766e', '#34d399'], ['#f97316', '#facc15'], ['#111827', '#4b5563'], ['#be123c', '#fb7185'], ['#0ea5e9', '#a78bfa'], ['#16a34a', '#bef264']];
const MAX_STORY_SECONDS = 60; // length of the part that plays in the story
const MAX_SOURCE_SECONDS = 600; // longest video you can pick (then trim it down)
const MAX_VIDEO_MB = 50;
const FRAMES = 22;
const START_VIEW = { zoom: 1, rotation: 0, x: 0, y: 0 };

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const svg = (children, size = 20, extra = {}) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...extra}>{children}</svg>
);
const IcoPhoto = svg(<><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="12" cy="12" r="3.2" /></>, 22, { stroke: '#1c1e21' });
const IcoX = svg(<path d="M6 6l12 12M18 6L6 18" />, 20, { strokeWidth: 2.4 });
const IcoGear = (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z" /></svg>
);
const IcoMusic = svg(<><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>);
const IcoClock = svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
const IcoScissors = svg(<><circle cx="6" cy="6" r="2.6" /><circle cx="6" cy="18" r="2.6" /><path d="M8.2 7.5L20 18M8.2 16.5L20 6" /></>);
const IcoCaption = svg(<><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 11h3M7 15h6M14 11h3" /></>);
const IcoSpark = svg(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />);
const IcoAI = svg(<><path d="M20 12.5V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h5" /><path d="M18 2.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="currentColor" strokeWidth="1.2" /></>, 26);
const IcoUsers = svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.4-3.2 2.7-5 5.5-5s5.1 1.8 5.5 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.2c2.4.1 4 1.6 4.3 4.3" /></>, 14);
const IcoCheck = svg(<path d="M5 12.5l4.5 4.5L19 7.5" />, 20, { strokeWidth: 2.6 });
const IcoMinus = svg(<path d="M6 12h12" />, 18, { strokeWidth: 2.6 });
const IcoPlus = svg(<path d="M12 6v12M6 12h12" />, 18, { strokeWidth: 2.6 });
const IcoRotate = svg(<><path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20 4v5h-5" /></>, 18);
const IcoCamera = svg(<><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.3-2h6l1.3 2h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" /><circle cx="12" cy="12.5" r="3.4" /></>, 28);
const IcoLock = svg(<><rect x="5" y="11" width="14" height="9.5" rx="2.2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>, 26);
const IcoSend = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 11.2L20.5 3.5 13.2 21l-2.4-7.6z" fill="currentColor" /></svg>;
const IcoGallery = svg(<><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="10" r="1.7" /><path d="M21 16l-5-4.5L8 19" /></>, 34);
const IcoChevron = svg(<path d="M6 9l6 6 6-6" />, 18);
const IcoPlay = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor" /></svg>;
const IcoPause = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" /></svg>;
const IcoSound = svg(<><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></>, 18);
const IcoMuted = svg(<><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" /><path d="M17 9.5l4 5M21 9.5l-4 5" /></>, 18);

/** Word-wrap `text` into lines no wider than maxWidth with the font currently set on ctx. */
function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth || !line) {
        // a single very long word: break it by characters
        if (!line && ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) { lines.push(chunk); chunk = ch; } else chunk += ch;
          }
          line = chunk;
        } else line = test;
      } else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}

/** The photo as it is saved: blurred fill, the picture (zoom / move / rotate), then the text and time on top. */
function paintPhoto(ctx, W, H, img, view, { text, time }) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#18191a';
  ctx.fillRect(0, 0, W, H);
  const cover = Math.max(W / img.width, H / img.height) * 1.25;
  ctx.save();
  if ('filter' in ctx) ctx.filter = `blur(${Math.round(W * 0.06)}px)`;
  ctx.drawImage(img, W / 2 - (img.width * cover) / 2, H / 2 - (img.height * cover) / 2, img.width * cover, img.height * cover);
  ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.fillRect(0, 0, W, H);

  const turned = view.rotation % 180 !== 0;
  const scale = Math.min(W / (turned ? img.height : img.width), H / (turned ? img.width : img.height)) * view.zoom;
  ctx.save();
  ctx.translate(W / 2 + view.x * W, H / 2 + view.y * H);
  ctx.rotate((view.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();

  if (time) {
    const size = Math.round(W * 0.05);
    ctx.save();
    ctx.font = `700 ${size}px Inter,Arial,sans-serif`;
    const w = ctx.measureText(time).width + size * 1.6;
    const h = size * 1.9;
    const x = (W - w) / 2;
    const y = H * 0.12;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, h / 2) : ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(time, W / 2, y + h / 2 + 1);
    ctx.restore();
  }

  if (text) {
    const size = Math.round(W * 0.085);
    ctx.save();
    ctx.font = `800 ${size}px Inter,Arial,sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = size * 0.25;
    const lines = wrapLines(ctx, text, W * 0.85);
    const lh = size * 1.25;
    lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * lh));
    ctx.restore();
  }
}

/** Length of a video in seconds (also works for recordings that don't state their length). */
const readDuration = (url) => new Promise((resolve) => {
  const v = document.createElement('video');
  v.preload = 'metadata';
  v.muted = true;
  const t = setTimeout(() => done(NaN), 15000);
  function done(d) { clearTimeout(t); v.removeAttribute('src'); v.load(); resolve(d); }
  v.onerror = () => done(NaN);
  v.onloadedmetadata = () => {
    if (v.duration === Infinity) {
      v.ontimeupdate = () => { v.ontimeupdate = null; done(v.duration); };
      v.currentTime = 1e101;
    } else done(v.duration);
  };
  v.src = url;
});

const timeNow = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function Switch({ on, onChange, label, id }) {
  return <button type="button" id={id} role="switch" aria-checked={on} aria-label={label} className={`mdf-sw${on ? ' on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}

/** Full-screen "Create story" (My Day): photo, video or text. Stories vanish after 24 hours. */
export default function StoryCreator({ onClose, onCreated }) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [mode, setMode] = useState(null); // 'photo' | 'video' | 'text'
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState('');
  const [photo, setPhoto] = useState(null); // decoded picture, drawn on the canvas
  const [view, setView] = useState(START_VIEW);
  const [grabbing, setGrabbing] = useState(false);
  const [text, setText] = useState('');
  const [textOn, setTextOn] = useState(false);
  const [timeOn, setTimeOn] = useState(false);
  const [time, setTime] = useState('');
  const [altOpen, setAltOpen] = useState(false);
  const [alt, setAlt] = useState('');
  const [capOpen, setCapOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [aiLabel, setAiLabel] = useState(false);
  const [bg, setBg] = useState(0);
  const [duration, setDuration] = useState(0);
  const [range, setRange] = useState({ from: 0, to: 0 });
  const [frames, setFrames] = useState([]);
  const [play, setPlay] = useState({ at: 0, playing: true });
  const [muted, setMuted] = useState(false); // a video starts with its sound on, like it will for the people watching
  const [trimOpen, setTrimOpen] = useState(false); // the trim bar only opens when you choose "Trim video"
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const phone = useMediaQuery('(max-width: 800px)'); // phones get the Facebook-style screens below, computers the two-column editor
  const [sheet, setSheet] = useState(false);          // the "Privacy" sheet behind the gear (phone)
  const [typing, setTyping] = useState(false);        // the keyboard is up on the text story (phone)
  const [vv, setVv] = useState({ h: 0, top: 0 });     // the part of the screen not covered by the keyboard (phone)
  const fileRef = useRef(null);
  const camRef = useRef(null);
  const textRef = useRef(null);
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const strip = useRef(null);
  const drag = useRef(null);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  // phone: keep the screen exactly as tall as what the keyboard leaves free, so Share now stays visible above it
  useEffect(() => {
    const vp = window.visualViewport;
    if (!phone || !vp) return undefined;
    const read = () => setVv({ h: Math.round(vp.height), top: Math.round(vp.offsetTop) });
    read();
    vp.addEventListener('resize', read);
    vp.addEventListener('scroll', read);
    return () => { vp.removeEventListener('resize', read); vp.removeEventListener('scroll', read); };
  }, [phone]);

  // phone: the text story grows with what you type
  useEffect(() => {
    const el = textRef.current;
    if (!phone || mode !== 'text' || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text, phone, mode, vv.h]);

  // repaint the photo preview whenever something about it changes
  const overlay = { text: textOn ? text.trim() : '', time: timeOn ? time : '' };
  useEffect(() => {
    if (mode !== 'photo' || !photo || !canvasRef.current) return;
    const c = canvasRef.current;
    paintPhoto(c.getContext('2d'), c.width, c.height, photo, view, overlay);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // thumbnails along the trim bar: made only once you open "Trim video", and kept if you close it again
  const framesDone = useRef('');
  useEffect(() => {
    if (mode !== 'video' || !url || !duration || !trimOpen || framesDone.current === url) return undefined;
    let cancelled = false;
    setFrames([]);
    (async () => {
      const v = document.createElement('video');
      v.muted = true;
      v.preload = 'auto';
      v.src = url;
      await new Promise((resolve) => { v.onloadeddata = resolve; v.onerror = resolve; setTimeout(resolve, 4000); });
      for (let i = 0; i < FRAMES && !cancelled; i += 1) {
        await new Promise((resolve) => {
          v.onseeked = resolve;
          setTimeout(resolve, 2000);
          v.currentTime = Math.min(duration - 0.05, ((i + 0.5) / FRAMES) * duration);
        });
        const small = document.createElement('canvas');
        small.width = 64;
        small.height = Math.round((64 * (v.videoHeight || 16)) / (v.videoWidth || 9)) || 114;
        try {
          small.getContext('2d').drawImage(v, 0, 0, small.width, small.height);
          if (!cancelled) setFrames((list) => [...list, small.toDataURL('image/jpeg', 0.6)]);
        } catch { /* a frame that can't be read is just skipped */ }
      }
      v.removeAttribute('src');
      v.load();
      if (!cancelled) framesDone.current = url;
    })();
    return () => { cancelled = true; };
  }, [mode, url, duration, trimOpen]);

  const reset = () => {
    setMode(null); setFile(null); setUrl(''); setPhoto(null); setView(START_VIEW);
    setText(''); setTextOn(false); setTimeOn(false); setAltOpen(false); setAlt('');
    setCapOpen(false); setTrimOpen(false); setCaption(''); setAiLabel(false); setDuration(0); setFrames([]); setMsg(''); setTyping(false);
  };

  const onFile = async (f) => {
    if (!f) return;
    setMsg('');
    if (IMAGE_TYPES.includes(f.type)) {
      const u = URL.createObjectURL(f);
      const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = u; });
      if (!img) { URL.revokeObjectURL(u); setMsg('That picture could not be read.'); return; }
      setFile(f); setUrl(u); setPhoto(img); setView(START_VIEW); setMode('photo');
    } else if (VIDEO_TYPES.includes(f.type)) {
      if (f.size > MAX_VIDEO_MB * 1024 * 1024) { setMsg(`That video is too large (max ${MAX_VIDEO_MB} MB).`); return; }
      setMsg('Processing video…');
      const u = URL.createObjectURL(f);
      const dur = await readDuration(u);
      if (!Number.isFinite(dur) || dur <= 0) { URL.revokeObjectURL(u); setMsg('That video could not be read.'); return; }
      if (dur > MAX_SOURCE_SECONDS) { URL.revokeObjectURL(u); setMsg(`Choose a video shorter than ${MAX_SOURCE_SECONDS / 60} minutes.`); return; }
      setMsg('');
      setFile(f); setUrl(u); setDuration(dur); setRange({ from: 0, to: Math.min(dur, MAX_STORY_SECONDS) });
      setPlay({ at: 0, playing: true }); setCapOpen(false); setTrimOpen(false); setMode('video');
    } else {
      setMsg('Please choose a photo (JPG, PNG, WebP, GIF) or a video (MP4, WebM, MOV).');
    }
  };

  const isGif = file?.type === 'image/gif';
  const ready = mode === 'text' ? text.trim().length > 0 : Boolean(file);
  const length = range.to - range.from;

  const share = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      let upload = file;
      let trim = null;
      if (mode === 'photo' && !isGif) {
        const c = document.createElement('canvas');
        c.width = 720; c.height = 1280;
        paintPhoto(c.getContext('2d'), c.width, c.height, photo, view, overlay);
        const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
        if (!blob) throw new Error('Could not prepare your photo.');
        upload = new File([blob], 'story.jpg', { type: 'image/jpeg' });
      }
      if (mode === 'video' && (range.from > 0.05 || range.to < duration - 0.05)) trim = [range.from, range.to];
      // Posting goes on in the background (lib/posting.js): the editor closes now, a "Sharing…" card shows in the My Day row
      // and a toast says when the story is up.
      const preview = mode === 'text' ? { text: text.trim(), bg: BGS[bg] } : { url: URL.createObjectURL(upload) };
      startPosting(user.id, {
        kind: mode, file: upload, text, bg: BGS[bg], trim,
        caption: mode === 'video' ? caption : '',
        alt: mode === 'photo' ? alt : '',
        aiLabel,
      }, preview);
      onCreated?.();
      onClose();
    } catch (e) { setMsg(friendlyError(e)); setBusy(false); }
  };

  // ---- photo: drag to move, zoom, rotate ----
  const pointerDown = (e) => {
    if (mode !== 'photo' || isGif) return;
    drag.current = { x: e.clientX, y: e.clientY, from: view };
    e.currentTarget.setPointerCapture(e.pointerId);
    setGrabbing(true);
  };
  const pointerMove = (e) => {
    if (!drag.current) return;
    const box = canvasRef.current.getBoundingClientRect();
    const { x, y, from } = drag.current;
    setView((v) => ({ ...v, x: from.x + (e.clientX - x) / box.width, y: from.y + (e.clientY - y) / box.height }));
  };
  const pointerEnd = () => { drag.current = null; setGrabbing(false); };
  const zoomBy = (step) => setView((v) => ({ ...v, zoom: clamp(Math.round((v.zoom + step * 0.2) * 100) / 100, 1, 3) }));

  // ---- video: preview inside the trimmed range, trim handles ----
  const tick = () => {
    const v = videoRef.current;
    if (!v) return;
    const { from, to } = rangeRef.current;
    if (v.currentTime >= to - 0.05 || v.currentTime < from - 0.3) {
      v.currentTime = from;
      v.play().catch(() => {});
    }
    setPlay({ at: v.currentTime, playing: !v.paused });
  };
  const replay = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = rangeRef.current.from;
    v.play().catch(() => {});
  };
  // Start with sound. If the browser refuses to play with sound, play muted and let the speaker button show it.
  const begin = (e) => {
    const v = e.currentTarget;
    const p = v.play();
    if (p && p.catch) p.catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}); });
  };
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {}); else v.pause();
  };
  const dragTrim = (kind, e) => {
    e.preventDefault();
    e.stopPropagation();
    const width = strip.current.getBoundingClientRect().width;
    const startX = e.clientX;
    const { from, to } = rangeRef.current;
    const move = (ev) => {
      const dt = ((ev.clientX - startX) / width) * duration;
      let next; let seek;
      if (kind === 'l') {
        next = { from: clamp(from + dt, Math.max(0, to - MAX_STORY_SECONDS), Math.max(0, to - 1)), to };
        seek = next.from;
      } else if (kind === 'r') {
        next = { from, to: clamp(to + dt, Math.min(duration, from + 1), Math.min(duration, from + MAX_STORY_SECONDS)) };
        seek = Math.max(next.from, next.to - 0.5);
      } else {
        const len = to - from;
        const s = clamp(from + dt, 0, duration - len);
        next = { from: s, to: s + len };
        seek = s;
      }
      rangeRef.current = next;
      setRange(next);
      if (videoRef.current) videoRef.current.currentTime = seek;
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); replay(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const seekStrip = (e) => {
    if (e.target !== strip.current && !e.target.classList.contains('mdf-frames')) return;
    const box = strip.current.getBoundingClientRect();
    const s = clamp(((e.clientX - box.left) / box.width) * duration - length / 2, 0, duration - length);
    setRange({ from: s, to: s + length });
    if (videoRef.current) videoRef.current.currentTime = s;
  };
  const onTrimKey = (kind, e) => {
    const step = e.shiftKey ? 5 : 1;
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const { from, to } = range;
    const next = kind === 'l'
      ? { from: clamp(from + dir * step, Math.max(0, to - MAX_STORY_SECONDS), Math.max(0, to - 1)), to }
      : { from, to: clamp(to + dir * step, Math.min(duration, from + 1), Math.min(duration, from + MAX_STORY_SECONDS)) };
    setRange(next);
    if (videoRef.current) videoRef.current.currentTime = next.from;
  };

  const pct = (t) => `${(clamp(t, 0, duration) / (duration || 1)) * 100}%`;
  const progress = length > 0 ? clamp((play.at - range.from) / length, 0, 1) : 0;
  const textBg = `linear-gradient(135deg,${BGS[bg][0]},${BGS[bg][1]})`;

  const toolRow = ({ icon, label, open, onClick, disabled, soon, on, id }) => (
    <button type="button" className={`mdf-tool${open ? ' open' : ''}${on ? ' on' : ''}`} disabled={disabled} aria-expanded={open === undefined ? undefined : open} aria-pressed={on === undefined ? undefined : on} aria-controls={id} onClick={onClick}>
      <i>{icon}</i><span>{label}</span>
      {soon && <em className="mdf-soon">Soon</em>}
      {open !== undefined && <b className="mdf-chev">{IcoChevron}</b>}
    </button>
  );

  // what sits under the picture inside the dark stage
  const stageControls = mode === 'photo' && !isGif ? 'c-photo' : mode === 'video' && trimOpen ? 'c-video' : '';

  // the preview pieces are shared by the computer layout and the phone layout
  const canvasEl = (
    <div
      className={`mdf-canvas${grabbing ? ' grab' : ''}${mode === 'photo' && !isGif ? ' movable' : ''}`}
      style={{ background: mode === 'text' ? textBg : '#18191a' }}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd}
    >
      {mode === 'photo' && !isGif && <canvas ref={canvasRef} className="mdf-cv" width="540" height="960" role="img" aria-label="Story preview" />}
      {mode === 'photo' && isGif && <img src={url} alt="Story preview" className="mdf-gif" />}
      {mode === 'text' && <div className={`mdf-t${text ? '' : ' ph'}`}>{text || 'Start typing'}</div>}
      {mode === 'video' && (
        <>
          <video ref={videoRef} className="mdf-vid" src={url} autoPlay muted={muted} playsInline
            onLoadedData={begin} onTimeUpdate={tick} onPlay={tick} onPause={() => setPlay((p) => ({ ...p, playing: false }))} onEnded={replay} />
          <div className="mdf-vtop">
            <div className="mdf-vbar"><i style={{ width: `${progress * 100}%` }} /></div>
            <div className="mdf-vhead">
              <span className="mdf-vav"><AvatarImg profile={profile} /></span>
              <span className="mdf-vwho"><b>{profile?.full_name}</b><i className="mdf-vppl" title="Your connections">{IcoUsers}</i></span>
              <button type="button" className="mdf-vbtn" aria-label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={(e) => { e.stopPropagation(); setMuted((m) => !m); }}>{muted ? IcoMuted : IcoSound}</button>
              <button type="button" className="mdf-vbtn" aria-label={play.playing ? 'Pause' : 'Play'} onClick={(e) => { e.stopPropagation(); togglePlay(); }}>{play.playing ? IcoPause : IcoPlay}</button>
            </div>
          </div>
        </>
      )}
      {mode === 'video' && caption && <div className="mdf-c">{caption}</div>}
      {aiLabel && mode && <span className="mdf-ailabel">{IcoSpark}AI info</span>}
    </div>
  );
  const adjEl = mode === 'photo' && !isGif && (
    <div className="mdf-adj">
      <button type="button" className="mdf-zm" aria-label="Zoom out" onClick={() => zoomBy(-1)}>{IcoMinus}</button>
      <input type="range" id="mdZoom" min="1" max="3" step="0.01" aria-label="Zoom" value={view.zoom} onChange={(e) => setView((v) => ({ ...v, zoom: Number(e.target.value) }))} />
      <button type="button" className="mdf-zm" aria-label="Zoom in" onClick={() => zoomBy(1)}>{IcoPlus}</button>
      <button type="button" className="mdf-rot" onClick={() => setView((v) => ({ ...v, rotation: (v.rotation + 90) % 360, x: 0, y: 0 }))}>{IcoRotate}Rotate</button>
    </div>
  );
  const trimEl = mode === 'video' && trimOpen && (
    <div className="mdf-trimbar">
      <div className="mdf-trow">
        <button type="button" className="mdf-tp" aria-label={play.playing ? 'Pause preview' : 'Play preview'} onClick={togglePlay}>{play.playing ? IcoPause : IcoPlay}</button>
        <div className="mdf-strip" ref={strip} onPointerDown={seekStrip}>
          <div className="mdf-frames">{frames.map((src, i) => <img key={i} src={src} alt="" />)}</div>
          <div className="mdf-sel" style={{ left: pct(range.from), width: `${(length / (duration || 1)) * 100}%` }} onPointerDown={(e) => { if (!e.target.classList.contains('h')) dragTrim('m', e); }}>
            <i className="h l" role="slider" tabIndex={0} aria-label="Start of your story" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(range.from)} onPointerDown={(e) => dragTrim('l', e)} onKeyDown={(e) => onTrimKey('l', e)} />
            <i className="h r" role="slider" tabIndex={0} aria-label="End of your story" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(range.to)} onPointerDown={(e) => dragTrim('r', e)} onKeyDown={(e) => onTrimKey('r', e)} />
          </div>
          <div className="mdf-head" style={{ left: pct(play.at) }} />
        </div>
        <span className="mdf-tl">{length.toFixed(1)} s</span>
      </div>
      <button type="button" className="mdf-ok" aria-label="Done trimming" title="Done trimming" onClick={() => setTrimOpen(false)}>{IcoCheck}</button>
    </div>
  );

  const pcUI = (
    <div id="md-fb" className={mode ? `has-${mode}` : ''}>
      <aside className="mdf-side">
        <div className="mdf-top">
          <button type="button" className="mdf-x" aria-label="Close" title="Close" onClick={onClose}>{IcoX}</button>
        </div>
        <div className="mdf-sh">
          <h2>Your story</h2>
          <button type="button" className="mdf-gear" aria-label="Story settings" title="Your My Day lasts 24 hours" onClick={() => toast('Your My Day disappears after 24 hours.')}>{IcoGear}</button>
        </div>
        <div className="mdf-me">
          <div className="mdf-meav"><AvatarImg profile={profile} /></div>
          <b>{profile?.full_name}</b>
        </div>

        <div className="mdf-tools" hidden={!mode}>
          {mode === 'text' && (
            <>
              <div className="mdf-box mdf-txt">
                <label htmlFor="mdText">Your text</label>
                <textarea id="mdText" maxLength={120} placeholder="Start typing" value={text} autoFocus onChange={(e) => setText(e.target.value)} />
              </div>
              <div className="mdf-box mdf-bgsec">
                <label>Backgrounds</label>
                <div className="mdf-bgs">
                  {BGS.map((b, i) => (
                    <i key={b[0]} className={i === bg ? 'on' : ''} style={{ background: `linear-gradient(135deg,${b[0]},${b[1]})` }}
                      role="button" tabIndex={0} aria-label={`Background ${i + 1}`} aria-pressed={i === bg} onClick={() => setBg(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setBg(i); } }} />
                  ))}
                </div>
              </div>
            </>
          )}

          {mode === 'photo' && (
            <>
              {toolRow({ icon: <b>Aa</b>, label: 'Add Text', open: textOn, id: 'mdTextBox', onClick: () => setTextOn((v) => !v) })}
              {textOn && (
                <div className="mdf-sub" id="mdTextBox">
                  <textarea id="mdText" maxLength={120} placeholder="Start typing" aria-label="Text on your photo" value={text} autoFocus onChange={(e) => setText(e.target.value)} />
                </div>
              )}
              {toolRow({ icon: IcoMusic, label: 'Add music', disabled: true, soon: true })}
              {toolRow({ icon: IcoClock, label: 'Add time', on: timeOn, onClick: () => { setTime(timeNow()); setTimeOn((v) => !v); } })}
              {toolRow({ icon: <b className="mdf-alt">Alt</b>, label: 'Alternative text', open: altOpen, id: 'mdAltBox', onClick: () => setAltOpen((v) => !v) })}
              {altOpen && (
                <div className="mdf-sub" id="mdAltBox">
                  <textarea id="mdAlt" maxLength={200} placeholder="Describe this photo for people who can't see it" aria-label="Alternative text" value={alt} autoFocus onChange={(e) => setAlt(e.target.value)} />
                </div>
              )}
            </>
          )}

          {mode === 'video' && (
            <>
              {toolRow({ icon: IcoScissors, label: 'Trim video', on: trimOpen, onClick: () => setTrimOpen((v) => !v) })}
              {toolRow({ icon: IcoCaption, label: 'Captions', open: capOpen, id: 'mdCapBox', onClick: () => setCapOpen((v) => !v) })}
              {capOpen && (
                <div className="mdf-sub" id="mdCapBox">
                  <input id="mdCap" maxLength={100} placeholder="Write a caption for your video" aria-label="Caption" value={caption} autoFocus onChange={(e) => setCaption(e.target.value)} />
                </div>
              )}
            </>
          )}

          <div className="mdf-ai">
            <i>{IcoAI}</i>
            <div>
              <label htmlFor="mdAi">Add AI label</label>
              <small>Please label realistic content that&apos;s made with AI. <a href="/help" target="_blank" rel="noopener noreferrer">Learn more</a></small>
            </div>
            <Switch id="mdAi" on={aiLabel} onChange={setAiLabel} label="Add AI label" />
          </div>
        </div>

        <div className="mdf-foot" hidden={!mode}>
          <button className="mdf-discard" type="button" onClick={reset}>Discard</button>
          <button className="mdf-share" type="button" disabled={!ready || busy} onClick={share}>{busy ? 'Sharing…' : 'Share to Story'}</button>
        </div>
      </aside>

      <main className="mdf-main">
        <div className="mdf-pick" hidden={Boolean(mode)}>
          <button type="button" className="mdf-card photo" onClick={() => fileRef.current?.click()}>
            <span className="mdf-ico">{IcoPhoto}</span><b>Create a photo or video story</b>
          </button>
          <button type="button" className="mdf-card text" onClick={() => setMode('text')}>
            <span className="mdf-ico"><i>Aa</i></span><b>Create a text story</b>
          </button>
          <div className="mdf-msg" hidden={!msg || Boolean(mode)}>{msg}</div>
        </div>

        <div className="mdf-prevwrap" hidden={!mode}>
          <div className="mdf-ph"><b>Preview</b></div>
          <div className={`mdf-phone${mode === 'video' ? ' vid' : ''}${stageControls ? ` ${stageControls}` : ''}`}>
            {canvasEl}

            {adjEl}

            {trimEl}
          </div>
          {mode === 'photo' && isGif && <p className="mdf-note">Animated GIFs are shared as they are.</p>}
          {msg && mode && <p className="lk-field-err" style={{ textAlign: 'center', margin: 0 }} role="alert">{msg}</p>}
        </div>
      </main>
      <input ref={fileRef} type="file" id="mdFile" accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(',')} hidden onChange={(e) => { onFile(e.target.files[0]); e.target.value = ''; }} />
    </div>
  );

  // ======================= phone: the same story, laid out like Facebook's phone app =======================
  const vvStyle = vv.h ? { height: vv.h, top: vv.top, bottom: 'auto' } : undefined;
  const pickInputs = (
    <>
      <input ref={fileRef} type="file" accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(',')} hidden onChange={(e) => { onFile(e.target.files[0]); e.target.value = ''; }} />
      {/* "Camera": on a phone this opens the camera straight away; where there is no camera it is the normal file picker */}
      <input ref={camRef} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => { onFile(e.target.files[0]); e.target.value = ''; }} />
    </>
  );
  const gearBtn = <button type="button" className="mp-gear" aria-label="Story settings" onClick={() => setSheet(true)}>{IcoGear}</button>;
  const shareBtn = (
    <button type="button" className="mp-share" disabled={!ready || busy} onClick={share}>{busy ? 'Sharing…' : 'Share now'}{IcoSend}</button>
  );
  const sheetEl = sheet && (
    <div className="mp-sheetwrap" onClick={() => setSheet(false)}>
      <div className="mp-sheet" role="dialog" aria-modal="true" aria-label="Story privacy" onClick={(e) => e.stopPropagation()}>
        <i className="mp-grab" aria-hidden="true" />
        <div className="mp-prow"><span className="mp-pic">{IcoLock}</span><span><b>Privacy</b><small>Your connections</small></span></div>
        <div className="mp-prow"><span className="mp-pic">{IcoClock}</span><span><b>Lasts 24 hours</b><small>Then your story disappears</small></span></div>
      </div>
    </div>
  );

  let phoneUI;
  if (!mode) {
    // 1. "New story": Text, Music, Camera, then your photos and videos
    phoneUI = (
      <div id="md-phone" className="mp mp-new" style={vvStyle}>
        <header className="mp-head">
          <button type="button" className="mp-iconbtn" aria-label="Close" onClick={onClose}>{IcoX}</button>
          <h1>New story</h1>
          {gearBtn}
        </header>
        <div className="mp-tiles">
          <button type="button" className="mp-tile" onClick={() => setMode('text')}><b>Aa</b><span>Text</span></button>
          <button type="button" className="mp-tile off" aria-disabled="true" onClick={() => toast('Music is coming soon.')}>{IcoMusic}<span>Music</span></button>
          <button type="button" className="mp-tile" onClick={() => camRef.current?.click()}>{IcoCamera}<span>Camera</span></button>
        </div>
        <div className="mp-lib">
          <h2>Gallery</h2>
          <button type="button" className="mp-pick" onClick={() => fileRef.current?.click()}>
            {IcoGallery}<b>Choose a photo or video</b><small>From your phone. Your story lasts 24 hours.</small>
          </button>
          {msg && <p className="mp-msg" role="status">{msg}</p>}
        </div>
        {pickInputs}
        {sheetEl}
      </div>
    );
  } else if (mode === 'text') {
    // 2. a text story: the whole screen is the story, colours along the bottom
    const size = text.length > 80 ? 24 : text.length > 40 ? 30 : 38;
    phoneUI = (
      <div id="md-phone" className="mp mp-text" style={{ ...vvStyle, background: textBg }}>
        <button type="button" className="mp-iconbtn mp-x" aria-label="Back" onClick={reset}>{IcoX}</button>
        {typing && <button type="button" className="mp-done" onPointerDown={(e) => e.preventDefault()} onClick={() => textRef.current?.blur()}>Done</button>}
        <div className="mp-center" onClick={() => textRef.current?.focus()}>
          <textarea
            ref={textRef} className="mp-input" rows={1} maxLength={120} placeholder="Start typing" aria-label="Your text" value={text}
            style={{ fontSize: size }}
            onChange={(e) => setText(e.target.value)} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
          />
        </div>
        <div className="mp-swatches" role="radiogroup" aria-label="Background">
          {BGS.map((b, i) => (
            <button
              key={b[0]} type="button" role="radio" aria-checked={i === bg} aria-label={`Background ${i + 1}`}
              className={`mp-sw${i === bg ? ' on' : ''}`} style={{ background: `linear-gradient(135deg,${b[0]},${b[1]})` }}
              onPointerDown={(e) => e.preventDefault()} onClick={() => setBg(i)}
            />
          ))}
        </div>
        <div className="mp-bar">{gearBtn}{shareBtn}</div>
        {msg && <p className="mp-msg err" role="alert">{msg}</p>}
        {pickInputs}
        {sheetEl}
      </div>
    );
  } else {
    // 3. a photo or a video: the picture fills the screen, a row of tools under it, Share now at the bottom
    const chips = mode === 'photo' ? [
      { key: 'text', label: 'Text', icon: <b>Aa</b>, on: textOn, act: () => setTextOn((v) => !v) },
      { key: 'time', label: 'Time', icon: IcoClock, on: timeOn, act: () => { setTime(timeNow()); setTimeOn((v) => !v); } },
      { key: 'alt', label: 'Alt text', icon: <b>Alt</b>, on: altOpen, act: () => setAltOpen((v) => !v) },
      { key: 'ai', label: 'AI label', icon: IcoSpark, on: aiLabel, act: () => setAiLabel((v) => !v) },
    ] : [
      { key: 'trim', label: 'Trim', icon: IcoScissors, on: trimOpen, act: () => setTrimOpen((v) => !v) },
      { key: 'cap', label: 'Caption', icon: IcoCaption, on: capOpen, act: () => setCapOpen((v) => !v) },
      { key: 'ai', label: 'AI label', icon: IcoSpark, on: aiLabel, act: () => setAiLabel((v) => !v) },
    ];
    phoneUI = (
      <div id="md-phone" className="mp mp-media" style={vvStyle}>
        <header className="mp-head">
          <button type="button" className="mp-iconbtn" aria-label="Discard" onClick={reset}>{IcoX}</button>
          <h1>Your story</h1>
          {gearBtn}
        </header>
        <div className="mp-stage">{canvasEl}</div>
        {adjEl}
        {trimEl}
        <div className="mp-chips">
          {chips.map((c) => (
            <button key={c.key} type="button" className={`mp-chip${c.on ? ' on' : ''}`} aria-pressed={c.on} onClick={c.act}><i>{c.icon}</i>{c.label}</button>
          ))}
        </div>
        {mode === 'photo' && textOn && (
          <div className="mp-panel"><textarea id="mdText" rows={2} maxLength={120} placeholder="Start typing" aria-label="Text on your photo" value={text} autoFocus onChange={(e) => setText(e.target.value)} /></div>
        )}
        {mode === 'photo' && altOpen && (
          <div className="mp-panel"><textarea id="mdAlt" rows={2} maxLength={200} placeholder="Describe this photo for people who can't see it" aria-label="Alternative text" value={alt} autoFocus onChange={(e) => setAlt(e.target.value)} /></div>
        )}
        {mode === 'video' && capOpen && (
          <div className="mp-panel"><input id="mdCap" maxLength={100} placeholder="Write a caption for your video" aria-label="Caption" value={caption} autoFocus onChange={(e) => setCaption(e.target.value)} /></div>
        )}
        {msg && <p className="mp-msg err" role="alert">{msg}</p>}
        <div className="mp-bar">{gearBtn}{shareBtn}</div>
        {pickInputs}
        {sheetEl}
      </div>
    );
  }

  return createPortal(phone ? phoneUI : pcUI, document.body);
}
