import { useEffect } from 'react';
import markImg from '../assets/homelogo.png';
import wordImg from '../assets/homename.png';
import guy1 from '../assets/people/guy-1.jpg';
import guy2 from '../assets/people/guy-2.jpg';
import guy3 from '../assets/people/guy-3.jpg';
import guy4 from '../assets/people/guy-4.jpg';
import girl1 from '../assets/people/girl-1.jpg';
import girl2 from '../assets/people/girl-2.jpg';
import girl3 from '../assets/people/girl-3.jpg';
import girl4 from '../assets/people/girl-4.jpg';

/**
 * The frame around the log in / forgot password pages: a soft light page, the LINKA logo above the card, and (on a computer)
 * a faint network of linked people behind it, the idea behind the name. On a phone the network is replaced by a pale wave
 * at the top (style.css) and the logo gets a small tagline under it.
 *
 * The network is only decoration, so it is hidden from screen readers. Positions are in percent of the page, sizes in px
 * (style.css scales them on big screens). Each circle holds a small profile photo (src/assets/people, 240px squares).
 */
const PEOPLE = [
  { id: 'p1', x: 20, y: 40, s: 58, img: girl1 },
  { id: 'p2', x: 10, y: 70, s: 62, img: guy3 },
  { id: 'p3', x: 6, y: 38, s: 34, img: girl3 },
  { id: 'p4', x: 24, y: 15, s: 36, img: guy4 },
  { id: 'p5', x: 91, y: 34, s: 58, img: guy1 },
  { id: 'p6', x: 89, y: 72, s: 54, img: girl4 },
  { id: 'p7', x: 95, y: 15, s: 36, img: girl2 },
  { id: 'p8', x: 76, y: 83, s: 38, img: guy2 },
];
const HUBS = [
  { id: 'h1', x: 26, y: 70, s: 16 },
  { id: 'h2', x: 18, y: 87, s: 18 },
  { id: 'h3', x: 75, y: 26, s: 18 },
  { id: 'h4', x: 80, y: 52, s: 16 },
];
const DOTS = [
  { id: 'd1', x: 5, y: 56, s: 8 },
  { id: 'd2', x: 27, y: 30, s: 8 },
  { id: 'd3', x: 30, y: 87, s: 8 },
  { id: 'd4', x: 6, y: 91, s: 8 },
  { id: 'd5', x: 97, y: 52, s: 8 },
  { id: 'd6', x: 70, y: 40, s: 8 },
  { id: 'd7', x: 72, y: 68, s: 10 },
  { id: 'd8', x: 94, y: 89, s: 7 },
];
const BUBBLES = [
  { id: 'b1', x: 13, y: 29 },
  { id: 'b2', x: 19, y: 60, big: true },
  { id: 'b3', x: 84, y: 13 },
  { id: 'b4', x: 91, y: 54 },
];
const LINKS = [
  ['p1', 'h1'], ['p2', 'h1'], ['h1', 'h2'], ['p2', 'h2'], ['p1', 'p3'], ['p1', 'p4'], ['p1', 'd2'], ['h2', 'd3'], ['p2', 'd1'], ['h2', 'd4'],
  ['h3', 'b3'], ['h3', 'p5'], ['h3', 'h4'], ['h4', 'p6'], ['h3', 'p7'], ['h4', 'd6'], ['p6', 'p8'], ['h4', 'd7'], ['p6', 'd8'], ['p5', 'd5'],
];
const at = Object.fromEntries([...PEOPLE, ...HUBS, ...DOTS, ...BUBBLES].map((n) => [n.id, n]));
const pos = (n, i = 0) => ({ left: `${n.x}%`, top: `${n.y}%`, '--s': n.s, '--i': i });

function Backdrop() {
  return (
    <div className="lg-bg" aria-hidden="true">
      <span className="lg-orb one" />
      <span className="lg-orb two" />
      <div className="lg-net">
        <svg className="lg-lines" width="100%" height="100%">
          {LINKS.map(([a, b]) => (
            <line key={a + b} x1={`${at[a].x}%`} y1={`${at[a].y}%`} x2={`${at[b].x}%`} y2={`${at[b].y}%`} />
          ))}
        </svg>
        {DOTS.map((n, i) => <span key={n.id} className="lg-dot" style={pos(n, i)} />)}
        {HUBS.map((n, i) => <span key={n.id} className="lg-hub" style={pos(n, i)} />)}
        {BUBBLES.map((n, i) => (
          <span key={n.id} className={`lg-bub${n.big ? ' big' : ''}`} style={pos(n, i)}><i /><i />{n.big && <i />}</span>
        ))}
        {PEOPLE.map((n, i) => (
          <span key={n.id} className="lg-ava" style={pos(n, i)}>
            <img src={n.img} alt="" draggable="false" decoding="async" />
          </span>
        ))}
      </div>
    </div>
  );
}

export default function AuthStage() {
  // on a phone the browser's top bar takes the colour of the pale header while these pages are open
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return undefined;
    const PALE = '#e4effd';
    // the script in index.html sets the colour again whenever the page's classes change, so keep ours while we are here
    const hold = () => { if (meta.content !== PALE) meta.content = PALE; };
    hold();
    const watch = new MutationObserver(hold);
    watch.observe(meta, { attributes: true, attributeFilter: ['content'] });
    return () => {
      watch.disconnect();
      const dark = document.body.classList.contains('dark') || document.documentElement.classList.contains('lk-dark-boot'); // same rule as the script in index.html
      meta.content = dark ? '#242526' : '#ffffff';
    };
  }, []);

  return (
    <>
      <Backdrop />
      <header className="au-brand">
        <div className="au-logo">
          <img className="au-mark" src={markImg} alt="" draggable="false" />
          <img className="au-word" src={wordImg} alt="LINKA" draggable="false" />
        </div>
        <p className="lg-tag">Stay Close. Stay Connected.</p>
      </header>
    </>
  );
}
