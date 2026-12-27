import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { formatClock, formatDayLabel, plural } from '../lib/format';
import { relationshipLabel } from '../lib/relationship';
import { BADGES, CATEGORIES, SEVERITY, adminError, api } from './db';
import {
  Avatar, BadgeIcons, ConfirmDialog, Empty, ErrorNote, Icon, Loading, Modal, Person, Photo, Pill, ReasonDialog, StatusPill, When,
  fullDate, safeImage, useToast,
} from './ui';
import { ActivityList, AdminLogList, ViolationItem } from './Lists';

// an RPC error, rethrown with a readable message (the dialogs show it)
const nice = (p) => p.catch((e) => { throw new Error(adminError(e)); });

const TABS = [
  ['overview', 'Overview'],
  ['activity', 'Activity'],
  ['messages', 'Messages'],
  ['posts', 'Posts'],
  ['violations', 'Violations'],
  ['log', 'Admin log'],
];

export function UserPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'overview';
  const [u, setU] = useState(null);
  const [err, setErr] = useState('');
  const [dialog, setDialog] = useState(null); // 'deactivate' | 'reactivate' | 'username'
  const toast = useToast();

  const reload = useCallback(() => api.user(id).then(setU).catch((e) => setErr(adminError(e))), [id]);
  useEffect(() => { setU(null); setErr(''); reload(); }, [reload]);
  const setTab = (k) => setParams(k === 'overview' ? {} : { tab: k }, { replace: true });

  if (err) return <div className="adm-page"><BackLink /><ErrorNote text={err} onRetry={() => { setErr(''); reload(); }} /></div>;
  if (!u) return <div className="adm-page"><BackLink /><Loading /></div>;
  const p = u.profile;
  const open = Number(u.counts.open_violations);
  const cover = safeImage(p.cover_url);

  return (
    <div className="adm-page">
      <BackLink />
      {/* laid out like their LINKA profile: cover, picture, name, then the tabs */}
      <section className="adm-card adm-profile">
        <div className="adm-cover">{cover && <img src={cover} alt="" />}</div>
        <div className="adm-userhead">
          <span className="adm-profile-av"><Avatar src={p.avatar_url} name={p.full_name} size={112} /></span>
          <div className="adm-userhead-main">
            <h1>{p.full_name}<BadgeIcons badges={p.badges} /></h1>
            <p className="adm-muted adm-handle">
              <span>@{p.username}{u.email ? ` · ${u.email}` : ''}</span>
              <button type="button" className="adm-textbtn" onClick={() => setDialog('username')}><Icon name="pencil" size={14} />Change username</button>
            </p>
            <div className="adm-pills">
              <StatusPill deactivatedAt={u.deactivated?.at} id={p.id} lastActiveAt={u.last_active_at} />
              {u.is_admin && <Pill tone="navy">Admin</Pill>}
              {open > 0 && <Pill tone="red">{plural(open, 'open violation')}</Pill>}
              <span className="adm-muted adm-small">Joined {fullDate(u.signed_up_at)}</span>
            </div>
          </div>
          <div className="adm-userhead-actions">
            <a className="adm-btn" href={`/u/${p.username}`} target="_blank" rel="noreferrer"><Icon name="external" size={16} />View on LINKA</a>
            <button type="button" className="adm-btn" onClick={() => setTab('violations')}><Icon name="flag" size={16} />Record violation</button>
            {u.deactivated
              ? <button type="button" className="adm-btn adm-btn-primary" onClick={() => setDialog('reactivate')}>Reactivate</button>
              : <button type="button" className="adm-btn adm-btn-danger" disabled={u.is_admin} title={u.is_admin ? 'Admins cannot be deactivated' : undefined} onClick={() => setDialog('deactivate')}>Deactivate</button>}
          </div>
        </div>
        <div className="adm-tabs" role="tablist" aria-label={`${p.full_name}`}>
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className="adm-tab" onClick={() => setTab(k)}>
              {label}{k === 'violations' && open > 0 && <span className="adm-tab-count">{open}</span>}
            </button>
          ))}
        </div>
      </section>

      {u.deactivated && (
        <div className="adm-banner" role="status">
          <Icon name="lock" />
          <div>
            <strong>Deactivated {fullDate(u.deactivated.at)} by {u.deactivated.by}</strong>
            <span>Reason: {u.deactivated.reason}</span>
            <span className="adm-muted">They are signed out and can&apos;t use LINKA. Their posts, comments and My Day are hidden from everyone until you reactivate the account.</span>
          </div>
        </div>
      )}

      <div role="tabpanel" className="adm-tabpanel">
        {tab === 'overview' && (
          <>
            <BadgesCard user={u} onSaved={(badges) => setU((x) => ({ ...x, profile: { ...x.profile, badges } }))} onRefresh={reload} />
            <Overview u={u} />
          </>
        )}
        {tab === 'activity' && <ActivityList user={p.id} />}
        {tab === 'messages' && <Chats u={u} />}
        {tab === 'posts' && <Posts u={u} onRemoved={reload} />}
        {tab === 'violations' && <UserViolations u={u} onChange={reload} />}
        {tab === 'log' && <div className="adm-card"><AdminLogList user={p.id} /></div>}
      </div>

      {dialog === 'deactivate' && (
        <ReasonDialog
          title={`Deactivate ${p.full_name}?`}
          text="They are signed out on every device and can't use LINKA. Their posts, comments and My Day are hidden from everyone until you reactivate the account. They see your reason when they try to sign in."
          label="Reason (they will see this)" placeholder="e.g. Repeated spam after a warning" confirm="Deactivate account" danger
          onClose={() => setDialog(null)}
          onSubmit={async (reason) => { await nice(api.deactivate(p.id, reason)); setDialog(null); toast('Account deactivated'); reload(); }} />
      )}
      {dialog === 'username' && (
        <UsernameDialog user={p} onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); toast('Username changed'); reload(); }} />
      )}
      {dialog === 'reactivate' && (
        <ConfirmDialog
          title={`Reactivate ${p.full_name}?`}
          text="They can sign in and use LINKA again, and their posts, comments and My Day are visible again."
          confirm="Reactivate account" onClose={() => setDialog(null)}
          onConfirm={async () => { await nice(api.reactivate(p.id)); setDialog(null); toast('Account reactivated'); reload(); }} />
      )}
    </div>
  );
}

