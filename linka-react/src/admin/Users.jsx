import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { plural } from '../lib/format';
import { adminError, api } from './db';
import { Empty, ErrorNote, Icon, Loading, PageHead, Person, Pill, StatusPill, When } from './ui';

const FILTERS = [
  ['all', 'Everyone'],
  ['new', 'New this week'],
  ['violations', 'Open violations'],
  ['deactivated', 'Deactivated'],
  ['badged', 'With badges'],
  ['admins', 'Admins'],
];

export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') || 'all';
  const q = params.get('q') || '';
  const [text, setText] = useState(q);
  const [lastQ, setLastQ] = useState(q);
  if (q !== lastQ) { // the search changed from outside this box (the search at the top of every page)
    setLastQ(q);
    if (q !== text.trim()) setText(q);
  }
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const navigate = useNavigate();

  const setParam = useCallback((k, v) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (v && v !== 'all') n.set(k, v); else n.delete(k);
    return n;
  }, { replace: true }), [setParams]);

  // search as you type (a short pause first)
  useEffect(() => {
    const t = setTimeout(() => { if (text.trim() !== q) setParam('q', text.trim()); }, 300);
    return () => clearTimeout(t);
  }, [text, q, setParam]);

  const load = useCallback(async (offset = 0) => {
    setBusy(true); setErr('');
    try {
      const page = await api.users(q, filter, offset);
      setRows((old) => (offset ? [...(old || []), ...page] : page));
      setTotal(page.length ? Number(page[0].total) : offset);
    } catch (e) { setErr(adminError(e)); } finally { setBusy(false); }
  }, [q, filter]);
  useEffect(() => { load(0); }, [load]);

  return (
    <div className="adm-page">
      <PageHead title="Users" text="Everyone on LINKA. Open someone to see their activity, chats, posts and violations. Admin accounts aren't counted: they're under Admins." />
      <div className="adm-card">
        <div className="adm-toolbar">
          <label className="adm-search">
            <Icon name="search" size={18} />
            <span className="adm-sr">Search people</span>
            <input type="search" placeholder="Name, @username or email" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="adm-chips" role="group" aria-label="Show">
            {FILTERS.map(([k, label]) => (
              <button key={k} type="button" className="adm-chip" aria-pressed={filter === k} onClick={() => setParam('filter', k)}>{label}</button>
            ))}
          </div>
        </div>
        {err && <ErrorNote text={err} onRetry={() => load(0)} />}
        {!rows && !err && <Loading />}
        {rows && !rows.length && <Empty title="Nobody found" text={q ? `No one matches "${q}".` : 'No one fits this filter.'} />}
        {rows && rows.length > 0 && (
          <>
            <p className="adm-muted adm-small adm-count">{plural(total, 'person', 'people')}</p>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col" className="adm-col-email">Email</th>
                    <th scope="col">Joined</th>
                    <th scope="col" className="adm-col-wide">Last sign-in</th>
                    <th scope="col" className="adm-col-wide">Last action</th>
                    <th scope="col">Violations</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => (
                    <tr key={u.id} onClick={(e) => { if (!e.target.closest('a')) navigate(`/admin/users/${u.id}`); }}>
                      <td><Person id={u.id} name={u.full_name} username={u.username} avatar={u.avatar_url} badges={u.badges} /></td>
                      <td className="adm-col-email adm-muted">{u.email || '—'}</td>
                      <td><When at={u.joined_at} /></td>
                      <td className="adm-col-wide"><When at={u.last_sign_in_at} empty="Never" /></td>
                      <td className="adm-col-wide"><When at={u.last_action_at} empty="Nothing yet" /></td>
                      <td>
                        {u.open_violations > 0
                          ? <Pill tone="red">{u.open_violations} open</Pill>
                          : <span className="adm-muted">{u.total_violations > 0 ? `${u.total_violations} resolved` : 'None'}</span>}
                      </td>
                      <td><span className="adm-pills"><StatusPill deactivatedAt={u.deactivated_at} id={u.id} lastActiveAt={u.last_active_at} />{u.is_admin && <Pill tone="navy">Admin</Pill>}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length < total && <button type="button" className="adm-btn adm-more" disabled={busy} onClick={() => load(rows.length)}>{busy ? 'Loading…' : 'Show more'}</button>}
          </>
        )}
      </div>
    </div>
  );
}
