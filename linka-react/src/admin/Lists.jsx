import { Fragment, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatDayLabel } from '../lib/format';
import { ACTIVITY, ACTIVITY_GROUPS, ADMIN_ACTIONS, BADGES, CATEGORIES, adminError, api, PAGE } from './db';
import { ActionAvatar, Empty, ErrorNote, Icon, Loading, PageHead, Person, PersonLink, Pill, ReasonDialog, SeverityPill, When, useToast } from './ui';

/* ---------- activity ---------- */

const QUOTED = new Set(['post_created', 'post_shared', 'post_edited', 'post_deleted', 'commented', 'comment_deleted', 'my_day_added']);

// The small icon on the picture: what kind of thing happened.
const LOOK = {
  signed_in: ['login', 'slate'], joined: ['userplus', 'green'],
  post_created: ['pencil', 'indigo'], post_edited: ['pencil', 'indigo'], post_shared: ['share', 'indigo'], post_deleted: ['trash', 'slate'],
  commented: ['chat', 'green'], comment_deleted: ['trash', 'slate'], liked_post: ['thumb', 'blue'],
  my_day_added: ['ring', 'pink'], my_day_reacted: ['ring', 'pink'],
  message_sent: ['chat', 'blue'], message_unsent: ['chat', 'slate'], call_started: ['phone', 'green'],
  connection_requested: ['userplus', 'blue'], connection_accepted: ['userplus', 'blue'],
  connection_removed: ['user', 'slate'], request_canceled: ['user', 'slate'], request_declined: ['user', 'slate'],
  blocked_user: ['ban', 'coral'], unblocked_user: ['ban', 'slate'],
  profile_updated: ['user', 'slate'], joined_community: ['users', 'teal'], left_community: ['users', 'slate'],
};
const ADMIN_LOOK = {
  badges_changed: ['star', 'blue'], username_changed: ['pencil', 'blue'], deactivated: ['lock', 'coral'], reactivated: ['check', 'green'],
  violation_added: ['flag', 'coral'], violation_resolved: ['check', 'green'],
  viewed_chats: ['chat', 'amber'], read_messages: ['chat', 'amber'], post_removed: ['trash', 'coral'],
};
// "Signed in" after a name reads "Jessica signed in"
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);

/** One thing a user did: "Jessica sent a message to Mark (photo)", or a quoted post / comment under it. */
export function ActivityRow({ r, showUser = true }) {
  const a = ACTIVITY[r.action] || { label: r.action.replace(/_/g, ' ') };
  const [icon, tone] = LOOK[r.action] || ['pulse', 'slate'];
  const quote = QUOTED.has(r.action) && r.detail;
  let extra = '';
  if (!quote && r.detail && r.action !== 'joined') {
    extra = ['profile_updated', 'joined_community', 'left_community'].includes(r.action) ? `: ${r.detail}` : ` (${r.detail})`;
  }
  return (
    <li className="adm-row">
      {showUser
        ? <ActionAvatar src={r.avatar_url} name={r.full_name || r.username} icon={icon} tone={tone} />
        : <span className={`adm-row-ic adm-tone-${tone}`} aria-hidden="true"><Icon name={icon} size={17} /></span>}
      <div className="adm-row-main">
        <p>
          {showUser && <><PersonLink id={r.user_id} name={r.full_name} username={r.username} />{' '}</>}
          <span className="adm-act">{showUser ? lower(a.label) : a.label}</span>
          {r.target_user && a.to !== undefined && <>{a.to ? ` ${a.to} ` : ' '}<PersonLink id={r.target_user} name={r.target_name} username={r.target_username} /></>}
          {extra}
        </p>
        {quote && <p className="adm-quote">{r.detail}</p>}
      </div>
      <span className="adm-row-time"><When at={r.created_at} /></span>
    </li>
  );
}

