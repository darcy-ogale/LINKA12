import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCounts } from '../context/CountsContext';
import { AvatarImg } from './Avatar';
import Avatar from './Avatar';
import ProfileMenu from './ProfileMenu';
import { IconSearch, IconBell, IconChat, IconBack } from './Icons';
import brandIcon from '../assets/homelogo.png';
import brandWord from '../assets/homename.png';
import { firstName } from '../lib/format';

function useSearch() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
      if (e.key === '/' && !typing) { e.preventDefault(); ref.current?.focus(); }
      else if (e.key === 'Escape' && document.activeElement === ref.current) ref.current.blur();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const submit = (e) => {
    e.preventDefault();
    const t = q.trim();
    navigate(t ? `/explore?q=${encodeURIComponent(t)}` : '/explore');
  };
  return { q, setQ, submit, ref };
}

/**
 * variant "home" / "fb": the Home and section pages
 * variant "app": Messages and Profile pages (they use the .app layout classes)
 */
export default function Topbar({ variant = 'home', showBack = false }) {
  const { profile } = useAuth();
  const { notifications } = useCounts();
  const navigate = useNavigate();
  const { q, setQ, submit, ref } = useSearch();
  const name = firstName(profile);

  const bell = (cls) => (
    <Link className={`lk-bell ${cls} ${variant !== 'app' ? 'notification-button' : ''}`} to="/notifications" aria-label="Notifications" id="notificationBtn">
      <IconBell />
      {notifications > 0 && <span className="notification-dot" />}
    </Link>
  );

  if (variant === 'app') {
    return (
      <header className="topbar lk-top">
        {showBack && (
          <button type="button" className="mobile-back" onClick={() => navigate(-1)} aria-label="Back"><IconBack /></button>
        )}
        <Link className="brand" to="/" aria-label="LINKA home">
          <img src={brandIcon} alt="LINKA home logo" className="brand-icon" />
          <img src={brandWord} alt="LINKA" className="brand-wordmark" />
        </Link>
        <form className="top-search" onSubmit={submit} role="search">
          <IconSearch />
          <input ref={ref} type="text" id="globalSearch" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search LINKA" />
        </form>
        <div className="top-actions">
          {bell('icon-btn')}
          <Link className="icon-btn" to="/messages" aria-label="Messages"><IconChat /></Link>
          <ProfileMenu>
            <Link className="profile-mini" to="/profile" id="profileMini">
              <Avatar profile={profile} className="topbar-avatar" />
              <span>{name}</span>
            </Link>
          </ProfileMenu>
        </div>
      </header>
    );
  }

  return (
    <header className="topbar lk-top">
      <div className="topbar-left">
        <Link to="/" className="brand" aria-label="LINKA home">
          <img src={brandIcon} alt="LINKA home logo" className="brand-icon" />
          <img src={brandWord} alt="LINKA" className="brand-wordmark" />
        </Link>
      </div>
      <form className="search-box" onSubmit={submit} role="search">
        <IconSearch />
        <input ref={ref} type="text" id="searchInput" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search LINKA" />
      </form>
      <div className="top-actions">
        {bell('icon-button')}
        <Link className="icon-button" to="/messages" aria-label="Messages"><IconChat /></Link>
        <ProfileMenu>
          <Link className="profile-button" to="/profile">
            <div className="profile-avatar"><AvatarImg profile={profile} /></div>
            <span className="profile-name">{name}</span>
          </Link>
        </ProfileMenu>
      </div>
    </header>
  );
}
