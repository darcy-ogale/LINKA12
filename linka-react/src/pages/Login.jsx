import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useStyles } from '../hooks/useStyles';
import PasswordField, { MailIcon } from '../components/PasswordField';
import UiModal from '../components/UiModal';
import { signIn, signUp, signInWithProvider, authMessage, isValidEmail, passwordScore } from '../services/auth';
import { usernameAvailable } from '../services/profiles';
import { usernameProblem, USERNAME_MAX, USERNAME_HELP } from '../lib/username';
import styleCss from '../styles/style.css?inline';
import uiCss from '../styles/ui.css?inline';
import appCss from '../styles/app.css?inline';
import logo from '../assets/logo.png';

function Backdrop() {
  return (
    <div className="background">
      <div className="glow glow-one" /><div className="glow glow-two" /><div className="glow glow-three" />
    </div>
  );
}

export default function Login() {
  useStyles([styleCss, uiCss, appCss]);
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', ok: false });
  const [signup, setSignup] = useState(false);


  if (!loading && session) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) { setMsg({ text: 'Please enter your email and password.' }); return; }
    if (!isValidEmail(email.trim())) { setMsg({ text: 'Please enter a valid email address.' }); return; }
    setBusy(true); setMsg({ text: '' });
    try {
      await signIn(email.trim(), password, remember);
      navigate('/', { replace: true });
    } catch (err) {
      setMsg({ text: authMessage(err) });
      setBusy(false);
    }
  };

  const social = async (provider) => {
    if (provider === 'whatsapp') { setMsg({ text: "WhatsApp sign-in isn't available yet. Please log in with your email or Google." }); return; }
    try { await signInWithProvider(provider); } catch (err) { setMsg({ text: authMessage(err) }); }
  };

  return (
    <>
      <Backdrop />
      <main className="login-page">
        <section className="brand-section">
          <div className="brand-logo"><img className="brand-logo-image" src={logo} alt="LINKA" /></div>
          <div className="brand-text">
            <h1>Stay Close. Stay Connected.</h1>
            <p>Connect with the people who matter, share your moments, and build meaningful connections.</p>
          </div>
        </section>

        <section className="login-section">
          <div className="login-card">
            <div className="login-header">
              <h2>Welcome back</h2>
              <p>Log in to continue to LINKA</p>
            </div>

            <form id="loginForm" onSubmit={submit} noValidate>
              <div className="input-group">
                <label htmlFor="email">Email address</label>
                <div className="input-wrapper">
                  {MailIcon}
                  <input type="email" id="email" placeholder="Email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>

              <div className="input-group">
                <div className="password-label">
                  <label htmlFor="password">Password</label>
                  <Link to="/forgot-password" className="forgot-password">Forgot password?</Link>
                </div>
                <PasswordField id="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>

              <div className="form-options">
                <label className="remember">
                  <input type="checkbox" id="remember" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  <span className="custom-checkbox" />
                  <span>Remember me</span>
                </label>
              </div>

              <button type="submit" className={`login-button${busy ? ' loading' : ''}`} id="loginButton" disabled={busy}>
                <span className="button-text">Log in</span>
                <span className="loader" />
              </button>
              <div className="message" id="message" role="alert" style={{ color: msg.ok ? '#16804a' : '#d92d20' }}>{msg.text}</div>
            </form>

            <div className="divider"><span /><p>or continue with</p><span /></div>

            <div className="social-login">
              <button className="social-button" type="button" onClick={() => social('google')}>
                <svg viewBox="0 0 24 24">
                  <path d="M21.35 12.23c0-.79-.07-1.55-.23-2.27H12v4.3h5.23a4.47 4.47 0 0 1-1.94 2.93v2.43h3.14c1.84-1.69 2.92-4.18 2.92-7.39Z" fill="#4285F4" />
                  <path d="M12 21.5c2.63 0 4.84-.87 6.45-2.35l-3.14-2.43c-.87.58-1.98.92-3.31.92-2.55 0-4.72-1.72-5.5-4.04H3.25v2.51A9.74 9.74 0 0 0 12 21.5Z" fill="#34A853" />
                  <path d="M6.5 13.6a5.86 5.86 0 0 1 0-3.2V7.89H3.25a9.73 9.73 0 0 0 0 8.22L6.5 13.6Z" fill="#FBBC05" />
                  <path d="M12 6.36c1.43 0 2.71.49 3.73 1.46l2.8-2.8C16.84 3.46 14.63 2.5 12 2.5a9.74 9.74 0 0 0-8.75 5.39L6.5 10.4C7.28 8.08 9.45 6.36 12 6.36Z" fill="#EA4335" />
                </svg>
                Google
              </button>
              <button className="social-button" type="button" onClick={() => social('whatsapp')}>
                <svg viewBox="0 0 24 24" fill="#25D366" aria-hidden="true">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                </svg>
                WhatsApp
              </button>
            </div>

            <div className="signup">
              <span>Don't have an account?</span>
              <a href="#create" onClick={(e) => { e.preventDefault(); setSignup(true); }}>Create account</a>
            </div>
          </div>
        </section>
      </main>

      <div className={`loading-screen${busy ? ' show' : ''}`} aria-live="polite" aria-hidden={!busy}>
        <div className="glow glow-one" /><div className="glow glow-two" /><div className="glow glow-three" />
        <div className="loading-content">
          <div className="loading-logo"><span className="loading-ring" /><span className="loading-pulse" /><img src={logo} alt="LINKA" /></div>
          <div className="loading-bar"><span /></div>
          <p className="loading-text">Logging you in...</p>
        </div>
      </div>

      {signup && <SignUpModal onClose={() => setSignup(false)} onDone={(text) => { setSignup(false); setMsg({ text, ok: true }); }} />}
    </>
  );
}

