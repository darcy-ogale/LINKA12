import { Children, cloneElement, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AvatarImg } from './Avatar';
import { IconChevronDown, IconSettings, IconHelp, IconLogout } from './Icons';
import { updateProfile } from '../services/profiles';
import { friendlyError } from '../lib/format';

const IconMoon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
);

/**
 * The profile button in the top bar, like Facebook's. On a phone it opens the Menu page (/menu). On a computer, tapping ANY part of it (the picture, the name or the arrow) opens the
 * account menu (see your profile, settings, help, dark mode, log out). `children` is the avatar + name link; it still points
 * at the profile page, so Ctrl/⌘-click or a middle click opens the profile in a new tab.
 */
export default function ProfileMenu({ children }) {
  const { user, profile, setProfile, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const caret = useRef(null);
  const menu = useRef(null);

  // close on navigation
  useEffect(() => { setOpen(false); }, [pathname]);

  // close on outside click / Escape
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); caret.current?.focus(); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const items = () => [...(menu.current?.querySelectorAll('[role^="menuitem"]') || [])];

  const toggle = (e) => {
    // on a phone the picture opens the full Menu page (like Facebook) instead of this dropdown
    if (window.matchMedia('(max-width: 800px)').matches) { navigate('/menu'); return; }
    const next = !open;
    setOpen(next);
    // opened from the keyboard: put focus on the first item
    if (next && e.detail === 0) setTimeout(() => items()[0]?.focus(), 0);
  };

  const onLinkClick = (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // "open in a new tab" still works
    const link = e.target.closest('a');
    if (!link || link.closest('.profile-menu')) return; // only the avatar link, not the menu items
    e.preventDefault();
    toggle(e);
  };

  const onMenuKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const list = items();
    const i = list.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    list[next]?.focus();
  };

  const toggleDark = async () => {
    const prev = profile;
    const dark_mode = !profile.dark_mode;
    setProfile({ ...profile, dark_mode });
    try { setProfile(await updateProfile(user.id, { dark_mode })); }
    catch (e) { setProfile(prev); toast(friendlyError(e), 'error'); }
  };

  const logout = async () => {
    setOpen(false);
    await signOut('local');
    navigate('/login');
  };

  return (
    <div className="profile-wrap" ref={wrap} onClickCapture={onLinkClick}>
      {Children.map(children, (ch) => cloneElement(ch, { 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-label': 'Account menu' }))}
      <button
        type="button"
        ref={caret}
        className="profile-caret"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        <IconChevronDown />
      </button>

      {open && (
        <div className="profile-menu" role="menu" aria-label="Account menu" ref={menu} onKeyDown={onMenuKey} onClick={(e) => { if (!e.target.closest('[role="menuitemcheckbox"]')) setOpen(false); }}>
          <Link className="pm-profile" role="menuitem" to="/profile">
            <span className="pm-av"><AvatarImg profile={profile} /></span>
            <span className="pm-who"><b>{profile.full_name}</b><small>See your profile</small></span>
          </Link>
          <div className="pm-sep" role="separator" />
          <Link className="pm-item" role="menuitem" to="/settings"><span className="pm-ic"><IconSettings /></span>Settings</Link>
          <Link className="pm-item" role="menuitem" to="/help"><span className="pm-ic"><IconHelp /></span>Help Center</Link>
          <button type="button" className="pm-item" role="menuitemcheckbox" aria-checked={Boolean(profile.dark_mode)} onClick={toggleDark}>
            <span className="pm-ic"><IconMoon /></span>Dark mode<i className="pm-switch" aria-hidden="true" />
          </button>
          <div className="pm-sep" role="separator" />
          <button type="button" className="pm-item" role="menuitem" onClick={logout}><span className="pm-ic"><IconLogout /></span>Log out</button>
        </div>
      )}
    </div>
  );
}
