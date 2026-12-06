import { useState } from 'react';
import { useStyles } from '../hooks/useStyles';
import { usePush } from '../hooks/usePush';
import { useToast } from '../context/ToastContext';
import { IconBell } from './Icons';
import pushCss from '../styles/push.css?inline';

const ASKED = 'linka.pushAsked';
const QUIET_DAYS = 7; // after "Not now", ask again only after this long

const quiet = () => {
  try { return Date.now() - Number(localStorage.getItem(ASKED) || 0) < QUIET_DAYS * 86400000; } catch { return false; }
};

/**
 * The card at the top of Home that offers push notifications, like Facebook's:
 * "Turn on notifications: get messages and calls on this phone, even when LINKA is closed."
 * It shows only when this browser can do it and the person has not been asked yet (or said "Not now" over a week ago).
 */
export default function PushPrompt() {
  useStyles([pushCss]);
  const { supported, installFirst, permission, busy, enable } = usePush();
  const { toast } = useToast();
  const [hidden, setHidden] = useState(quiet);

  const later = () => {
    try { localStorage.setItem(ASKED, String(Date.now())); } catch { /* ignore */ }
    setHidden(true);
  };
  const turnOn = async () => {
    const result = await enable();
    if (result === 'on') toast('Notifications are on');
    else if (result === 'denied') { toast('Notifications are blocked. Allow them for LINKA in your browser settings.', 'error'); later(); }
    else if (result === 'error') toast('Could not turn on notifications. Try again in a moment.', 'error');
  };

  if (hidden) return null;
  if (installFirst) {
    return (
      <section className="lk-pushcard" aria-label="Notifications">
        <span className="pc-ic"><IconBell /></span>
        <div className="pc-txt"><b>Get notifications on your iPhone</b><span>Tap Share, then “Add to Home Screen”, and open LINKA from there.</span></div>
        <div className="pc-btns"><button type="button" className="pc-no" onClick={later}>Got it</button></div>
      </section>
    );
  }
  if (!supported || permission !== 'default') return null;
  return (
    <section className="lk-pushcard" aria-label="Notifications">
      <span className="pc-ic"><IconBell /></span>
      <div className="pc-txt"><b>Turn on notifications</b><span>Get messages and calls on this device, even when LINKA is closed.</span></div>
      <div className="pc-btns">
        <button type="button" className="pc-go" onClick={turnOn} disabled={busy}>{busy ? 'Turning on…' : 'Turn on'}</button>
        <button type="button" className="pc-no" onClick={later} disabled={busy}>Not now</button>
      </div>
    </section>
  );
}
