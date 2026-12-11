/* The username rule, used by Create account. A username can't be changed afterwards (only an admin can, in the control panel). */

export const USERNAME_MAX = 10;
export const USERNAME_HELP = 'Up to 10 letters, numbers or underscores, with at least one number.';

/**
 * '' when the username is fine, otherwise the message to show.
 * New usernames: 3–10 characters (a–z, 0–9, _) and at least one number.
 * `current` is the person's existing username: leaving it unchanged is always allowed, so older accounts can still save their profile.
 */
export function usernameProblem(u, current = null) {
  if (current !== null && u === current && /^[a-z0-9_]{3,30}$/.test(u)) return '';
  if (!/^[a-z0-9_]{3,10}$/.test(u)) return '3–10 characters: letters, numbers and underscores.';
  if (!/[0-9]/.test(u)) return 'Your username needs at least one number, like darcy12.';
  return '';
}
