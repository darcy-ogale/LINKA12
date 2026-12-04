import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, isConfigured } from '../lib/supabase';
import { getProfile } from '../services/profiles';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(isConfigured);
  const [recovery, setRecovery] = useState(false);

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
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [userId]);

  // Dark appearance is stored on the profile. It is also remembered on this device so the very first paint
  // and the loading screen are already dark (index.html applies it before React runs) instead of flashing light.
  const hasProfile = Boolean(profile);
  const darkMode = Boolean(profile?.dark_mode);
  useEffect(() => {
    if (hasProfile) {
      document.body.classList.toggle('dark', darkMode);
      try { localStorage.setItem('linka_dark', darkMode ? '1' : '0'); } catch { /* ignore */ }
    } else if (!loading) {
      // signed out (or never signed in): the sign-in pages are always light
      document.body.classList.remove('dark');
      try { localStorage.removeItem('linka_dark'); } catch { /* ignore */ }
    }
  }, [hasProfile, darkMode, loading]);

  const refreshProfile = useCallback(async () => {
    if (!userId) return null;
    const p = await getProfile(userId);
    setProfile(p);
    return p;
  }, [userId]);

  const signOut = useCallback(async (scope = 'local') => {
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
