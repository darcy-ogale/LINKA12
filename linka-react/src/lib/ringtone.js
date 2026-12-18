/**
 * Call sounds made with the Web Audio API (no audio files to ship).
 *   startRinger('incoming') — a double ring every 3 s, like a phone
 *   startRinger('outgoing') — the long "ringing…" tone the caller hears
 *   startRinger('connecting') — two soft rising chirps every 1.8 s while a call is being set up (not a ring on purpose)
 *   startRinger('waiting') — one soft two-note "bing-bong" every 3.5 s while someone else calls during a call (call waiting)
 *   startRinger('reconnecting') — two soft falling notes every 2.4 s while a call in progress is looking for a new connection
 * Returns stop(). Browsers keep audio locked until the page has had a click or key press;
 * if it is still locked the ringer simply stays silent (the incoming-call card is still shown).
 */
let ctx = null;

function audio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx || ctx.state === 'closed') ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function burst(c, at, seconds, freqs, volume, wave = 'sine') {
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.03);
  gain.gain.setValueAtTime(volume, at + seconds - 0.05);
  gain.gain.linearRampToValueAtTime(0, at + seconds);
  gain.connect(c.destination);
  for (const f of freqs) {
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.value = f;
    o.connect(gain);
    o.start(at);
    o.stop(at + seconds + 0.02);
  }
}

export function startRinger(kind = 'incoming') {
  const c = audio();
  if (!c) return () => {};
  let stopped = false;
  const pattern = () => {
    if (stopped || c.state !== 'running') return;
    const t = c.currentTime + 0.05;
    if (kind === 'incoming') {
      burst(c, t, 0.4, [440, 480], 0.16);
      burst(c, t + 0.6, 0.4, [440, 480], 0.16);
    } else if (kind === 'connecting') {
      burst(c, t, 0.09, [587], 0.05, 'triangle');
      burst(c, t + 0.13, 0.12, [784], 0.05, 'triangle');
    } else if (kind === 'waiting') {
      burst(c, t, 0.2, [523], 0.07);
      burst(c, t + 0.26, 0.3, [659], 0.07);
    } else if (kind === 'reconnecting') {
      burst(c, t, 0.14, [392], 0.05, 'triangle');
      burst(c, t + 0.2, 0.18, [311], 0.05, 'triangle');
    } else {
      burst(c, t, 1.6, [440, 480], 0.08);
    }
  };
  pattern();
  const every = { incoming: 3000, connecting: 1800, reconnecting: 2400, waiting: 3500 }[kind] || 4000;
  const timer = setInterval(pattern, every);
  return () => { stopped = true; clearInterval(timer); };
}

/** One short beep, e.g. when the call connects or ends. */
export function blip(high = true) {
  const c = audio();
  if (!c || c.state !== 'running') return;
  burst(c, c.currentTime + 0.01, 0.12, [high ? 880 : 520], 0.1);
}
