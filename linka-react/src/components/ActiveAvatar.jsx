import { useActiveStatus } from '../context/PresenceContext';

/** A person's avatar with a small green dot while they are active (only for people whose status you may see). */
export default function ActiveAvatar({ id, children, className = '' }) {
  const { active } = useActiveStatus(id);
  return (
    <span className={`lk-av${className ? ` ${className}` : ''}`}>
      {children}
      {active && <i className="lk-active-dot" role="img" aria-label="Active now" title="Active now" />}
    </span>
  );
}
