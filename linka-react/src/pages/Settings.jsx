import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import EditProfileModal from '../components/EditProfileModal';
import { AvatarImg } from '../components/Avatar';
import { IconBell, IconChat, IconSettings, IconLock, IconShield, IconBlock, IconAccount, IconHelp, IconLogout } from '../components/Icons';
import { updateProfile } from '../services/profiles';
import { usePush } from '../hooks/usePush';
import { sendTestPush } from '../lib/push';
import { friendlyError } from '../lib/format';

function Switch({ checked, onChange, disabled }) {
  return <label className="switch"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><i /></label>;
}

/** "Push notifications on this device": messages, calls and activity arrive even when LINKA is closed. Where they cannot work it says why. */
function PushRow() {
  const push = usePush();
  const { toast } = useToast();
  const [testing, setTesting] = useState(false);
  if (!push.supported && !push.installFirst && !push.reason) return null;
  const blocked = push.permission === 'denied';
  const text = push.installFirst ? 'On iPhone, tap Share, then “Add to Home Screen”, and open LINKA from there.'
    : !push.supported ? push.reason
    : blocked ? 'Blocked in your browser settings. Allow notifications for LINKA there, then come back.'
    : push.on ? 'Messages, calls and activity reach this device even when LINKA is closed.'
    : 'Get messages and calls on this device, even when LINKA is closed.';
  const change = async (on) => {
    if (!on) { await push.disable(); toast('Notifications are off on this device'); return; }
    const result = await push.enable();
    if (result === 'on') toast('Notifications are on');
    else if (result === 'denied') toast('Notifications are blocked. Allow them for LINKA in your browser settings.', 'error');
    else if (result === 'error') toast('Could not turn on notifications. Try again in a moment.', 'error');
  };
  const test = async () => {
    setTesting(true);
    try {
      const r = await sendTestPush();
      if (r.sent > 0) toast('Test sent. It should appear in a few seconds.');
      else if (!r.devices) toast('This device is not registered yet. Switch notifications off and on again.', 'error');
      else toast(`The phone's push service refused it (${r.failed?.[0] || 'unknown reason'}).`, 'error');
    } catch (e) { toast(e.message || 'Could not send the test.', 'error'); }
    setTesting(false);
  };
  return (
    <div className="setting-row"><span className="fb-ic blue"><IconBell /></span>
      <div className="setting-copy"><strong>Push notifications on this device</strong><span>{text}</span>
        {push.on && <button type="button" className="fb-btn sec" style={{ marginTop: 8 }} onClick={test} disabled={testing}>{testing ? 'Sending…' : 'Send a test notification'}</button>}
      </div>
      <Switch checked={push.on} disabled={push.busy || blocked || push.installFirst || !push.supported} onChange={change} /></div>
  );
}

export default function Settings() {
  const { user, profile, setProfile, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);

  const set = async (patch, msg) => {
    const prev = profile;
    setProfile({ ...profile, ...patch });
    try { setProfile(await updateProfile(user.id, patch)); if (msg) toast(msg); }
    catch (e) { setProfile(prev); toast(friendlyError(e), 'error'); }
  };
  const logout = async () => { await signOut('local'); navigate('/login'); };

  const Link2 = ({ to, icon: Ic, title, text, danger, onClick }) => {
    const inner = (<><span className={`fb-ic ${danger ? 'red' : 'blue'}`}><Ic /></span><div className="setting-copy"><strong>{title}</strong><span>{text}</span></div><b>›</b></>);
    return onClick
      ? <a className={`setting-row link-row${danger ? ' danger' : ''}`} href="#logout" onClick={(e) => { e.preventDefault(); onClick(); }}>{inner}</a>
      : <Link className="setting-row link-row" to={to}>{inner}</Link>;
  };

  return (
    <SectionLayout base="settings">
      <PageHead title="Settings" subtitle="Manage your account and preferences" />
      <section className="fb-card">
        <div className="settings-profile fb-sprof">
          <AvatarImg profile={profile} />
          <div className="g"><b>{profile.full_name}</b><small>@{profile.username}</small></div>
          <button type="button" className="fb-btn sec" onClick={() => setEdit(true)}>Edit profile</button>
        </div>
      </section>
      <section className="fb-card">
        <h2>Preferences</h2>
        <PushRow />
        <div className="setting-row"><span className="fb-ic blue"><IconBell /></span><div className="setting-copy"><strong>Activity notifications</strong><span>Likes, comments, mentions and connection requests.</span></div>
          <Switch checked={profile.notify_activity} onChange={(v) => set({ notify_activity: v })} /></div>
        <div className="setting-row"><span className="fb-ic blue"><IconChat /></span><div className="setting-copy"><strong>Message notifications</strong><span>An unread badge, and a push notification, when someone messages you.</span></div>
          <Switch checked={profile.notify_messages} onChange={(v) => set({ notify_messages: v })} /></div>
        <div className="setting-row"><span className="fb-ic blue"><IconSettings /></span><div className="setting-copy"><strong>Dark mode</strong><span>Use a darker theme on this account.</span></div>
          <Switch checked={profile.dark_mode} onChange={(v) => set({ dark_mode: v })} /></div>
      </section>
      <section className="fb-card">
        <h2>Account</h2>
        <Link2 to="/account" icon={IconAccount} title="Account" text="Name, username, email and bio." />
        <Link2 to="/privacy" icon={IconLock} title="Privacy settings" text="Choose who can see your posts and find you." />
        <Link2 to="/security" icon={IconShield} title="Security" text="Change your password and sign out of other devices." />
        <Link2 to="/blocked" icon={IconBlock} title="Blocked accounts" text="People you have blocked." />
      </section>
      <section className="fb-card">
        <h2>App</h2>
        <Link2 to="/help" icon={IconHelp} title="Help Center" text="Find answers and contact support." />
        <Link2 danger icon={IconLogout} title="Log out" text="Sign out of this device." onClick={logout} />
      </section>
      {edit && <EditProfileModal onClose={() => setEdit(false)} />}
    </SectionLayout>
  );
}