function SignUpModal({ onClose, onDone }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ firstName: '', lastName: '', username: '', email: '', password: '', confirm: '', birthDate: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [top, setTop] = useState('');
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: '' })); };

  // live "is it free?" check for the username they type
  const [avail, setAvail] = useState(''); // '' | 'ok' | 'taken'
  const checked = useRef(new Map());
  const isFree = async (u) => {
    if (!checked.current.has(u)) checked.current.set(u, await usernameAvailable(u));
    return checked.current.get(u);
  };

  useEffect(() => {
    setAvail('');
    const u = f.username.trim().toLowerCase();
    if (usernameProblem(u)) return undefined;
    let stale = false;
    const t = setTimeout(async () => {
      try { const ok = await isFree(u); if (!stale) setAvail(ok ? 'ok' : 'taken'); } catch { /* unknown: say nothing */ }
    }, 350);
    return () => { stale = true; clearTimeout(t); };
  }, [f.username]);

  const onUsername = (e) => {
    const v = e.target.value.toLowerCase().replace(/\s+/g, '');
    setF((x) => ({ ...x, username: v }));
    setErrors((x) => ({ ...x, username: '' }));
  };

  const validate = async () => {
    const er = {};
    if (!f.firstName.trim()) er.firstName = 'Please enter your first name.';
    if (!f.lastName.trim()) er.lastName = 'Please enter your last name.';
    const u = f.username.trim().toLowerCase();
    const problem = usernameProblem(u);
    if (problem) er.username = problem;
    if (!isValidEmail(f.email.trim())) er.email = 'Please enter a valid email address.';
    if (f.password.length < 8 || passwordScore(f.password) < 3) er.password = 'Use 8+ characters with an uppercase letter, a number or a symbol.';
    if (f.confirm !== f.password) er.confirm = 'The passwords do not match.';
    if (!f.birthDate) er.birthDate = 'Please enter your date of birth.';
    else {
      const age = (Date.now() - new Date(f.birthDate).getTime()) / (365.25 * 86400000);
      if (age < 13) er.birthDate = 'You must be at least 13 years old to join LINKA.';
      if (age > 120 || age < 0) er.birthDate = 'Please enter a valid date of birth.';
    }
    if (!er.username) {
      try { if (!(await usernameAvailable(u))) er.username = 'That username is taken.'; } catch { /* the database will enforce it */ }
    }
    return er;
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setTop('');
    const er = await validate();
    setErrors(er);
    if (Object.keys(er).length) { setBusy(false); return; }
    try {
      const { needsConfirmation } = await signUp({ ...f, email: f.email.trim(), fullName: `${f.firstName.trim()} ${f.lastName.trim()}`, username: f.username.trim().toLowerCase() });
      if (needsConfirmation) onDone('Account created! Check your email and click the confirmation link, then log in.');
      else navigate('/', { replace: true });
    } catch (err) { setTop(authMessage(err)); setBusy(false); }
  };

  const Err = ({ k }) => (errors[k] ? <p className="lk-field-err" role="alert">{errors[k]}</p> : null);

  return (
    <UiModal title="Create your LINKA account" onClose={onClose}>
      <form className="ui-form" onSubmit={submit} noValidate>
        <div className="ui-row-2">
          <div className="ui-field"><label htmlFor="su-first">First name</label><input id="su-first" placeholder="First name" autoComplete="given-name" value={f.firstName} onChange={set('firstName')} /><Err k="firstName" /></div>
          <div className="ui-field"><label htmlFor="su-last">Last name</label><input id="su-last" placeholder="Last name" autoComplete="family-name" value={f.lastName} onChange={set('lastName')} /><Err k="lastName" /></div>
        </div>
        <div className="ui-field"><label htmlFor="su-user">Username</label><input id="su-user" placeholder="e.g. darcy12" autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={USERNAME_MAX} value={f.username} onChange={onUsername} /><Err k="username" />
          {!errors.username && avail === 'ok' && <p className="lk-field-ok" aria-live="polite">✓ This username is available.</p>}
          {!errors.username && avail === 'taken' && <p className="lk-field-err" role="alert">That username is taken.</p>}
          {!errors.username && !avail && <p className="lk-hint">{USERNAME_HELP}</p>}</div>
        <div className="ui-field"><label htmlFor="su-email">Email</label><input id="su-email" type="email" placeholder="you@example.com" autoComplete="email" value={f.email} onChange={set('email')} /><Err k="email" /></div>
        <div className="ui-field"><label htmlFor="su-pass">Password</label><input id="su-pass" type="password" placeholder="Create a password" autoComplete="new-password" value={f.password} onChange={set('password')} /><Err k="password" /></div>
        <div className="ui-field"><label htmlFor="su-conf">Confirm password</label><input id="su-conf" type="password" placeholder="Re-enter password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} /><Err k="confirm" /></div>
        <div className="ui-field"><label htmlFor="su-dob">Date of birth</label><input id="su-dob" type="date" max={new Date().toISOString().slice(0, 10)} value={f.birthDate} onChange={set('birthDate')} /><Err k="birthDate" /></div>
        {top && <p className="lk-field-err" role="alert">{top}</p>}
        <div className="ui-actions"><button type="submit" className="ui-btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button></div>
      </form>
    </UiModal>
  );
}
