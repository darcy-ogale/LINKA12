import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useStyles } from '../hooks/useStyles';
import { usePeopleSearch } from '../hooks/usePeopleSearch';
import searchCss from '../styles/search.css?inline';
import { loadRecent, saveRecent, withRecent, withoutRecent, personEntry } from '../lib/recentSearches';
import { mark } from '../lib/mark';
import { initialOf } from './Avatar';
import { IconSearch } from './Icons';

const RECENT_SHOW = 8; // the dropdown shows the latest few; the phone search page shows more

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
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState(() => loadRecent(user.id));
  const inputRef = useRef(null);
  const listId = useId();
  const term = q.trim();
  const { people, status } = usePeopleSearch(term, open, user.id);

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

  const rows = term
    ? [...people.map((p) => ({ kind: 'person', p })), { kind: 'all' }]
    : recent.slice(0, RECENT_SHOW).map((r) => (r.t === 'person' ? { kind: 'person', p: r, recent: r } : { kind: 'query', q: r.q, recent: r }));

  // keep the highlighted row in view
  useEffect(() => {
    if (active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);

  const remember = (entry) => {
    const next = withRecent(recent, entry);
    setRecent(next);
    saveRecent(user.id, next);
  };
  const forget = (entry) => {
    const next = withoutRecent(recent, entry);
    setRecent(next);
    saveRecent(user.id, next);
  };
  const clearRecent = () => { setRecent([]); saveRecent(user.id, []); };

  const openPerson = (p) => {
    remember(personEntry(p));
    setQ(''); close(); inputRef.current?.blur();
    navigate(`/u/${p.username}`);
  };
  const runSearch = (text) => {
    const t = text.trim();
    if (t) remember({ t: 'q', q: t });
    setQ(text); close(); inputRef.current?.blur();
    if (t) navigate(`/search/results?q=${encodeURIComponent(t)}`); // the results page (people and posts), not Explore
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
        placeholder="Search LINKA"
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
