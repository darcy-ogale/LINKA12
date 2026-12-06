import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useStyles } from '../hooks/useStyles';
import { usePeopleSearch } from '../hooks/usePeopleSearch';
import { loadRecent, saveRecent, withRecent, withoutRecent, personEntry } from '../lib/recentSearches';
import { mark } from '../lib/mark';
import { initialOf } from '../components/Avatar';
import searchPageCss from '../styles/search-page.css?inline';

const FIRST = 6; // recent searches shown before "See all"

/* Icons carry their own size / stroke inline (no page-wide svg rules are loaded on this page). */
const Svg = ({ children, size = 24, w = 2.4, fill = 'none' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false" fill={fill} stroke={fill === 'none' ? 'currentColor' : 'none'} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flex: 'none' }}>{children}</svg>
);
const BackIcon = () => <Svg><path d="M15 5l-7 7 7 7" /></Svg>;
const SearchIcon = ({ size = 26 }) => <Svg size={size}><path d="M21 21l-4.35-4.35M10.8 18a7.2 7.2 0 1 1 0-14.4 7.2 7.2 0 0 1 0 14.4z" /></Svg>;
const ClockIcon = () => <Svg size={24} w={2.2}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>;
const DotsIcon = () => <Svg fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></Svg>;
const ClearIcon = () => <Svg size={20} fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.3 12.9-1.4 1.4L12 13.4l-2.9 2.9-1.4-1.4 2.9-2.9-2.9-2.9 1.4-1.4 2.9 2.9 2.9-2.9 1.4 1.4-2.9 2.9z" /></Svg>;
const TrashIcon = () => <Svg size={22} w={2}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Svg>;

function Avatar({ p }) {
  return <span className="sp-av">{p.avatar_url ? <img src={p.avatar_url} alt="" draggable="false" /> : initialOf(p)}</span>;
}

/**
 * The phone search page, like Facebook's: tap the magnifier in the top bar and this opens full screen.
 * Empty box: your recent searches (with "See all" and a "..." menu on each). Typing: people, live.
 * Enter or the magnifier opens the full results (people and posts).
 */
export default function SearchPage() {
  useStyles([searchPageCss]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState(() => loadRecent(user.id));
  const [showAll, setShowAll] = useState(false);
  const [menu, setMenu] = useState(null); // the recent entry whose "..." sheet is open
  const inputRef = useRef(null);
  const term = q.trim();
  const { people, status } = usePeopleSearch(term, true, user.id);

  // "Back" goes where you came from; if this page was opened directly (a refresh), to Home
  const goBack = () => (location.key !== 'default' ? navigate(-1) : navigate('/', { replace: true }));

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { if (menu) setMenu(null); else goBack(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const store = (next) => { setRecent(next); saveRecent(user.id, next); };
  const openPerson = (p) => { store(withRecent(recent, personEntry(p))); navigate(`/u/${p.username}`); };
  const runSearch = (text) => {
    const t = text.trim();
    if (!t) { inputRef.current?.focus(); return; }
    store(withRecent(recent, { t: 'q', q: t }));
    navigate(`/explore?q=${encodeURIComponent(t)}`);
  };
  const openRecent = (r) => (r.t === 'person' ? openPerson(r) : runSearch(r.q));

  const shown = showAll ? recent : recent.slice(0, FIRST);
  const label = (r) => (r.t === 'person' ? r.full_name : r.q);

  return (
    <main className="sp">
      <header className="sp-head">
        <button type="button" className="sp-back" onClick={goBack} aria-label="Back"><BackIcon /></button>
        <form className="sp-field" role="search" onSubmit={(e) => { e.preventDefault(); runSearch(q); }}>
          <input
            ref={inputRef}
            type="text"
            placeholder="Search..."
            aria-label="Search LINKA"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={80}
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && <button type="button" className="sp-clear" aria-label="Clear" onClick={() => { setQ(''); inputRef.current?.focus(); }}><ClearIcon /></button>}
        </form>
        <button type="button" className="sp-go" onClick={() => runSearch(q)} aria-label="Search"><SearchIcon /></button>
      </header>

      <div className="sp-body">
        {!term && (
          <section aria-label="Recent searches">
            {recent.length > 0 ? (
              <>
                <div className="sp-sec">
                  <h2>Recent</h2>
                  {recent.length > FIRST && <button type="button" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show less' : 'See all'}</button>}
                </div>
                <ul className="sp-list">
                  {shown.map((r) => (
                    <li className="sp-row" key={r.t === 'person' ? `p${r.id}` : `q${r.q}`}>
                      <button type="button" className="sp-main" onClick={() => openRecent(r)}>
                        {r.t === 'person' ? <Avatar p={r} /> : <span className="sp-ic"><ClockIcon /></span>}
                        <span className="sp-txt"><b>{label(r)}</b></span>
                      </button>
                      <button type="button" className="sp-more" aria-label={`Options for ${label(r)}`} onClick={() => setMenu(r)}><DotsIcon /></button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="sp-note">Search for people by name or @username.</p>
            )}
          </section>
        )}

        {term && (
          <section aria-label="Search suggestions">
            <ul className="sp-list">
              <li className="sp-row">
                <button type="button" className="sp-main" onClick={() => runSearch(q)}>
                  <span className="sp-ic"><SearchIcon size={24} /></span>
                  <span className="sp-txt"><b>Search for “{term}”</b><small>People and posts</small></span>
                </button>
              </li>
              {people.map((p) => (
                <li className="sp-row" key={p.id}>
                  <button type="button" className="sp-main" onClick={() => openPerson(p)}>
                    <Avatar p={p} />
                    <span className="sp-txt"><b>{mark(p.full_name, term)}</b><small>@{mark(p.username, term.replace(/^@/, ''))}</small></span>
                  </button>
                </li>
              ))}
            </ul>
            {status === 'loading' && !people.length && <p className="sp-note">Searching…</p>}
            {status === 'done' && !people.length && <p className="sp-note">No people found for “{term}”.</p>}
            {status === 'error' && <p className="sp-note">Could not search right now. Tap the first row to try the full search.</p>}
          </section>
        )}
      </div>

      {menu && (
        <div className="sp-backdrop" onClick={() => setMenu(null)}>
          <div className="sp-sheet" role="dialog" aria-modal="true" aria-label="Recent search options" onClick={(e) => e.stopPropagation()}>
            <span className="sp-grab" aria-hidden="true" />
            <p className="sp-sheet-title">{label(menu)}</p>
            <button type="button" onClick={() => { store(withoutRecent(recent, menu)); setMenu(null); }}><TrashIcon />Remove from recent searches</button>
            <button type="button" onClick={() => { store([]); setMenu(null); }}><TrashIcon />Clear all recent searches</button>
          </div>
        </div>
      )}
    </main>
  );
}
