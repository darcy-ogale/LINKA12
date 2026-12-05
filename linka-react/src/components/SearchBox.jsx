import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useStyles } from '../hooks/useStyles';
import searchCss from '../styles/search.css?inline';
import { suggestPeople } from '../services/profiles';
import { listBlocked } from '../services/connections';
import { initialOf } from './Avatar';
import { IconSearch } from './Icons';

const DEBOUNCE_MS = 200;
const RECENT_MAX = 8;

/* ---- recent searches: kept in this browser only, one list per account ---- */
const recentKey = (uid) => `linka.recentSearches.${uid}`;
const validRecent = (r) =>
  r && ((r.t === 'person' && typeof r.id === 'string' && typeof r.username === 'string' && typeof r.full_name === 'string')
    || (r.t === 'q' && typeof r.q === 'string' && r.q.trim()));
const sameRecent = (a, b) => a.t === b.t && (a.t === 'person' ? a.id === b.id : a.q.toLowerCase() === b.q.toLowerCase());
function loadRecent(uid) {
  try {
    const list = JSON.parse(localStorage.getItem(recentKey(uid)) || '[]');
    return Array.isArray(list) ? list.filter(validRecent).slice(0, RECENT_MAX) : [];
  } catch { return []; }
}
function saveRecent(uid, list) {
  try { localStorage.setItem(recentKey(uid), JSON.stringify(list)); } catch { /* private mode: just do not remember */ }
}

/** Bold the part of `text` that matches what was typed. */
function mark(text, term) {
  const i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + term.length)}</mark>{text.slice(i + term.length)}</>;
}

/**
 * The top-bar search, like Facebook's: people appear as you type (name, @username, photo),
 * Enter or the last row opens the full results, and with an empty box your recent searches show.
 * Keyboard: ↑ ↓ to move, Enter to open, Esc to close, "/" to focus.
 */
