import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import logo from '../assets/homelogo.png';
import { plural } from '../lib/format';
import { adminError, api } from './db';
import { Empty, ErrorNote, Icon, Loading, PageHead } from './ui';
import { ActivityRow, AdminLogList, ViolationItem } from './Lists';

const num = (n) => Number(n || 0).toLocaleString();

/**
 * The top of the dashboard answers one question: does anything need me right now?
 * Open violations turn it into a call to review them; otherwise it says all is clear.
 */
function Status({ ov }) {
  const open = Number(ov.open_violations || 0);
  const flagged = Number(ov.flagged_users || 0);
  return (
    <section className={`adm-hero${open > 0 ? ' adm-hero-alert' : ''}`} aria-label="Status">
      <div className="adm-hero-text">
        <h1>{open > 0 ? `${plural(open, 'violation')} ${open === 1 ? 'needs' : 'need'} review` : 'All clear'}</h1>
        <p>
          {open > 0
            ? `${plural(flagged, 'person has', 'people have')} open violations. `
            : 'No open violations, nothing needs your attention right now. '}
          {`${plural(Number(ov.new_7d || 0), 'person', 'people')} joined this week, and ${num(ov.active_24h)} ${Number(ov.active_24h) === 1 ? 'was' : 'were'} active in the last day.`}
        </p>
        <div className="adm-hero-actions">
          {open > 0
            ? <Link className="adm-btn adm-btn-light" to="/admin/violations"><Icon name="flag" size={17} />Review violations</Link>
            : <Link className="adm-btn adm-btn-light" to="/admin/activity"><Icon name="pulse" size={17} />See activity</Link>}
          <Link className="adm-btn adm-btn-glass" to="/admin/users"><Icon name="users" size={17} />Find a person</Link>
        </div>
      </div>
      <img className="adm-hero-mark" src={logo} alt="" aria-hidden="true" />
    </section>
  );
}

/** One number in the strip under the status. Links to the list it counts, when there is one. */
function Stat({ label, value, to, alert }) {
  const hot = alert && Number(value) > 0;
  const body = (
    <>
      <span className="adm-stat-label">{label}</span>
      <span className="adm-stat-value">{num(value)}</span>
      {hot && <span className="adm-stat-note">Needs review</span>}
    </>
  );
  const cls = `adm-stat${hot ? ' adm-stat-hot' : ''}`;
  return to ? <Link className={cls} to={to}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function Dashboard() {
  const [ov, setOv] = useState(null);
  const [viol, setViol] = useState(null);
  const [acts, setActs] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    setErr('');
    Promise.all([api.overview(), api.violations('open'), api.activity()])
      .then(([o, v, a]) => { setOv(o); setViol(v); setActs(a); })
      .catch((e) => setErr(adminError(e)));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (err) return <div className="adm-page"><PageHead title="Dashboard" /><ErrorNote text={err} onRetry={load} /></div>;
  if (!ov) return <div className="adm-page"><PageHead title="Dashboard" /><Loading /></div>;
  return (
    <div className="adm-page">
      <Status ov={ov} />

      <section className="adm-stats" aria-label="Numbers">
        <Stat label="People" value={ov.users} to="/admin/users" />
        <Stat label="New this week" value={ov.new_7d} to="/admin/users?filter=new" />
        <Stat label="Active in the last day" value={ov.active_24h} to="/admin/activity" />
        <Stat label="Posts in the last day" value={ov.posts_24h} />
        <Stat label="Messages in the last day" value={ov.messages_24h} />
        <Stat label="Open violations" value={ov.open_violations} to="/admin/violations" alert />
        <Stat label="People with open violations" value={ov.flagged_users} to="/admin/users?filter=violations" />
        <Stat label="Deactivated accounts" value={ov.deactivated} to="/admin/users?filter=deactivated" />
      </section>

      <div className="adm-cols">
        <section className="adm-card">
          <div className="adm-card-head"><h2>Needs review</h2><Link className="adm-link" to="/admin/violations">All violations</Link></div>
          {viol.length
            ? <ul className="adm-viols">{viol.slice(0, 5).map((v) => <ViolationItem key={v.id} v={v} onResolved={load} />)}</ul>
            : <Empty title="No open violations" text="Violations you record on someone's page show up here until they're resolved." />}
        </section>
        <section className="adm-card">
          <div className="adm-card-head"><h2>Latest activity</h2><Link className="adm-link" to="/admin/activity">All activity</Link></div>
          {acts.length
            ? <ul className="adm-rows">{acts.slice(0, 8).map((r) => <ActivityRow key={r.id} r={r} />)}</ul>
            : <Empty icon="pulse" title="No activity yet" text="Sign-ins, posts, messages and more show up here as people use LINKA." />}
        </section>
      </div>

      <section className="adm-card">
        <div className="adm-card-head"><h2>Recent admin actions</h2><Link className="adm-link" to="/admin/log">Admin log</Link></div>
        <AdminLogList limit={5} />
      </section>
    </div>
  );
}
