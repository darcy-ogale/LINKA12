import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCounts } from '../context/CountsContext';
import { AvatarImg } from './Avatar';
import { IconHome, IconExplore, IconChat } from './Icons';

/** Bottom navigation on phones. `className` is "mobile-nav" (Home/Messages/Profile) or "mobile-bottom" (section pages). */
export default function MobileNav({ className = 'mobile-nav' }) {
  const { profile } = useAuth();
  const { messages: unread } = useCounts();
  const { pathname } = useLocation();
  const is = (p) => (p === '/' ? pathname === '/' : pathname.startsWith(p));
  return (
    <nav className={className} aria-label="Main">
      <Link className={`mobile-nav-item${is('/') ? ' active' : ''}`} to="/"><IconHome /><span>Home</span></Link>
      <Link className={`mobile-nav-item${is('/explore') ? ' active' : ''}`} to="/explore"><IconExplore /><span>Explore</span></Link>
      <Link className="mobile-create" to="/create" aria-label="Create"><span>+</span></Link>
      <Link className={`mobile-nav-item${is('/messages') ? ' active' : ''}`} to="/messages" aria-label={unread > 0 ? `Chat, ${unread} ${unread === 1 ? 'chat' : 'chats'} with new messages` : undefined}>
        <span className="mobile-ico">
          <IconChat />
          {unread > 0 && <span className="mobile-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
        </span>
        <span>Chat</span>
      </Link>
      <Link className={`mobile-nav-item${is('/profile') ? ' active' : ''}`} to="/profile">
        <div className="mobile-avatar"><AvatarImg profile={profile} /></div>
        <span>Profile</span>
      </Link>
    </nav>
  );
}
