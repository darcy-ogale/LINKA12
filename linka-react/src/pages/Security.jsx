import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import UiModal from '../components/UiModal';
import PasswordField from '../components/PasswordField';
import { changePassword, passwordRules, passwordScore } from '../services/auth';
import { friendlyError } from '../lib/format';

function ChangePassword({ onClose }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [cur, setCur] = useState(''); const [next, setNext] = useState(''); const [again, setAgain] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (passwordScore(next) < Object.keys(passwordRules).length) return setError('Use at least 8 characters with upper and lower case letters, a number and a symbol.');
    if (next !== again) return setError('The new passwords do not match.');
    if (next === cur) return setError('Choose a password different from the current one.');
    setBusy(true); setError('');
    try { await changePassword(user.email, cur, next); toast('Password changed'); onClose(); }
    catch (x) { setError(friendlyError(x)); }
    setBusy(false);
  };
  return (
    <UiModal title="Change password" onClose={onClose}>
      <form onSubmit={submit} className="lk-modal-form" noValidate>
        <div className="input-group"><label htmlFor="cp-cur">Current password</label><PasswordField id="cp-cur" value={cur} onChange={(e) => setCur(e.target.value)} placeholder="Current password" autoComplete="current-password" /></div>
        <div className="input-group"><label htmlFor="cp-new">New password</label><PasswordField id="cp-new" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password" autoComplete="new-password" /></div>
        <div className="input-group"><label htmlFor="cp-again">Confirm new password</label><PasswordField id="cp-again" value={again} onChange={(e) => setAgain(e.target.value)} placeholder="Confirm new password" autoComplete="new-password" /></div>
        {error && <p className="lk-ferr" role="alert">{error}</p>}
        <div className="ui-actions"><button type="button" className="ui-btn" onClick={onClose}>Cancel</button><button className="ui-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </UiModal>
  );
}

export default function Security() {
  const { user, signOut } = useAuth();
  const { toast, confirm } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const last = user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown';
  const hasPassword = user.app_metadata?.provider === 'email' || user.identities?.some((i) => i.provider === 'email');

  const everywhere = async () => {
    if (!(await confirm({ title: 'Sign out everywhere?', message: 'You will be signed out on every device, including this one.', confirmLabel: 'Sign out everywhere', danger: true }))) return;
    try { await signOut('global'); navigate('/login'); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  return (
    <SectionLayout>
      <PageHead title="Security" />
      <div className="fb-card fb-list">
        <div className="section-row"><div className="grow"><strong>Password</strong><small>{hasPassword ? 'Change the password you use to log in.' : 'You sign in with a social account, so there is no LINKA password.'}</small></div>
          {hasPassword && <button type="button" onClick={() => setOpen(true)}>Change</button>}</div>
        <div className="section-row"><div className="grow"><strong>Last sign-in</strong><small>{last}</small></div></div>
        <div className="section-row"><div className="grow"><strong>Sign out of all devices</strong><small>Ends every active session for your account.</small></div>
          <button type="button" className="secondary" onClick={everywhere}>Sign out</button></div>
      </div>
      {open && <ChangePassword onClose={() => setOpen(false)} />}
    </SectionLayout>
  );
}
