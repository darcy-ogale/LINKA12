/**
 * Call sounds made with the Web Audio API (no audio files to ship).
 *   startRinger('incoming') — a double ring every 3 s, like a phone
 *   startRinger('outgoing') — the long "ringing…" tone the caller hears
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

function burst(c, at, seconds, freqs, volume) {
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.03);
  gain.gain.setValueAtTime(volume, at + seconds - 0.05);
  gain.gain.linearRampToValueAtTime(0, at + seconds);
  gain.connect(c.destination);
  for (const f of freqs) {
    const o = c.createOscillator();
    o.type = 'sine';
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
    } else {
      burst(c, t, 1.6, [440, 480], 0.08);
    }
  };
  pattern();
  const every = kind === 'incoming' ? 3000 : 4000;
  const timer = setInterval(pattern, every);
  return () => { stopped = true; clearInterval(timer); };
}

/** One short beep, e.g. when the call connects or ends. */
export function blip(high = true) {
  const c = audio();
  if (!c || c.state !== 'running') return;
  burst(c, c.currentTime + 0.01, 0.12, [high ? 880 : 520], 0.1);
}
