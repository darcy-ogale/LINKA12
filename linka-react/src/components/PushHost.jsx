import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { syncPush } from '../lib/push';

/**
 * Invisible. While signed in it keeps this device registered for push notifications (when they are allowed), and when the
 * service worker says "someone tapped a notification" while LINKA was already open, it takes the app to that page.
 * (A tapped call notification needs no page: the call screen appears wherever you are, see CallContext.)
 */
export default function PushHost() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const uid = user?.id;

  useEffect(() => { if (uid) syncPush(); }, [uid]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (e) => {
      const d = e.data;
      if (!d || d.type !== 'lk-open' || d.kind === 'call') return;
      if (typeof d.url === 'string' && d.url.startsWith('/')) navigate(d.url);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);

  return null;
}
