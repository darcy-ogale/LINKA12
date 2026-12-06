import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useStyles } from '../hooks/useStyles';
import PasswordField, { MailIcon } from '../components/PasswordField';
import { isNetworkError, reportNetworkProblem } from '../lib/network';
import { isValidEmail, sendRecoveryEmail, verifyRecoveryCode, setNewPassword, authMessage, passwordRules, passwordScore } from '../services/auth';
import styleCss from '../styles/style.css?inline';
import forgotCss from '../styles/forgot.css?inline';
import appCss from '../styles/app.css?inline';
import logo from '../assets/logo.png';

const LEVEL = [
  { name: ' ', color: '#eaecf0' },
  { name: 'Weak', color: '#d92d20' },
  { name: 'Fair', color: '#f79009' },
  { name: 'Good', color: '#2e90fa' },
  { name: 'Strong', color: '#12a15f' },
];

/**
 * Account recovery. Same three steps as the original design:
 *  1) email  2) 6-digit code (or the link in the same email)  3) new password.
 * `/reset-password` (the link in the email) opens directly at step 3.
 */
export default function ForgotPassword({ fromLink = false }) {
  useStyles([styleCss, forgotCss, appCss]);
  const { session, recovery, signOut } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const boxes = useRef([]);

  useEffect(() => { if (fromLink && session && recovery) setStep(2); }, [fromLink, session, recovery]);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const err = (k, v = '') => setErrs((e) => ({ ...e, [k]: v }));

  const send = async (e) => {
    e?.preventDefault();
    if (!isValidEmail(email.trim())) { err('e1', 'Please enter a valid email address.'); return; }
    err('e1'); setBusy(true);
    try {
      await sendRecoveryEmail(email.trim());
      setStep(1); setWait(30); setDigits(['', '', '', '', '', '']);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    } catch (ex) { if (isNetworkError(ex)) reportNetworkProblem(); else err('e1', authMessage(ex)); }
    setBusy(false);
  };

  const setDigit = (i, v) => {
    const d = v.replace(/\D/g, '').slice(0, 1);
    setDigits((x) => x.map((c, k) => (k === i ? d : c)));
    err('e2');
    if (d && boxes.current[i + 1]) boxes.current[i + 1].focus();
  };
  const onPaste = (e) => {
    const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!d) return;
    e.preventDefault();
    setDigits(Array.from({ length: 6 }, (_, k) => d[k] || ''));
    boxes.current[Math.min(d.length, 5)]?.focus();
  };

  const verify = async (e) => {
    e.preventDefault();
    const code = digits.join('');
    if (code.length < 6) { err('e2', 'Enter all 6 digits.'); return; }
    setBusy(true);
    try { await verifyRecoveryCode(email.trim(), code); setStep(2); }
    catch (ex) { if (isNetworkError(ex)) reportNetworkProblem(); else err('e2', authMessage(ex)); }
    setBusy(false);
  };

  const score = passwordScore(pw1);
  const lv = !pw1 ? 0 : score <= 1 ? 1 : score;
  const reset = async (e) => {
    e.preventDefault();
    if (pw1.length < 8 || score < 3) { err('e3', 'Choose a stronger password (8+ characters plus uppercase, number or symbol).'); return; }
    if (pw1 !== pw2) { err('e3', 'The passwords do not match.'); return; }
    setBusy(true); err('e3');
    try { await setNewPassword(pw1); await signOut(); setStep(3); }
    catch (ex) { if (isNetworkError(ex)) reportNetworkProblem(); else err('e3', authMessage(ex)); }
    setBusy(false);
  };

  const stepCls = (n) => `${step === n ? 'active' : ''}${step > n ? ' done' : ''}`.trim();
  const masked = email.replace(/^(.{2}).*(@.*)$/, '$1•••$2');

  return (
    <>
      <div className="background"><div className="glow glow-one" /><div className="glow glow-two" /><div className="glow glow-three" /></div>
      <main className="login-page">
        <section className="brand-section">
          <div className="brand-logo"><img className="brand-logo-image" src={logo} alt="LINKA" /></div>
          <div className="brand-text">
            <h1>Account recovery</h1>
            <p>Regain access to your account in three quick, secure steps. We will never ask for your current password.</p>
            <ul className="fp-points">
              <li><span>✓</span> Verification sent to your email</li>
              <li><span>✓</span> Links and codes expire for your safety</li>
              <li><span>✓</span> Strong password required</li>
            </ul>
          </div>
        </section>

        <section className="login-section">
          <div className="login-card fp-card">
            <ol className="fp-steps" aria-label="Progress">
              <li className={stepCls(0)} data-s="1"><i>1</i><span>Find account</span></li>
              <li className={stepCls(1)} data-s="2"><i>2</i><span>Verify</span></li>
              <li className={step === 3 ? 'done' : stepCls(2)} data-s="3"><i>3</i><span>New password</span></li>
            </ol>

            <form className={`fp-step${step === 0 ? ' show' : ''}`} onSubmit={send} noValidate>
              <div className="fp-icon">🔍</div>
              <h2>Forgot your password?</h2>
              <p className="fp-sub">Enter the email address linked to your LINKA account and we will email you a verification code and link.</p>
              <div className="input-group">
                <label htmlFor="fpEmail">Email address</label>
                <div className="input-wrapper">
                  {MailIcon}
                  <input type="email" id="fpEmail" placeholder="you@example.com" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); err('e1'); }} />
                </div>
                <p className="fp-error" role="alert">{errs.e1}</p>
              </div>
              <button className="fp-btn" type="submit" disabled={busy}>{busy && step === 0 ? 'Sending...' : 'Send code'}</button>
              <Link className="fp-back" to="/login">← Back to log in</Link>
            </form>

            <form className={`fp-step${step === 1 ? ' show' : ''}`} onSubmit={verify} noValidate>
              <div className="fp-icon">📨</div>
              <h2>Check your email</h2>
              <p className="fp-sub">We sent a message to <b>{masked}</b>. Enter the 6-digit code below, or simply click the link in that email.</p>
              <div className="fp-code" onPaste={onPaste}>
                {digits.map((d, i) => (
                  <input key={i} ref={(el) => { boxes.current[i] = el; }} inputMode="numeric" maxLength={1} aria-label={`Digit ${i + 1}`} value={d}
                    className={errs.e2 ? 'bad' : ''} onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Backspace' && !d && boxes.current[i - 1]) { boxes.current[i - 1].focus(); } }} />
                ))}
              </div>
              <p className="fp-error center" role="alert">{errs.e2}</p>
              <button className="fp-btn" type="submit" disabled={busy}>{busy && step === 1 ? 'Verifying...' : 'Verify code'}</button>
              <p className="fp-resend">Did not get it? <button type="button" disabled={wait > 0 || busy} onClick={send}>Resend code</button> <span>{wait > 0 ? `in ${wait}s` : ''}</span></p>
              <button className="fp-back as-btn" type="button" onClick={() => { setStep(0); setWait(0); }}>← Use a different email</button>
            </form>

            <form className={`fp-step${step === 2 ? ' show' : ''}`} onSubmit={reset} noValidate>
              <div className="fp-icon">🔐</div>
              <h2>Create a new password</h2>
              <p className="fp-sub">Choose a strong password you have not used before.</p>
              <div className="input-group">
                <label htmlFor="pw1">New password</label>
                <PasswordField id="pw1" value={pw1} onChange={(e) => setPw1(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" eyeClass="fp-eye" />
                <div className="fp-meter"><i style={{ width: `${lv * 25}%`, background: LEVEL[lv].color }} /></div>
                <p className="fp-strength" style={{ color: lv ? LEVEL[lv].color : '#667085' }}>{LEVEL[lv].name}</p>
                <ul className="fp-rules">
                  {[['len', '8+ characters'], ['up', 'Uppercase letter'], ['num', 'A number'], ['sym', 'A symbol']].map(([k, label]) => (
                    <li key={k} className={passwordRules[k](pw1) ? 'ok' : ''}>{label}</li>
                  ))}
                </ul>
              </div>
              <div className="input-group">
                <label htmlFor="pw2">Confirm password</label>
                <PasswordField id="pw2" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Re-enter password" autoComplete="new-password" eyeClass="fp-eye" />
                <p className="fp-error" role="alert">{errs.e3}</p>
              </div>
              <button className="fp-btn" type="submit" disabled={busy || !(session)}>{busy ? 'Saving...' : 'Reset password'}</button>
              {!session && <p className="fp-error center">Your recovery session has expired. Start again from the first step.</p>}
            </form>

            <div className={`fp-step${step === 3 ? ' show' : ''}`}>
              <div className="fp-check">✓</div>
              <h2>Password updated</h2>
              <p className="fp-sub">Your password was changed successfully. You can now log in with your new password.</p>
              <a className="fp-btn as-link" href="/login" onClick={(e) => { e.preventDefault(); navigate('/login'); }}>Back to log in</a>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
