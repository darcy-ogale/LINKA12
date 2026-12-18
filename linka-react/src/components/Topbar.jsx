import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCounts } from '../context/CountsContext';
import { AvatarImg } from './Avatar';
import Avatar from './Avatar';
import ProfileMenu from './ProfileMenu';
import SearchBox from './SearchBox';
import { IconBell, IconChat, IconBack, IconSearch } from './Icons';
import brandIcon from '../assets/homelogo.png';
import brandWordmark from '../assets/homename.png';
import { firstName } from '../lib/format';

/**
 * variant "home" / "fb": the Home and section pages
 * variant "app": Messages and Profile pages (they use the .app layout classes)
 * The logo is the icon only (no "LINKA" word), with the search box right next to it, like Facebook.
 */
export default function Topbar({ variant = 'home', showBack = false }) {
  const { profile } = useAuth();
  const { notifications } = useCounts();
  const navigate = useNavigate();
  const name = firstName(profile);

  const searchBtn = (cls) => (
    <Link className={`lk-search-ic ${cls}`} to="/search" aria-label="Search"><IconSearch /></Link>
  );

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
          <img src={brandWordmark} alt="" className="brand-wordmark" />
        </Link>
        <SearchBox formClass="top-search" inputId="globalSearch" />
        <div className="top-actions">
          {bell('icon-btn')}
          <Link className="icon-btn" to="/messages" aria-label="Messages"><IconChat /></Link>
          {searchBtn('icon-btn')}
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
          <img src={brandWordmark} alt="" className="brand-wordmark" />
        </Link>
      </div>
      <SearchBox formClass="search-box" inputId="searchInput" />
      <div className="top-actions">
        {bell('icon-button')}
        <Link className="icon-button" to="/messages" aria-label="Messages"><IconChat /></Link>
        {searchBtn('icon-button')}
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