/** A user's activity (or everyone's), newest first, filterable by kind, with "Show more". */
export function ActivityList({ user = null, showUser = !user }) {
  const [group, setGroup] = useState('all');
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const actions = ACTIVITY_GROUPS.find((g) => g.key === group)?.actions || null;

  const load = useCallback(async (before) => {
    setBusy(true); setErr('');
    try {
      const page = await api.activity(user, actions, before);
      setRows((old) => (before ? [...(old || []), ...page] : page));
      setMore(page.length === PAGE);
    } catch (e) { setErr(adminError(e)); } finally { setBusy(false); }
  }, [user, actions]);
  useEffect(() => { setRows(null); load(null); }, [load]);

  return (
    <div className="adm-card">
      <div className="adm-chips" role="group" aria-label="Show">
        {ACTIVITY_GROUPS.map((g) => (
          <button key={g.key} type="button" className="adm-chip" aria-pressed={group === g.key} onClick={() => setGroup(g.key)}>{g.label}</button>
        ))}
      </div>
      {err && <ErrorNote text={err} onRetry={() => load(null)} />}
      {!rows && !err && <Loading />}
      {rows && !rows.length && <Empty title="Nothing here yet" text="Actions show up here as people use LINKA." />}
      {rows && rows.length > 0 && (
        <ul className="adm-rows">
          {rows.map((r, i) => {
            const day = formatDayLabel(r.created_at);
            return (
              <Fragment key={r.id}>
                {(i === 0 || formatDayLabel(rows[i - 1].created_at) !== day) && <li className="adm-dayhead">{day}</li>}
                <ActivityRow r={r} showUser={showUser} />
              </Fragment>
            );
          })}
        </ul>
      )}
      {more && <button type="button" className="adm-btn adm-more" disabled={busy} onClick={() => load(rows[rows.length - 1].id)}>{busy ? 'Loading…' : 'Show more'}</button>}
    </div>
  );
}

export function ActivityPage() {
  return (
    <div className="adm-page">
      <PageHead title="Activity" text="What people do on LINKA, newest first. Messages show who they went to, never what they say." />
      <ActivityList />
    </div>
  );
}

/* ---------- violations ---------- */

/** One recorded violation, with Resolve while it is open. */
export function ViolationItem({ v, showUser = true, onResolved }) {
  const toast = useToast();
  const [resolving, setResolving] = useState(false);
  return (
    <li className={`adm-viol adm-viol-${v.resolved_at ? 'done' : v.severity}`}>
      {showUser && <Person id={v.user_id} name={v.full_name} username={v.username} avatar={v.avatar_url} />}
      <div className="adm-viol-main">
        <div className="adm-viol-top">
          <strong>{CATEGORIES[v.category] || v.category}</strong>
          <SeverityPill severity={v.severity} />
          {v.resolved_at ? <Pill tone="green">Resolved</Pill> : <Pill tone="blue">Open</Pill>}
        </div>
        {v.note && <p className="adm-viol-note">{v.note}</p>}
        <p className="adm-muted adm-small">Recorded by {v.created_by_name} · <When at={v.created_at} /></p>
        {v.resolved_at && (
          <p className="adm-muted adm-small">Resolved by {v.resolved_by_name} · <When at={v.resolved_at} />{v.resolution ? ` — ${v.resolution}` : ''}</p>
        )}
      </div>
      {!v.resolved_at && <button type="button" className="adm-btn adm-btn-small" onClick={() => setResolving(true)}>Resolve</button>}
      {resolving && (
        <ReasonDialog title="Resolve this violation?" optional label="What was done" placeholder="e.g. Warned by email, post removed"
          confirm="Resolve" onClose={() => setResolving(false)}
          onSubmit={async (text) => {
            try { await api.resolveViolation(v.id, text); } catch (e) { throw new Error(adminError(e)); }
            setResolving(false); toast('Violation resolved'); onResolved?.();
          }} />
      )}
    </li>
  );
}

const VIOLATION_TABS = [['open', 'Open'], ['resolved', 'Resolved'], ['all', 'All']];

