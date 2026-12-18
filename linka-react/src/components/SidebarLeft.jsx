import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCounts } from '../context/CountsContext';
import { AvatarImg } from './Avatar';
import { IconHome, IconExplore, IconUser, IconChat, IconBell, IconStar, IconSettings, IconPlusCircle, IconPalette, IconGamepad, IconMusic } from './Icons';

const NAV = [
  { to: '/', label: 'Home', icon: IconHome, end: true },
  { to: '/explore', label: 'Explore', icon: IconExplore },
  { to: '/connections', label: 'Connections', icon: IconUser, badge: 'connections' },
  { to: '/messages', label: 'Messages', icon: IconChat, badge: 'messages' },
  { to: '/notifications', label: 'Notifications', icon: IconBell, badge: 'notifications' },
  { to: '/saved', label: 'Saved', icon: IconStar },
  { to: '/settings', label: 'Settings', icon: IconSettings },
  { to: '/create', label: 'Create', icon: IconPlusCircle },
];

const SPACES = [
  { to: '/communities/creative-hub', label: 'Creative Hub', icon: IconPalette },
  { to: '/communities/gaming', label: 'Gaming', icon: IconGamepad },
  { to: '/communities/music', label: 'Music Lovers', icon: IconMusic },
];

export default function SidebarLeft() {
  const { profile } = useAuth();
  const counts = useCounts();
  return (
    <aside className="sidebar-left">
      <Link className="sidebar-profile" to="/profile">
        <div className="large-avatar"><AvatarImg profile={profile} /></div>
        <div>
          <strong>{profile?.full_name}</strong>
          <small>@{profile?.username}</small>
        </div>
      </Link>

      <nav className="main-navigation">
        {NAV.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
            <Icon />
            <span>{label}</span>
            {badge && counts[badge] > 0 && (
              <span className={`nav-badge${badge === 'notifications' ? ' notification-count' : ''}`}>{counts[badge] > 99 ? '99+' : counts[badge]}</span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-divider" />
      <div className="sidebar-section-title">YOUR SPACE</div>

      {SPACES.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} className="sidebar-link">
          <span className="space-icon"><Icon /></span>
          {label}
        </NavLink>
      ))}

      <div className="sidebar-footer">© {new Date().getFullYear()} LINKA</div>
    </aside>
  );
}