const BackLink = () => <Link to="/admin/users" className="adm-back"><Icon name="back" size={18} />Users</Link>;

/* ---------- username (people can't change their own; an admin can) ---------- */
function UsernameDialog({ user, onSaved, onClose }) {
  const [value, setValue] = useState(user.username);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const name = value.trim().replace(/^@+/, '').toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(name)) { setErr('3–30 characters: letters, numbers and underscores.'); return; }
    if (name === user.username) { onClose(); return; }
    setBusy(true); setErr('');
    try { await api.setUsername(user.id, name); onSaved(); } catch (ex) { setErr(adminError(ex)); setBusy(false); }
  };
  return (
    <Modal title={`Change ${user.full_name}'s username`} onClose={onClose}>
      <form className="adm-form" onSubmit={submit} noValidate>
        <p className="adm-modal-text">People can't change their own username. Their profile link changes with it, so links to @{user.username} and old @mentions of it stop working. The change is saved in the admin log.</p>
        <label htmlFor="adm-new-username">New username</label>
        <span className="adm-at-field">
          <span aria-hidden="true">@</span>
          <input id="adm-new-username" data-autofocus value={value} maxLength={31} autoCapitalize="none" autoComplete="off" spellCheck="false"
            onChange={(e) => { setValue(e.target.value); setErr(''); }} />
        </span>
        {err && <p className="adm-field-error" role="alert">{err}</p>}
        <div className="adm-modal-actions">
          <button type="button" className="adm-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save username'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- badges ---------- */
function BadgesCard({ user, onSaved, onRefresh }) {
  const toast = useToast();
  const [saving, setSaving] = useState('');
  const have = user.profile.badges || [];
  const holders = user.badge_holders || {}; // who has Founder / Co-Founder now (one person each)
  const testers = user.alpha_testers || []; // everyone with Alpha Tester (5 people at most)
  const testerMax = user.alpha_tester_max || 5;
  const otherTesters = testers.filter((t) => t.id !== user.profile.id);
  const nameOf = (h) => h.full_name || `@${h.username}`;
  const toggle = async (key) => {
    const next = have.includes(key) ? have.filter((b) => b !== key) : [...have, key];
    setSaving(key);
    try {
      const saved = await api.setBadges(user.profile.id, next);
      onSaved(saved);
      toast(have.includes(key) ? 'Badge removed' : 'Badge added');
    } catch (e) { toast(adminError(e), 'error'); } finally { setSaving(''); onRefresh(); }
  };
  return (
    <section className="adm-card">
      <div className="adm-card-head"><h2>Badges</h2><span className="adm-muted adm-small">Shown next to their name on LINKA</span></div>
      <div className="adm-badge-grid">
        {BADGES.map((b) => {
          const on = have.includes(b.key);
          const holder = b.onePerson ? holders[b.key] : null;
          if (holder && holder.id !== user.profile.id && !on) {
            // someone else has this one-person badge: say who, with a link to take it off them
            return (
              <div key={b.key} className="adm-badge-opt adm-badge-taken">
                <img src={b.img} alt="" />
                <span>
                  <strong>{b.label}</strong>
                  <small>Already on <Link to={`/admin/users/${holder.id}`}>{nameOf(holder)}</Link>. Only one person can have it.</small>
                </span>
                <span className="adm-badge-state">Taken</span>
              </div>
            );
          }
          if (b.limited && !on && otherTesters.length >= testerMax) {
            // all the places are given: say who has it, with links to take it off one of them
            return (
              <div key={b.key} className="adm-badge-opt adm-badge-taken">
                <img src={b.img} alt="" />
                <span>
                  <strong>{b.label}</strong>
                  <small>
                    All {testerMax} are given:{' '}
                    {otherTesters.map((t, i) => (
                      <Fragment key={t.id}>
                        {i > 0 && (i === otherTesters.length - 1 ? ' and ' : ', ')}
                        <Link to={`/admin/users/${t.id}`}>{nameOf(t)}</Link>
                      </Fragment>
                    ))}
                    . Take it off one of them first.
                  </small>
                </span>
                <span className="adm-badge-state">Full</span>
              </div>
            );
          }
          return (
            <button key={b.key} type="button" className="adm-badge-opt" aria-pressed={on} disabled={Boolean(saving)} onClick={() => toggle(b.key)}>
              <img src={b.img} alt="" />
              <span><strong>{b.label}</strong><small>{b.text}{b.onePerson ? '. One person only.' : ''}{b.limited ? `. Up to ${testerMax} people: ${testers.length} given.` : ''}</small></span>
              <span className="adm-badge-state">{saving === b.key ? 'Saving…' : on ? <><Icon name="check" size={16} />Given</> : 'Give'}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- overview ---------- */
const AUDIENCE = { public: 'Public', connections: 'Connections', me: 'Only me' };

function Overview({ u }) {
  const p = u.profile;
  const c = u.counts;
  const providers = (u.providers || []).map((x) => (x === 'email' ? 'Email and password' : x[0].toUpperCase() + x.slice(1))).join(', ');
  const rows = [
    ['Email', u.email || '—'],
    ['Email confirmed', u.email_confirmed_at ? fullDate(u.email_confirmed_at) : 'Not confirmed'],
    ['Signs in with', providers || '—'],
    ['Phone', u.phone || '—'],
    ['Birthday', u.birth_date ? new Date(`${u.birth_date}T00:00`).toLocaleDateString([], { dateStyle: 'long' }) : '—'],
    ['Joined', fullDate(u.signed_up_at)],
    ['Last sign-in', u.last_sign_in_at ? fullDate(u.last_sign_in_at) : 'Never'],
    ['Last on LINKA', u.last_active_at ? fullDate(u.last_active_at) : 'Not known'],
    ['Last action', u.last_action_at ? fullDate(u.last_action_at) : 'Nothing yet'],
    ['Lives in', p.location || '—'],
    ['Works as', p.occupation || '—'],
    ['Relationship', relationshipLabel(p.relationship_status) || '—'],
    ['Website', p.website || '—'],
    ['Bio', p.bio || '—'],
    ['In search', p.searchable ? 'Yes' : 'Hidden from search'],
    ['New posts go to', AUDIENCE[p.default_audience] || p.default_audience],
  ];
  const numbers = [
    ['Posts', c.posts], ['Comments', c.comments], ['Likes given', c.likes], ['Messages sent', c.messages],
    ['Chats', c.chats], ['Connections', c.connections], ['People blocked', c.blocked],
    ['Violations', c.violations],
  ];
  return (
    <div className="adm-cols">
      <section className="adm-card">
        <div className="adm-card-head"><h2>Account</h2></div>
        <dl className="adm-dl">
          {rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}
        </dl>
      </section>
      <section className="adm-card">
        <div className="adm-card-head"><h2>Numbers</h2></div>
        <div className="adm-numbers">
          {numbers.map(([k, v]) => <div key={k} className="adm-number"><span>{k}</span><strong>{Number(v || 0).toLocaleString()}</strong></div>)}
        </div>
      </section>
    </div>
  );
}

/* ---------- messages ---------- */
function Chats({ u }) {
  const p = u.profile;
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [asking, setAsking] = useState(null); // the chat waiting for a reason
  const [open, setOpen] = useState(null); // { chat, reason, msgs, more, at }
  const [older, setOlder] = useState(false);
  const threadRef = useRef(null);
  const bodyRef = useRef(null);
  const keepFromBottom = useRef(null); // keeps the reading place when older messages are added above
  const atBottom = useRef(true); // photos that finish loading keep the chat at its newest message
  const openedAt = open?.at;
  const msgs = open?.msgs;

  useEffect(() => {
    let alive = true;
    api.conversations(p.id).then((l) => { if (alive) setList(l); }).catch((e) => { if (alive) setErr(adminError(e)); });
    return () => { alive = false; };
  }, [p.id]);

  // A chat opens at its newest message, like Messenger; on narrow screens the chat sits under the list, so bring it into view.
  useEffect(() => {
    if (!openedAt) return;
    atBottom.current = true;
    const body = bodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
    if (window.matchMedia('(max-width: 1000px)').matches) threadRef.current?.scrollIntoView({ block: 'start' });
  }, [openedAt]);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body && keepFromBottom.current != null) { body.scrollTop = body.scrollHeight - keepFromBottom.current; keepFromBottom.current = null; }
  }, [msgs]);

  const loadOlder = async () => {
    setOlder(true);
    try {
      const msgs = await api.messages(open.chat.conversation_id, open.reason, open.msgs[0].created_at);
      const body = bodyRef.current;
      if (body) keepFromBottom.current = body.scrollHeight - body.scrollTop;
      setOpen((o) => ({ ...o, msgs: [...msgs, ...o.msgs], more: msgs.length === 200 }));
    } catch (e) { setErr(adminError(e)); } finally { setOlder(false); }
  };

  if (err && !list) return <ErrorNote text={err} />;
  if (!list) return <Loading />;
  if (!list.length) return <div className="adm-card"><Empty title="No chats" text={`${p.full_name} hasn't messaged anyone.`} /></div>;
  return (
    <div className="adm-chats">
      <section className="adm-card adm-chatlist" aria-label="Chats">
        <p className="adm-note"><Icon name="lock" size={16} />Opening a chat asks why, and saves your name, the time and the reason in the admin log.</p>
        <ul>
          {list.map((c) => (
            <li key={c.conversation_id}>
              <button type="button" className="adm-chatbtn" aria-current={open?.chat.conversation_id === c.conversation_id} onClick={() => setAsking(c)}>
                <Avatar src={c.other_avatar} name={c.other_name} size={40} />
                <span className="adm-person-text">
                  <span className="adm-person-name">{c.other_name}</span>
                  <span className="adm-person-sub">{plural(Number(c.messages), 'message')}{c.last_message_at ? ' · ' : ''}{c.last_message_at && <When at={c.last_message_at} />}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section ref={threadRef} className="adm-card adm-thread" aria-label="Messages">
        {!open && <Empty title="Choose a chat" text="Only read private messages to check a report or a violation." />}
        {open && (
          <>
            <div className="adm-thread-head">
              <Person id={open.chat.other_id} name={open.chat.other_name} username={open.chat.other_username} avatar={open.chat.other_avatar}
                sub={`Chat with ${p.full_name} · ${plural(Number(open.chat.messages), 'message')}`} />
              <span className="adm-muted adm-small">Opened for: {open.reason}</span>
            </div>
            <div ref={bodyRef} className="adm-thread-body" onScroll={(e) => { const b = e.currentTarget; atBottom.current = b.scrollHeight - b.scrollTop - b.clientHeight < 40; }}>
              {open.more && <button type="button" className="adm-btn adm-btn-small adm-older" disabled={older} onClick={loadOlder}>{older ? 'Loading…' : 'Show older messages'}</button>}
              {!open.msgs.length && <Empty title="No messages left" text="They may have been deleted." />}
              {open.msgs.map((m, i) => {
                const mine = m.sender_id === p.id;
                const day = formatDayLabel(m.created_at);
                const newDay = i === 0 || formatDayLabel(open.msgs[i - 1].created_at) !== day;
                return (
                  <Fragment key={m.id}>
                    {newDay && <div className="adm-day">{day}</div>}
                    <div className={`adm-msg${mine ? ' mine' : ''}`}>
                      <span className="adm-msg-who">{mine ? p.full_name : open.chat.other_name}{m.forwarded ? ' · Forwarded' : ''}</span>
                      {m.unsent_at
                        ? <span className="adm-bubble adm-unsent">Unsent a message</span>
                        : (
                          <>
                            {m.image_url && <Photo src={m.image_url} alt="Photo sent in the chat" className="adm-msg-img" onLoad={() => { const b = bodyRef.current; if (b && atBottom.current) b.scrollTop = b.scrollHeight; }} />}
                            {m.body && <span className="adm-bubble" dir="auto">{m.body}</span>}
                          </>
                        )}
                      <span className="adm-msg-time">{formatClock(m.created_at)}{m.read_at && mine ? ' · Seen' : ''}</span>
                    </div>
                  </Fragment>
                );
              })}
            </div>
          </>
        )}
      </section>
      {asking && (
        <ReasonDialog
          title={`Open the chat between ${p.full_name} and ${asking.other_name}?`}
          text="Private messages should only be read to check a report or a violation. Your name, the time and this reason are saved in the admin log, which every admin can see."
          label="Why are you opening this chat?" placeholder="e.g. Report of harassment from Mark" confirm="Open chat"
          onClose={() => setAsking(null)}
          onSubmit={async (reason) => {
            const msgs = await nice(api.messages(asking.conversation_id, reason));
            setOpen({ chat: asking, reason, msgs, more: msgs.length === 200, at: Date.now() });
            setAsking(null);
          }} />
      )}
    </div>
  );
}

/* ---------- posts ---------- */
function Posts({ u, onRemoved }) {
  const p = u.profile;
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [removing, setRemoving] = useState(null);
  const load = useCallback(async (before) => {
    setBusy(true); setErr('');
    try {
      const page = await api.posts(p.id, before);
      setRows((old) => (before ? [...(old || []), ...page] : page));
      setMore(page.length === 30);
    } catch (e) { setErr(adminError(e)); } finally { setBusy(false); }
  }, [p.id]);
  useEffect(() => { load(null); }, [load]);

  if (err && !rows) return <ErrorNote text={err} onRetry={() => load(null)} />;
  if (!rows) return <Loading />;
  if (!rows.length) return <div className="adm-card"><Empty title="No posts" text={`${p.full_name} hasn't posted anything.`} /></div>;
  return (
    <>
      <ul className="adm-posts">
        {rows.map((x) => (
          <li key={x.id} className="adm-card adm-post">
            <div className="adm-post-top">
              <span className="adm-pills">
                <Pill tone="gray">{x.community ? `Community: ${x.community}` : AUDIENCE[x.audience] || x.audience}</Pill>
                {x.is_share && <Pill tone="blue">Share</Pill>}
              </span>
              <span className="adm-muted adm-small">{fullDate(x.created_at)}{x.edited_at ? ' · Edited' : ''}</span>
            </div>
            {x.body && <p className="adm-post-body" dir="auto">{x.body}</p>}
            {x.images?.length > 0 && (
              <div className="adm-post-imgs">
                {x.images.slice(0, 4).map((src, i) => (
                  <Photo key={i} src={src} alt={`Photo ${i + 1} of the post`} loading="lazy">
                    {i === 3 && x.images.length > 4 && <span className="adm-post-more">+{x.images.length - 4}</span>}
                  </Photo>
                ))}
              </div>
            )}
            <div className="adm-post-foot">
              <span className="adm-muted adm-small">{plural(Number(x.likes), 'like')} · {plural(Number(x.comments), 'comment')}</span>
              <button type="button" className="adm-btn adm-btn-small adm-btn-danger-ghost" onClick={() => setRemoving(x)}><Icon name="trash" size={16} />Remove post</button>
            </div>
          </li>
        ))}
      </ul>
      {more && <button type="button" className="adm-btn adm-more" disabled={busy} onClick={() => load(rows[rows.length - 1].created_at)}>{busy ? 'Loading…' : 'Show more'}</button>}
      {removing && (
        <ReasonDialog title="Remove this post?" text="It is deleted for everyone, with its likes and comments. This can't be undone. The reason and the start of the post are saved in the admin log."
          label="Reason" placeholder="e.g. Hate speech" confirm="Remove post" danger onClose={() => setRemoving(null)}
          onSubmit={async (reason) => {
            await nice(api.deletePost(removing.id, reason));
            setRows((l) => l.filter((y) => y.id !== removing.id));
            setRemoving(null); toast('Post removed'); onRemoved?.();
          }} />
      )}
    </>
  );
}

/* ---------- violations ---------- */
function UserViolations({ u, onChange }) {
  const p = u.profile;
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [category, setCategory] = useState('spam');
  const [severity, setSeverity] = useState('medium');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.violations('all', p.id).then(setRows).catch((e) => setErr(adminError(e))), [p.id]);
  useEffect(() => { load(); }, [load]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.addViolation(p.id, category, severity, note.trim());
      setNote(''); toast('Violation recorded'); load(); onChange?.();
    } catch (ex) { toast(adminError(ex), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="adm-cols adm-cols-viol">
      <form className="adm-card adm-form" onSubmit={add}>
        <div className="adm-card-head"><h2>Record a violation</h2></div>
        <label htmlFor="adm-cat">What happened</label>
        <select id="adm-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.entries(CATEGORIES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <fieldset className="adm-seg-field">
          <legend>How serious</legend>
          <div className="adm-seg">
            {Object.entries(SEVERITY).map(([k, label]) => (
              <label key={k} className={severity === k ? 'on' : ''}>
                <input type="radio" name="adm-sev" value={k} checked={severity === k} onChange={() => setSeverity(k)} />{label}
              </label>
            ))}
          </div>
        </fieldset>
        <label htmlFor="adm-note">Note <span className="adm-muted">(only admins see it)</span></label>
        <textarea id="adm-note" rows={3} maxLength={1000} value={note} placeholder="What they did, links, report numbers…" onChange={(e) => setNote(e.target.value)} />
        <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record violation'}</button>
      </form>
      <section className="adm-card">
        <div className="adm-card-head"><h2>History</h2><span className="adm-muted adm-small">{rows ? plural(rows.length, 'violation') : ''}</span></div>
        {err && <ErrorNote text={err} onRetry={load} />}
        {!rows && !err && <Loading />}
        {rows && !rows.length && <Empty title="No violations" text={`${p.full_name} has a clean record.`} />}
        {rows && rows.length > 0 && <ul className="adm-viols">{rows.map((v) => <ViolationItem key={v.id} v={v} showUser={false} onResolved={() => { load(); onChange?.(); }} />)}</ul>}
      </section>
    </div>
  );
}