export function ViolationsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'open';
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(async (offset = 0) => {
    setBusy(true); setErr('');
    try {
      const page = await api.violations(status, null, offset);
      setRows((old) => (offset ? [...(old || []), ...page] : page));
      setTotal(page.length ? Number(page[0].total) : offset);
    } catch (e) { setErr(adminError(e)); } finally { setBusy(false); }
  }, [status]);
  useEffect(() => { setRows(null); load(0); }, [load]);
  return (
    <div className="adm-page">
      <PageHead title="Violations" text="Rule breaks recorded by admins. Record one from a person's page." />
      <div className="adm-card">
        <div className="adm-chips" role="group" aria-label="Show">
          {VIOLATION_TABS.map(([k, label]) => (
            <button key={k} type="button" className="adm-chip" aria-pressed={status === k} onClick={() => setParams(k === 'open' ? {} : { status: k })}>{label}</button>
          ))}
        </div>
        {err && <ErrorNote text={err} onRetry={() => load(0)} />}
        {!rows && !err && <Loading />}
        {rows && !rows.length && <Empty title={status === 'open' ? 'No open violations' : 'No violations'} text={status === 'open' ? 'Nothing needs your attention right now.' : ''} />}
        {rows && rows.length > 0 && <ul className="adm-viols">{rows.map((v) => <ViolationItem key={v.id} v={v} onResolved={() => load(0)} />)}</ul>}
        {rows && rows.length < total && <button type="button" className="adm-btn adm-more" disabled={busy} onClick={() => load(rows.length)}>{busy ? 'Loading…' : 'Show more'}</button>}
      </div>
    </div>
  );
}

/* ---------- admin log ---------- */

// badge keys in a log line become their names: "co_founder, verified" → "Co-Founder, Verified"
const BADGE_NAMES = Object.fromEntries(BADGES.map((b) => [b.key, b.label]));
const readable = (r) => (r.action === 'badges_changed' && r.detail
  ? r.detail.replace(/\b(co_founder|alpha_tester|founder|verified)\b/g, (k) => BADGE_NAMES[k] || k)
  : r.detail);

export function AdminLogRow({ r }) {
  const [icon, tone] = ADMIN_LOOK[r.action] || ['shield', 'slate'];
  return (
    <li className="adm-row">
      <ActionAvatar name={r.admin_name || 'Admin'} icon={icon} tone={tone} />
      <div className="adm-row-main">
        <p>
          <strong>{r.admin_name}</strong>{' '}
          <span className="adm-act">{lower(ADMIN_ACTIONS[r.action] || r.action.replace(/_/g, ' '))}</span>{' '}
          <PersonLink id={r.target_user} name={r.target_name} username={r.target_username} />
        </p>
        {r.detail && <p className="adm-quote adm-quote-plain">{readable(r)}</p>}
      </div>
      <span className="adm-row-time"><When at={r.created_at} /></span>
    </li>
  );
}

export function AdminLogList({ user = null, limit }) {
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(async (before) => {
    setBusy(true); setErr('');
    try {
      const page = await api.actions(user, before);
      setRows((old) => (before ? [...(old || []), ...page] : page));
      setMore(!limit && page.length === PAGE);
    } catch (e) { setErr(adminError(e)); } finally { setBusy(false); }
  }, [user, limit]);
  useEffect(() => { load(null); }, [load]);
  const shown = rows && limit ? rows.slice(0, limit) : rows;
  return (
    <>
      {err && <ErrorNote text={err} onRetry={() => load(null)} />}
      {!rows && !err && <Loading />}
      {shown && !shown.length && <Empty title="No admin actions yet" />}
      {shown && shown.length > 0 && <ul className="adm-rows">{shown.map((r) => <AdminLogRow key={r.id} r={r} />)}</ul>}
      {more && <button type="button" className="adm-btn adm-more" disabled={busy} onClick={() => load(rows[rows.length - 1].id)}>{busy ? 'Loading…' : 'Show more'}</button>}
    </>
  );
}

export function AdminLogPage() {
  return (
    <div className="adm-page">
      <PageHead title="Admin log" text="Everything admins do here, including every chat they open and why. Nobody can edit or delete it." />
      <div className="adm-card"><AdminLogList /></div>
    </div>
  );
}
