import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../lib/supabase';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import { updateProfile, usernameAvailable } from '../services/profiles';
import { isValidEmail } from '../services/auth';
import { friendlyError } from '../lib/format';
import { usernameProblem, USERNAME_MAX } from '../lib/username';

export default function Account() {
  const { user, profile, setProfile } = useAuth();
  const { toast } = useToast();
  const [f, setF] = useState({ full_name: profile.full_name || '', username: profile.username || '', email: user.email || '', bio: profile.bio || '' });
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErr((x) => ({ ...x, [k]: '' })); };

  const save = async (e) => {
    e.preventDefault();
    const er = {};
    const username = f.username.trim().replace(/^@/, '').toLowerCase();
    const email = f.email.trim().toLowerCase();
    if (f.full_name.trim().length < 2) er.full_name = 'Enter your full name.';
    const problem = usernameProblem(username, profile.username);
    if (problem) er.username = problem;
    if (!isValidEmail(email)) er.email = 'Enter a valid email address.';
    if (f.bio.length > 300) er.bio = 'Bio can be at most 300 characters.';
    setErr(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      if (username !== profile.username && !(await usernameAvailable(username))) { setErr({ username: 'That username is already taken.' }); setBusy(false); return; }
      setProfile(await updateProfile(user.id, { full_name: f.full_name.trim(), username, bio: f.bio.trim() }));
      if (email !== (user.email || '').toLowerCase()) {
        const { error } = await supabase.auth.updateUser({ email });
        if (error) throw error;
        toast('Saved. Check both inboxes to confirm your new email address.');
      } else toast('Account updated');
    } catch (x) { toast(friendlyError(x), 'error'); }
    setBusy(false);
  };

  return (
    <SectionLayout>
      <PageHead title="Account" />
      <form className="fb-card fb-form" onSubmit={save} noValidate>
        <label>Full name<input value={f.full_name} onChange={set('full_name')} maxLength={80} />{err.full_name && <small className="lk-ferr">{err.full_name}</small>}</label>
        <label>Username<input value={f.username} onChange={set('username')} maxLength={USERNAME_MAX} autoCapitalize="none" />{err.username && <small className="lk-ferr">{err.username}</small>}</label>
        <label>Email<input type="email" value={f.email} onChange={set('email')} />{err.email && <small className="lk-ferr">{err.email}</small>}</label>
        <label>Bio<textarea value={f.bio} onChange={set('bio')} maxLength={300} rows={4} />{err.bio && <small className="lk-ferr">{err.bio}</small>}</label>
        <button className="ui-btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </SectionLayout>
  );
}
