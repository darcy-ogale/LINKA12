import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { touchLastActive } from '../services/activity';

const PresenceContext = createContext(new Set());
export const useOnline = () => useContext(PresenceContext);

/** Who is online right now (Supabase Realtime presence — nothing is stored in the database). */
export function PresenceProvider({ children }) {
  const { user } = useAuth();
  const [online, setOnline] = useState(new Set());
  const id = user?.id;

  useEffect(() => {
    if (!id) { setOnline(new Set()); return undefined; }
    const ch = supabase.channel('linka-presence', { config: { presence: { key: id } } });
    ch.on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(ch.presenceState()))))
      .subscribe(async (status) => { if (status === 'SUBSCRIBED') await ch.track({ at: Date.now() }); });
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  // "Active 20m ago": while LINKA is on screen, tell the database you are here once a minute; also the moment you come
  // back and the moment you leave (switch app / tab), so the time people see is the last moment you really were here
  useEffect(() => {
    if (!id) return undefined;
    const touch = () => { touchLastActive().catch(() => {}); };
    const beat = () => { if (document.visibilityState === 'visible') touch(); };
    beat();
    const timer = setInterval(beat, 60000);
    document.addEventListener('visibilitychange', touch);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', touch); };
  }, [id]);

  return <PresenceContext.Provider value={online}>{children}</PresenceContext.Provider>;
}