export default function SearchBox({ formClass, inputId }) {
  useStyles([searchCss]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState(() => loadRecent(user.id));
  const inputRef = useRef(null);
  const reqId = useRef(0);
  const blockedRef = useRef(null);
  const listId = useId();
  /** People I blocked never show up in search (asked for once, then reused while the box is mounted). */
  const blockedIds = () => {
    if (!blockedRef.current) {
      blockedRef.current = listBlocked(user.id).then((rows) => new Set(rows.map((r) => r.blocked_id))).catch(() => new Set());
    }
    return blockedRef.current;
  };
  const term = q.trim();

  const close = () => { setOpen(false); setActive(-1); };

  // "/" focuses the search, Esc closes it
  useEffect(() => {
    const onKey = (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); inputRef.current?.focus(); }
      else if (e.key === 'Escape' && document.activeElement === inputRef.current) { close(); inputRef.current.blur(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // search as you type
  useEffect(() => {
    const id = ++reqId.current;
    if (!open || !term) { setPeople([]); setStatus('idle'); return undefined; }
    setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const [found, blocked] = await Promise.all([suggestPeople(term, user.id), blockedIds()]);
        if (id === reqId.current) { setPeople(found.filter((p) => !blocked.has(p.id))); setStatus('done'); }
      } catch {
        if (id === reqId.current) { setPeople([]); setStatus('error'); }
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term, open, user.id]);

  const rows = term
    ? [...people.map((p) => ({ kind: 'person', p })), { kind: 'all' }]
    : recent.map((r) => (r.t === 'person' ? { kind: 'person', p: r, recent: r } : { kind: 'query', q: r.q, recent: r }));

  // keep the highlighted row in view
  useEffect(() => {
    if (active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);

  const remember = (entry) => {
    const next = [entry, ...recent.filter((r) => !sameRecent(r, entry))].slice(0, RECENT_MAX);
    setRecent(next);
    saveRecent(user.id, next);
  };
  const forget = (entry) => {
    const next = recent.filter((r) => !sameRecent(r, entry));
    setRecent(next);
    saveRecent(user.id, next);
  };
  const clearRecent = () => { setRecent([]); saveRecent(user.id, []); };

  const openPerson = (p) => {
    remember({ t: 'person', id: p.id, username: p.username, full_name: p.full_name, avatar_url: p.avatar_url || null });
    setQ(''); close(); inputRef.current?.blur();
    navigate(`/u/${p.username}`);
  };
  const runSearch = (text) => {
    const t = text.trim();
    if (t) remember({ t: 'q', q: t });
    setQ(text); close(); inputRef.current?.blur();
    navigate(t ? `/explore?q=${encodeURIComponent(t)}` : '/explore');
  };
  const choose = (row) => {
    if (row.kind === 'person') openPerson(row.p);
    else if (row.kind === 'query') runSearch(row.q);
    else runSearch(q);
  };

  const submit = (e) => {
    e.preventDefault();
    if (open && active >= 0 && rows[active]) choose(rows[active]);
    else runSearch(q);
  };

  const onKeyDown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (!rows.length) return;
    e.preventDefault();
    setOpen(true);
    const down = e.key === 'ArrowDown';
    setActive((a) => (a < 0 ? (down ? 0 : rows.length - 1) : (a + (down ? 1 : -1) + rows.length) % rows.length));
  };

  const showPop = open && (rows.length > 0 || !term);
  const live = term && status === 'done' ? (people.length ? `${people.length} ${people.length === 1 ? 'person' : 'people'} found` : 'No people found') : '';

  return (
    <form className={`${formClass} sb`} onSubmit={submit} role="search">
      <IconSearch />
      <input
        ref={inputRef}
        type="text"
        id={inputId}
        placeholder="Search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        value={q}
        maxLength={80}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onBlur={close} // clicks inside the dropdown keep the focus (see onMouseDown below), so this only fires when you leave
        onKeyDown={onKeyDown}
        aria-label="Search LINKA"
        role="combobox"
        aria-expanded={showPop}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
      />
      <span className="sb-live" role="status" aria-live="polite">{live}</span>

      {showPop && (
        <div className="sb-pop" onMouseDown={(e) => e.preventDefault()}>
          {!term && recent.length > 0 && (
            <div className="sb-head">
              <span>Recent searches</span>
              <button type="button" className="sb-clear" tabIndex={-1} onClick={clearRecent}>Clear all</button>
            </div>
          )}
          {!term && !recent.length && <p className="sb-note">Search for people by name or @username.</p>}

          {rows.length > 0 && (
            <ul className="sb-list" role="listbox" id={listId} aria-label={term ? 'Search suggestions' : 'Recent searches'}>
              {rows.map((row, i) => (
                <li
                  key={row.kind === 'person' ? `p${row.p.id}` : row.kind === 'query' ? `q${row.q}` : 'all'}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={active === i}
                  className={`sb-row${active === i ? ' on' : ''}${row.kind === 'all' ? ' all' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(row)}
                >
                  {row.kind === 'person' && (
                    <>
                      <span className="sb-av">{row.p.avatar_url ? <img src={row.p.avatar_url} alt="" draggable="false" /> : initialOf(row.p)}</span>
                      <span className="sb-txt">
                        <b>{mark(row.p.full_name, term)}</b>
                        <small>@{mark(row.p.username, term.replace(/^@/, ''))}</small>
                      </span>
                    </>
                  )}
                  {row.kind === 'query' && (
                    <>
                      <span className="sb-ic"><IconSearch /></span>
                      <span className="sb-txt"><b>{row.q}</b></span>
                    </>
                  )}
                  {row.kind === 'all' && (
                    <>
                      <span className="sb-ic"><IconSearch /></span>
                      <span className="sb-txt"><b>Search for “{term}”</b><small>People and posts</small></span>
                    </>
                  )}
                  {row.recent && (
                    <button type="button" className="sb-x" tabIndex={-1} aria-label="Remove from recent searches" onClick={(e) => { e.stopPropagation(); forget(row.recent); }}>✕</button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {term && status === 'loading' && !people.length && <p className="sb-note">Searching…</p>}
          {term && status === 'done' && !people.length && <p className="sb-note">No people found for “{term}”.</p>}
          {term && status === 'error' && <p className="sb-note">Could not search right now. Press Enter to try the full search.</p>}
        </div>
      )}
    </form>
  );
}
