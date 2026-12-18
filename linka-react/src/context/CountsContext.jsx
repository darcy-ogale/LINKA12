import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { unreadNotificationCount, subscribeNotifications } from '../services/notifications';
import { unreadMessageCount, subscribeMessages } from '../services/messages';
import { pendingRequestCount } from '../services/connections';

const CountsContext = createContext({ notifications: 0, messages: 0, connections: 0, refresh: () => {} });
export const useCounts = () => useContext(CountsContext);

/** Unread badges for the sidebar / top bar, kept live with Supabase Realtime. */
export function CountsProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setN] = useState(0);
  const [messages, setM] = useState(0);
  const [connections, setC] = useState(0); // connection requests waiting for me to confirm
  const id = user?.id;
  const turnRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!id) return;
    const turn = ++turnRef.current; // the newest answer wins: a slow older count must not put an old badge back
    try {
      const [n, m, c] = await Promise.all([unreadNotificationCount(id), unreadMessageCount(id), pendingRequestCount(id).catch(() => 0)]);
      if (turn !== turnRef.current) return;
      setN(n);
      setM(m);
      setC(c);
    } catch (e) { console.error('count refresh failed', e); }
  }, [id]);

  useEffect(() => {
    if (!id) { setN(0); setM(0); setC(0); return undefined; }
    refresh();
    const offN = subscribeNotifications(id, refresh);
    const offM = subscribeMessages(id, refresh);
    // back on the page (tab shown again, phone woken, connection returned): the badges may have changed while away
    const onBack = () => { if (document.visibilityState !== 'hidden') refresh(); };
    window.addEventListener('focus', onBack);
    window.addEventListener('online', onBack);
    window.addEventListener('pageshow', onBack);
    document.addEventListener('visibilitychange', onBack);
    return () => {
      offN(); offM();
      window.removeEventListener('focus', onBack);
      window.removeEventListener('online', onBack);
      window.removeEventListener('pageshow', onBack);
      document.removeEventListener('visibilitychange', onBack);
    };
  }, [id, refresh]);

  const value = useMemo(() => ({ notifications, messages, connections, refresh }), [notifications, messages, connections, refresh]);
  return <CountsContext.Provider value={value}>{children}</CountsContext.Provider>;
}
