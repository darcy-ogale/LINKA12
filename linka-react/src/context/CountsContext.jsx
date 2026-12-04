import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { unreadNotificationCount, subscribeNotifications } from '../services/notifications';
import { unreadMessageCount, subscribeMessages } from '../services/messages';

const CountsContext = createContext({ notifications: 0, messages: 0, refresh: () => {} });
export const useCounts = () => useContext(CountsContext);

/** Unread badges for the sidebar / top bar, kept live with Supabase Realtime. */
export function CountsProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setN] = useState(0);
  const [messages, setM] = useState(0);
  const id = user?.id;

  const refresh = useCallback(async () => {
    if (!id) return;
    try {
      const [n, m] = await Promise.all([unreadNotificationCount(id), unreadMessageCount(id)]);
      setN(n);
      setM(m);
    } catch (e) { console.error('count refresh failed', e); }
  }, [id]);

  useEffect(() => {
    if (!id) { setN(0); setM(0); return undefined; }
    refresh();
    const offN = subscribeNotifications(id, refresh);
    const offM = subscribeMessages(id, refresh);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => { offN(); offM(); window.removeEventListener('focus', onFocus); };
  }, [id, refresh]);

  const value = useMemo(() => ({ notifications, messages, refresh }), [notifications, messages, refresh]);
  return <CountsContext.Provider value={value}>{children}</CountsContext.Provider>;
}
