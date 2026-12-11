import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { adminDb, adminError, api } from './db';
import { Icon, Loading, OnlineProvider, ToastHost } from './ui';
import { Dashboard } from './Dashboard';
import { UsersPage } from './Users';
import { UserPage } from './UserPage';
import { ActivityPage, AdminLogPage, ViolationsPage } from './Lists';
import logo from '../assets/homelogo.png';
import './admin.css';

/**
 * The LINKA admin control panel, at /admin. It is separate from the app: its own sign-in (an admin account, not your
 * personal one), its own saved session, and nothing in LINKA links here. Who is an admin is decided in the database
 * (supabase/admin.sql → private.make_admin), and the database refuses every admin request from anybody else.
 */
export default function AdminApp() {
  const [session, setSession] = useState(undefined); // undefined while reading the saved sign-in
  const [access, setAccess] = useState(null); // null = checking, true = admin, false = not an admin, { error }

  useEffect(() => {
    document.title = 'LINKA Admin';
    const h = document.documentElement; // nothing of the app's loading screen or dark mode carries over
    [...h.classList].filter((c) => c.startsWith('lk-')).forEach((c) => h.classList.remove(c));
    document.body.classList.remove('dark');
    document.body.classList.add('adm-body');
    // the panel's own typeface (only loaded here, not in the app)
    if (!document.getElementById('adm-font')) {
      const l = document.createElement('link');
      l.id = 'adm-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
      document.head.appendChild(l);
    }
    adminDb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = adminDb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user?.id;
  useEffect(() => {
    if (!uid) { setAccess(null); return undefined; }
    let alive = true;
    setAccess(null);
    api.isAdmin()
      .then((ok) => { if (alive) setAccess(ok === true); })
      .catch((e) => { if (alive) setAccess({ error: adminError(e) }); });
    return () => { alive = false; };
  }, [uid]);

  if (session === undefined || (session && access === null)) return <div className="adm-center"><Loading /></div>;
  if (!session) return <AdminLogin />;
  if (access !== true) return <NoAccess email={session.user.email} error={access?.error} />;
  return (
    <ToastHost>
      <OnlineProvider>
        <Routes>
          <Route path="/admin" element={<Shell email={session.user.email} />}>
            <Route index element={<Dashboard />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="users/:id" element={<UserPage />} />
            <Route path="violations" element={<ViolationsPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="log" element={<AdminLogPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Route>
        </Routes>
      </OnlineProvider>
    </ToastHost>
  );
}

function Brand() {
  return <span className="adm-brand"><img src={logo} alt="" /><span>LINKA</span><em>Admin</em></span>;
}

function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) { setErr('Enter the admin email and password.'); return; }
    setBusy(true); setErr('');
    const { error } = await adminDb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) { setErr(adminError(error)); setBusy(false); }
  };
  return (
    <main className="adm-center adm-login">
      <form className="adm-card adm-login-card" onSubmit={submit} noValidate>
        <Brand />
        <h1>Sign in to the control panel</h1>
        <p className="adm-muted">Use your admin account. It's separate from your LINKA account.</p>
        <label htmlFor="adm-email">Email</label>
        <input id="adm-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="adm-pass">Password</label>
        <input id="adm-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {err && <p className="adm-field-error" role="alert">{err}</p>}
        <button type="submit" className="adm-btn adm-btn-primary adm-btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="adm-login-foot"><Icon name="lock" size={15} />Only accounts made admins in the database can open the panel.</p>
      </form>
    </main>
  );
}

function NoAccess({ email, error }) {
  return (
    <main className="adm-center adm-login">
      <div className="adm-card adm-login-card">
        <Brand />
        <h1>{error ? 'The panel could not open' : 'This account is not an admin'}</h1>
        <p className="adm-muted">{error || `${email} can't use the control panel. Sign in with an admin account instead.`}</p>
        <button type="button" className="adm-btn adm-btn-primary adm-btn-block" onClick={() => adminDb.auth.signOut()}>Sign out</button>
      </div>
    </main>
  );
}

const NAV = [
  { to: '/admin', label: 'Dashboard', icon: 'grid', end: true },
  { to: '/admin/users', label: 'Users', icon: 'users' },
  { to: '/admin/violations', label: 'Violations', icon: 'flag', count: 'open_violations' },
  { to: '/admin/activity', label: 'Activity', icon: 'pulse' },
  { to: '/admin/log', label: 'Admin log', icon: 'shield' },
];

/** Find a person from any page: Enter opens the Users list with that search. */
function TopSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const go = (e) => {
    e.preventDefault();
    const text = q.trim();
    navigate(text ? `/admin/users?q=${encodeURIComponent(text)}` : '/admin/users');
    setQ('');
  };
  return (
    <form className="adm-topsearch" role="search" onSubmit={go}>
      <Icon name="search" size={18} />
      <label htmlFor="adm-topsearch" className="adm-sr">Find a person</label>
      <input id="adm-topsearch" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person by name, @username or email" autoComplete="off" />
    </form>
  );
}

function Shell({ email }) {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState(null);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
    api.overview().then(setCounts).catch(() => {}); // keeps the Violations number in the menu current
  }, [pathname]);
  return (
    <div className="adm">
      {open && <div className="adm-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside className={`adm-side${open ? ' open' : ''}`}>
        <Brand />
        <nav className="adm-navlist" aria-label="Control panel">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="adm-nav">
              <Icon name={n.icon} />{n.label}
              {n.count && counts?.[n.count] > 0 && <span className="adm-nav-count" aria-label={`${counts[n.count]} open`}>{counts[n.count]}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="adm-me">
          <span className="adm-me-av" aria-hidden="true">{(email || 'A').charAt(0).toUpperCase()}</span>
          <span className="adm-me-text">
            <span className="adm-me-label">Signed in as</span>
            <span className="adm-me-email" title={email}>{email}</span>
          </span>
          <button type="button" className="adm-icon-btn adm-signout" onClick={() => adminDb.auth.signOut()} aria-label="Sign out" title="Sign out"><Icon name="logout" /></button>
        </div>
      </aside>
      <div className="adm-column">
        <header className="adm-topbar">
          <button type="button" className="adm-icon-btn adm-menu-btn" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}><Icon name="menu" /></button>
          <span className="adm-topbar-brand"><Brand /></span>
          <TopSearch />
          <a className="adm-btn adm-btn-ghost adm-open-app" href="/" target="_blank" rel="noreferrer"><Icon name="external" size={16} /><span>Open LINKA</span></a>
        </header>
        <main className="adm-main"><Outlet /></main>
      </div>
    </div>
  );
}

