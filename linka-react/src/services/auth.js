import { supabase } from '../lib/supabase';

export const passwordRules = {
  len: (p) => p.length >= 8,
  up: (p) => /[A-Z]/.test(p),
  num: (p) => /\d/.test(p),
  sym: (p) => /[^A-Za-z0-9]/.test(p),
};
export const passwordScore = (p) => Object.values(passwordRules).filter((r) => r(p)).length;

export const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export function authMessage(error) {
  const m = error?.message || '';
  if (/invalid login credentials/i.test(m)) return 'Incorrect email or password.';
  if (/email not confirmed/i.test(m)) return 'Please confirm your email first — check your inbox for the confirmation link.';
  if (/already registered|already been registered/i.test(m)) return 'An account with this email already exists. Try logging in instead.';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Please wait a minute and try again.';
  if (/password.*(short|least|weak)/i.test(m)) return 'That password is too weak. Use at least 8 characters.';
  if (/same password|different from the old/i.test(m)) return 'Your new password must be different from the old one.';
  if (/token.*(expired|invalid)|otp/i.test(m)) return 'That code is incorrect or has expired.';
  if (/provider is not enabled|unsupported provider/i.test(m)) return 'That sign-in provider is not enabled for this project yet.';
  if (/fetch|network/i.test(m)) return 'Network problem. Check your connection and try again.';
  return m || 'Something went wrong. Please try again.';
}

/**
 * Has an admin deactivated this account (supabase/admin.sql)? { deactivated, reason }.
 * Unknown (admin.sql not run yet, no network) counts as not deactivated.
 */
export async function myAccountStatus() {
  const { data, error } = await supabase.rpc('my_account_status');
  if (error || !data) return { deactivated: false };
  return data;
}

// The login page tells a deactivated person why they were signed out (kept for this tab only).
const DEACTIVATED_KEY = 'linka_deactivated';
export function rememberDeactivated(reason) {
  try { sessionStorage.setItem(DEACTIVATED_KEY, JSON.stringify({ reason: reason || '' })); } catch { /* storage unavailable */ }
}
export function deactivatedNotice() {
  try { return JSON.parse(sessionStorage.getItem(DEACTIVATED_KEY) || 'null'); } catch { return null; }
}
export function clearDeactivatedNotice() {
  try { sessionStorage.removeItem(DEACTIVATED_KEY); } catch { /* storage unavailable */ }
}

export async function signIn(email, password, remember) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  try {
    localStorage.setItem('linka_remember', remember ? '1' : '0');
    sessionStorage.setItem('linka_active', '1');
  } catch { /* storage unavailable */ }
}

export async function signUp({ email, password, fullName, username, birthDate }) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, username: username.toLowerCase(), birth_date: birthDate },
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) throw error;
  // With email confirmation on, Supabase hides duplicates by returning a user with no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('An account with this email already exists. Try logging in instead.');
  }
  return { needsConfirmation: !data.session };
}

export async function signInWithProvider(provider) {
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } });
  if (error) throw error;
}

export async function sendRecoveryEmail(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
  if (error) throw error;
}

export async function verifyRecoveryCode(email, token) {
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'recovery' });
  if (error) throw error;
}

export async function setNewPassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export async function changePassword(email, current, next) {
  // Re-authenticate with the current password first so a stolen session cannot change it.
  const { error: e1 } = await supabase.auth.signInWithPassword({ email, password: current });
  if (e1) throw new Error('Your current password is incorrect.');
  await setNewPassword(next);
}
