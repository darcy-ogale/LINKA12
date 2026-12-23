import { useEffect } from 'react';
import heartImg from '../assets/reactions/heart.png';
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
import { IconCamera, IconChat, IconMic, IconPhoneDown, IconVideo } from './Icons';

/**
 * The left side of the log in / forgot password pages: the LINKA name, a headline and a small "network" of people
 * linked together (the idea behind the name). The network is only decoration, so it is hidden from screen readers.
 * Positions are in percent of the network box; sizes scale with the box (see auth styles in style.css).
 * Each circle holds a small profile photo (src/assets/people, 240px squares); the coloured gradient only shows while it loads.
 */
const NODES = [
  { id: 'a', x: 30, y: 54, s: 80, img: girl2, hue: 'coral', story: true },
  { id: 'm', x: 63, y: 31, s: 60, img: guy1, hue: 'mint', live: true },
  { id: 'j', x: 85, y: 63, s: 68, img: guy2, hue: 'gold' },
  { id: 's', x: 53, y: 85, s: 50, img: girl4, hue: 'violet' },
  { id: 'r', x: 10, y: 20, s: 44, img: guy3, hue: 'sky' },
  { id: 'k', x: 92, y: 15, s: 40, img: girl1, hue: 'coral', live: true },
  { id: 't', x: 9, y: 84, s: 38, img: girl3, hue: 'mint' },
  { id: 'l', x: 71, y: 53, s: 30, img: guy4, hue: 'violet' },
];
// the first link is the busy one: a little message travels along it
const LINKS = [['a', 'm'], ['a', 's'], ['a', 'r'], ['a', 't'], ['m', 'j'], ['m', 'k'], ['m', 'l'], ['j', 's'], ['j', 'l'], ['s', 'l']];
const at = Object.fromEntries(NODES.map((n) => [n.id, n]));
const STORY = at.a;

function Network() {
  const [from, to] = LINKS[0];
  return (
    <div className="au-net" aria-hidden="true">
      <svg className="au-lines" viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
        {LINKS.map(([p, q], i) => (
          <line key={p + q} className={i === 0 ? 'main' : undefined} x1={at[p].x} y1={at[p].y} x2={at[q].x} y2={at[q].y} pathLength="1" style={{ '--i': i }} />
        ))}
      </svg>

      <span className="au-pulse" style={{ '--x1': `${at[from].x}%`, '--y1': `${at[from].y}%`, '--x2': `${at[to].x}%`, '--y2': `${at[to].y}%` }} />
      <span className="au-ring" style={{ left: `${STORY.x}%`, top: `${STORY.y}%`, '--s': STORY.s + 18 }} />

      {NODES.map((n, i) => (
        <span key={n.id} className={`au-node ${n.hue}`} style={{ left: `${n.x}%`, top: `${n.y}%`, '--s': n.s, '--i': i }}>
          <img src={n.img} alt="" draggable="false" decoding="async" />
          {n.live && <i className="au-live" />}
        </span>
      ))}

      <div className="au-bubble" style={{ left: '33%', top: '4%' }}>
        <img className="au-bub-av" src={girl1} alt="" draggable="false" />
        <span className="au-bub-text"><b>Mia</b>Are you free tonight?</span>
        <span className="au-react"><img src={heartImg} alt="" draggable="false" /></span>
      </div>
      <div className="au-typing" style={{ left: '70%', top: '79%' }}><i /><i /><i /></div>
      <div className="au-call" style={{ left: '0%', top: '57%' }}>
        <span className="on"><IconMic /></span>
        <span className="on"><IconVideo /></span>
        <span className="end"><IconPhoneDown /></span>
      </div>
    </div>
  );
}

export default function AuthStage({ title, text, children }) {
  // on a phone the browser's top bar takes the colour of the blue header while these pages are open
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return undefined;
    const BLUE = '#07194f';
    // the script in index.html sets the colour again whenever the page's classes change, so keep it blue while we are here
    const hold = () => { if (meta.content !== BLUE) meta.content = BLUE; };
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
    <section className="au-stage">
      <div className="au-brand">
        <img className="au-mark" src={markImg} alt="" draggable="false" />
        <img className="au-word" src={wordImg} alt="LINKA" draggable="false" />
      </div>
      <div className="au-copy">
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
        {!children && (
          <ul className="au-features">
            <li><span className="ic"><IconChat /></span><span><b>Messages</b>Chat in real time</span></li>
            <li><span className="ic"><IconVideo /></span><span><b>Calls</b>Voice and video</span></li>
            <li><span className="ic"><IconCamera /></span><span><b>Stories</b>Share your day</span></li>
          </ul>
        )}
      </div>
      <Network />
    </section>
  );
}
