import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { supabase, isConfigured } from '../lib/supabase';
import { getProfile } from '../services/profiles';
import { dropPush } from '../lib/push';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(isConfigured);
  const [recovery, setRecovery] = useState(false);
  const [attempt, setAttempt] = useState(0); // bumped to load the profile again after a failed try

  useEffect(() => {
    if (!isConfigured) return undefined;
    supabase.auth.getSession().then(async ({ data }) => {
      // "Remember me" off: a session from an earlier browser visit is not resumed.
      let stale = false;
      try { stale = localStorage.getItem('linka_remember') === '0' && !sessionStorage.getItem('linka_active'); } catch { /* ignore */ }
      if (data.session && stale) {
        await supabase.auth.signOut({ scope: 'local' });
        setLoading(false);
        return;
      }
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (!s) { setProfile(null); setLoading(false); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;

  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    let again = 0;
    (async () => {
      try {
        // The profile row is created by a database trigger at sign-up; retry briefly in case of a race.
        let p = null;
        for (let i = 0; i < 4 && !p; i += 1) {
          p = await getProfile(userId);
          if (!p) await new Promise((r) => setTimeout(r, 400));
        }
        if (alive) setProfile(p);
      } catch (e) {
        console.error('Could not load profile', e);
        if (alive) again = setTimeout(() => setAttempt((n) => n + 1), 4000); // no network (or a hiccup): try again shortly
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; clearTimeout(again); };
  }, [userId, attempt]);

  // the connection came back while the profile is still missing: don't wait for the next timed try
  useEffect(() => {
    if (!userId || profile) return undefined;
    const now = () => setAttempt((n) => n + 1);
    window.addEventListener('online', now);
    return () => window.removeEventListener('online', now);
  }, [userId, profile]);

  // Dark appearance is stored on the profile. The first-visit logo screen is always the light one, so nothing is dark
  // until the profile is here; the layout effect applies it before the browser paints the app's first screen
  // (no light flash between the loading screen and a dark app).
  // The appearance is also remembered in this browser (linka_dark), so a REFRESH can show the dark app skeleton
  // straight away (index.html reads it before any script runs and adds lk-dark-boot to <html>).
  const hasProfile = Boolean(profile);
  const darkMode = Boolean(profile?.dark_mode);
  const hasSession = Boolean(session);
  useLayoutEffect(() => {
    const rememberDark = (on) => { try { localStorage.setItem('linka_dark', on ? '1' : '0'); } catch { /* storage unavailable */ } };
    if (hasProfile) {
      document.body.classList.toggle('dark', darkMode);
      rememberDark(darkMode);
      document.documentElement.classList.remove('lk-dark-boot');
    } else if (!loading) {
      document.body.classList.remove('dark'); // signed out (or never signed in): the sign-in pages are always light
      if (!hasSession) { document.documentElement.classList.remove('lk-dark-boot'); rememberDark(false); }
    }
  }, [hasProfile, darkMode, loading, hasSession]);

  const refreshProfile = useCallback(async () => {
    if (!userId) return null;
    const p = await getProfile(userId);
    setProfile(p);
    return p;
  }, [userId]);

  const signOut = useCallback(async (scope = 'local') => {
    await dropPush(); // this device must stop getting the signed-out person's notifications (needs the session, so first)
    await supabase.auth.signOut({ scope });
    setProfile(null);
    document.body.classList.remove('dark');
  }, []);

  const value = useMemo(
    () => ({ session, user: session?.user || null, profile, setProfile, loading, recovery, setRecovery, refreshProfile, signOut }),
    [session, profile, loading, recovery, refreshProfile, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
