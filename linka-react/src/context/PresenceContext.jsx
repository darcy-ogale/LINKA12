import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { activeInfo, activeVersion, resetActive, subscribeActive, touchLastActive, watchActive } from '../services/activity';

const PresenceContext = createContext(new Set());
export const useOnline = () => useContext(PresenceContext);

// When you saw someone leave LINKA (a time in ms, or null). It lets a chat say "Active 1m ago" the moment they go,
// even before the database has their time; the database's time is used when it is newer.
const LeftContext = createContext(() => null);
export const useLeftAt = () => useContext(LeftContext);

/** Who is online right now (Supabase Realtime presence — nothing is stored in the database). */
export function PresenceProvider({ children }) {
  const { user, profile } = useAuth();
  const hidden = profile?.show_active === false; // "Show when I'm active" is off: others do not see me as online
  const [online, setOnline] = useState(new Set());
  const was = useRef(new Set()); // who was online at the previous update
  const left = useRef(new Map()); // person id -> when you saw them leave
  const id = user?.id;

  useEffect(() => {
    if (!id) { setOnline(new Set()); was.current = new Set(); left.current = new Map(); resetActive(); return undefined; }
    const ch = supabase.channel('linka-presence', { config: { presence: { key: id } } });
    ch.on('presence', { event: 'sync' }, () => {
      const now = new Set(Object.keys(ch.presenceState()));
      for (const who of was.current) if (!now.has(who)) left.current.set(who, Date.now());
      was.current = now;
      setOnline(now);
    })
      // hidden: I still see who is online, but I do not announce myself
      .subscribe(async (status) => { if (status === 'SUBSCRIBED' && !hidden) await ch.track({ at: Date.now() }); });
    return () => { supabase.removeChannel(ch); };
  }, [id, hidden]);

  // "Active 20m ago": while LINKA is on screen, tell the database you are here once a minute; also the moment you come
  // back and the moment you leave (switch app / tab), so the time people see is the last moment you really were here
  useEffect(() => {
    if (!id || hidden) return undefined;
    const touch = () => { touchLastActive().catch(() => {}); };
    const beat = () => { if (document.visibilityState === 'visible') touch(); };
    beat();
    const timer = setInterval(beat, 60000);
    document.addEventListener('visibilitychange', touch);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', touch); };
  }, [id, hidden]);

  const leftAt = (who) => left.current.get(who) || null;
  return (
    <PresenceContext.Provider value={online}>
      <LeftContext.Provider value={leftAt}>{children}</LeftContext.Provider>
    </PresenceContext.Provider>
  );
}

/**
 * The green dot, for posts, comments, connections and profiles. `visible` is false for people whose status I may not see
 * (not connected / not chatting, hidden by them, blocked, or the database update has not been run): then nothing is shown.
 * `active` = on LINKA right now; `at` = when they were last here (ms), for "Active 12m ago".
 */
export function useActiveStatus(id) {
  const { user } = useAuth();
  const online = useOnline();
  const leftAt = useLeftAt();
  useSyncExternalStore(subscribeActive, activeVersion);
  const mine = !id || id === user?.id;
  useEffect(() => (mine ? undefined : watchActive(id)), [id, mine]);
  const rec = mine ? null : activeInfo(id);
  if (!rec) return { visible: false, active: false, at: null };
  const left = leftAt(id);
  const gone = left && left >= rec.at; // I saw them leave after the database's last time
  const active = online.has(id) || (Date.now() - rec.at < 100000 && !gone);
  return { visible: true, active, at: gone ? left : rec.at };
}
