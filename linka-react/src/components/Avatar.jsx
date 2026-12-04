export const initialOf = (p) => (p?.full_name || p?.username || '?').trim().charAt(0).toUpperCase();

/** <img> of the profile picture, or the user's first initial (inside any original avatar wrapper). */
export function AvatarImg({ profile, alt = '' }) {
  if (profile?.avatar_url) {
    return <img src={profile.avatar_url} alt={alt || profile.full_name || ''} loading="lazy" draggable="false" />;
  }
  return <span className="lk-initial" aria-hidden="true">{initialOf(profile)}</span>;
}

/**
 * A complete `.avatar` circle (used where the original markup used `div.avatar`).
 * A person without a photo is always the same brand-blue initial, matching AvatarImg's `.lk-initial`,
 * so the same user never changes colour from one page to the next.
 */
export default function Avatar({ profile, className = '' }) {
  const withImg = Boolean(profile?.avatar_url);
  return (
    <div className={`avatar ${withImg ? '' : 'avatar-blue'} ${className}`.trim()}>
      {withImg ? <img src={profile.avatar_url} alt={profile.full_name || ''} loading="lazy" draggable="false" /> : initialOf(profile)}
    </div>
  );
}
