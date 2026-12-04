import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AppLayout from '../layouts/AppLayout';
import Avatar from '../components/Avatar';
import { AvatarImg } from '../components/Avatar';
import Feed from '../components/Feed';
import PostCard from '../components/PostCard';
import PostComposer from '../components/PostComposer';
import EditProfileModal from '../components/EditProfileModal';
import PeopleModal from '../components/PeopleModal';
import UiModal from '../components/UiModal';
import { EmptyState, Loading, ErrorBox } from '../components/EmptyState';
import { IconPencil, IconCamera, IconPin, IconBlock } from '../components/Icons';
import { getProfileByUsername, getProfile, updateProfile, uploadCover, uploadAvatar, connectionCount, postCount } from '../services/profiles';
import { fetchMyConnections, relationWith, sendRequest, acceptRequest, removeConnection, blockUser } from '../services/connections';
import { fetchPosts, fetchLikedPosts, fetchSavedPosts } from '../services/posts';
import { openConversation } from '../services/messages';
import { removeByUrls } from '../services/storage';
import { friendlyError, plural } from '../lib/format';
import verifiedImg from '../assets/badge/Verified.png';
import founderImg from '../assets/badge/Fbadge.png';
import alphaImg from '../assets/badge/badge.png';

const BADGES = {
  verified: { img: verifiedImg, label: 'Verified' },
  founder: { img: founderImg, label: 'Founder' },
  alpha_tester: { img: alphaImg, label: 'Alpha Tester' },
};

const ico = (d) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;

export default function ProfilePage() {
  const { username } = useParams();
  const { user, profile: me, setProfile: setMe } = useAuth();
  const navigate = useNavigate();
  const { toast, confirm } = useToast();
  const [profile, setProfile] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('posts');
  const [counts, setCounts] = useState({ connections: 0, posts: 0 });
  const [friends, setFriends] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [rel, setRel] = useState({ state: 'none' });
  const [editing, setEditing] = useState(false);
  const [composer, setComposer] = useState(null);
  const [newPost, setNewPost] = useState(null);
  const [menu, setMenu] = useState(false);
  const [friendsModal, setFriendsModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const coverRef = useRef(null);
  const avatarRef = useRef(null);

  const isMe = !username || (me && username.toLowerCase() === me.username);

  const load = useCallback(async () => {
    setState('loading'); setError(null); setTab('posts');
    try {
      const p = isMe ? await getProfile(user.id) : await getProfileByUsername(username);
      if (!p) { setState('missing'); return; }
      setProfile(p);
      const [c, n, imgPosts] = await Promise.all([
        connectionCount(p.id), postCount(p.id), fetchPosts(user.id, { authorId: p.id, withImages: true }),
      ]);
      setCounts({ connections: c, posts: n });
      setPhotos(imgPosts.flatMap((x) => x.images).slice(0, 6));
      if (p.id === user.id) {
        const mine = await fetchMyConnections(user.id);
        setFriends(mine.accepted.map((r) => r.other));
      } else {
        setFriends([]);
        setRel(await relationWith(user.id, p.id));
      }
      setState('ready');
    } catch (e) { setError(e); setState('error'); }
  }, [user.id, username, isMe]);

  useEffect(() => { load(); }, [load]);

  if (state === 'loading') return <AppLayout base="profile" showBack={!isMe}><main className="profile-page"><Loading label="Loading profile…" /></main></AppLayout>;
  if (state === 'error') return <AppLayout base="profile" showBack={!isMe}><main className="profile-page"><ErrorBox error={error} onRetry={load} /></main></AppLayout>;
  if (state === 'missing') {
    return (
      <AppLayout base="profile" showBack>
        <main className="profile-page"><EmptyState title="Profile not found">There is no LINKA member with the username “{username}”.</EmptyState></main>
      </AppLayout>
    );
  }

  const mine = profile.id === user.id;
  const joined = new Date(profile.created_at).getFullYear();

  const changeCover = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadCover(user.id, file);
      const old = profile.cover_url;
      const p = await updateProfile(user.id, { cover_url: url });
      if (old) removeByUrls([old]);
      setProfile(p); setMe(p); toast('Cover updated');
    } catch (e) { toast(friendlyError(e), 'error'); }
    setBusy(false);
  };
  const changeAvatar = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadAvatar(user.id, file);
      const old = profile.avatar_url;
      const p = await updateProfile(user.id, { avatar_url: url });
      if (old) removeByUrls([old]);
      setProfile(p); setMe(p); toast('Profile photo updated');
    } catch (e) { toast(friendlyError(e), 'error'); }
    setBusy(false);
  };

  const connect = async () => {
    try { await sendRequest(user.id, profile.id); setRel(await relationWith(user.id, profile.id)); toast('Connection request sent'); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const accept = async () => {
    try { await acceptRequest(rel.id); setRel({ state: 'connected', id: rel.id }); toast(`You and ${profile.full_name} are now connected`); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const cancel = async () => {
    try { await removeConnection(rel.id); setRel({ state: 'none' }); toast(rel.state === 'connected' ? 'Connection removed' : 'Request cancelled'); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const message = async () => {
    try { await openConversation(user.id, profile.id); navigate(`/messages?with=${profile.id}`); } catch (e) { toast(friendlyError(e), 'error'); }
  };
  const block = async () => {
    setMenu(false);
    if (!(await confirm({ title: `Block ${profile.full_name}?`, message: 'They will not be able to see your posts or message you, and any connection between you will be removed.', confirmLabel: 'Block', danger: true }))) return;
    try { await blockUser(user.id, profile.id); toast('User blocked'); navigate('/'); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const tabs = mine ? ['posts', 'media', 'likes', 'saved'] : ['posts', 'media'];
  const aboutItems = [
    profile.occupation && { icon: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h4', text: profile.occupation },
    profile.website && { icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', text: profile.website, href: /^https?:/.test(profile.website) ? profile.website : `https://${profile.website}` },
    profile.location && { icon: 'M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', text: profile.location },
  ].filter(Boolean);

  return (
    <AppLayout base="profile" showBack={!mine}>
      <main className="profile-page">
        <section className="profile-hero">
          <div className="cover-photo" style={profile.cover_url ? { backgroundImage: `url("${profile.cover_url}")` } : undefined}>
            <div className="cover-pattern" />
            {mine && (
              <>
                <button type="button" className="edit-cover" id="editCoverBtn" disabled={busy} onClick={() => coverRef.current?.click()}>
                  <IconCamera /> Edit cover
                </button>
                <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { changeCover(e.target.files[0]); e.target.value = ''; }} />
              </>
            )}
          </div>

          <div className="profile-main">
            <div className="profile-avatar-wrapper">
              <div className="profile-avatar" id="heroAvatar"><AvatarImg profile={profile} /></div>
              {mine && (
                <>
                  <button type="button" className="avatar-edit" id="avatarEditBtn" aria-label="Change profile photo" disabled={busy} onClick={() => avatarRef.current?.click()}><IconCamera /></button>
                  <input ref={avatarRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => { changeAvatar(e.target.files[0]); e.target.value = ''; }} />
                </>
              )}
            </div>

            <div className="profile-details">
              <div className="profile-name-row">
                <div>
                  <h1>
                    {profile.full_name}
                    {(profile.badges || []).filter((b) => BADGES[b]).map((b) => (
                      <span className="verified" data-tooltip={BADGES[b].label} key={b}><img src={BADGES[b].img} alt={`${BADGES[b].label} badge`} /></span>
                    ))}
                  </h1>
                  <p className="username">@{profile.username}</p>
                </div>
              </div>
              {profile.bio && <p className="bio" dir="auto">{profile.bio}</p>}
              <div className="profile-meta">
                {profile.location && <span>{ico('M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z')}{profile.location}</span>}
                <span>{ico('M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z')}Joined {joined}</span>
                <span>{ico('M5 4h14v16H5zM9 8h6M9 12h6M9 16h4')}{plural(counts.posts, 'post')}</span>
              </div>
            </div>

            <div className="profile-actions">
              {mine ? (
                <button type="button" className="primary-btn" id="editProfileBtn" onClick={() => setEditing(true)}><IconPencil /> Edit profile</button>
              ) : (
                <>
                  {rel.state === 'none' && <button type="button" className="primary-btn" onClick={connect}>Connect</button>}
                  {rel.state === 'pending_out' && <button type="button" className="primary-btn" onClick={cancel}>Request sent · Cancel</button>}
                  {rel.state === 'pending_in' && <button type="button" className="primary-btn" onClick={accept}>Accept request</button>}
                  {rel.state === 'connected' && <button type="button" className="primary-btn" onClick={message}>Message</button>}
                </>
              )}
              <button type="button" className="more-btn" id="moreBtn" aria-label="More options" onClick={() => setMenu(true)}>•••</button>
            </div>
          </div>

          <nav className="profile-tabs">
            {tabs.map((t) => (
              <button key={t} type="button" className={`profile-tab${tab === t ? ' active' : ''}`} data-tab={t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
            ))}
          </nav>
        </section>

        <section className="profile-content">
          <aside className="profile-sidebar">
            <div className="profile-card">
              <div className="card-title-row">
                <h2>About me</h2>
                {mine && <button type="button" className="small-edit" onClick={() => setEditing(true)}>Edit</button>}
              </div>
              <div className="about-list">
                {aboutItems.map((it) => (
                  <div className="about-item" key={it.text}>
                    <div className="about-icon">{ico(it.icon)}</div>
                    {it.href ? <a href={it.href} target="_blank" rel="noopener noreferrer nofollow" className="lk-link-reset">{it.text}</a> : <span>{it.text}</span>}
                  </div>
                ))}
                {!aboutItems.length && <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>{mine ? 'Add your occupation, website and location to tell people about yourself.' : 'No details added yet.'}</p>}
              </div>
            </div>

            <div className="profile-card">
              <div className="card-title-row">
                <div><h2>Friends</h2><span>{plural(counts.connections, 'friend')}</span></div>
                {mine && friends.length > 0 && <button type="button" className="see-all" onClick={() => setFriendsModal(true)}>See all</button>}
              </div>
              {mine && friends.length > 0 && (
                <div className="friends-grid">
                  {friends.slice(0, 6).map((f) => (
                    <Link className="friend lk-link-reset" key={f.id} to={`/u/${f.username}`}>
                      <div className="friend-avatar"><AvatarImg profile={f} /></div>
                      <strong>{f.full_name.split(' ')[0]}</strong>
                    </Link>
                  ))}
                </div>
              )}
              {mine && !friends.length && <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>You have no connections yet. <Link to="/connections" className="lk-tag">Find people</Link></p>}
            </div>

            <div className="profile-card">
              <div className="card-title-row">
                <h2>Photos</h2>
                {photos.length > 0 && <button type="button" className="see-all" onClick={() => setTab('media')}>See all</button>}
              </div>
              {photos.length > 0 ? (
                <div className="photo-grid">
                  {photos.map((src, i) => <div className="photo" key={src + i}><img src={src} alt="" loading="lazy" /></div>)}
                </div>
              ) : <p className="lk-muted" style={{ margin: 0, fontSize: 14 }}>No photos yet.</p>}
            </div>
          </aside>

          <div className="profile-feed">
            {mine && (
              <div className="create-post">
                <div className="create-top">
                  <Avatar profile={profile} />
                  <button type="button" className="post-input" id="createPostBtn" onClick={() => setComposer({})}>What's on your mind, {profile.full_name.split(' ')[0]}?</button>
                </div>
                <div className="create-actions">
                  <button type="button" onClick={() => setComposer({ autoPhoto: true })}><span className="action-icon photo-icon">▣</span>Photo</button>
                  <button type="button" onClick={() => setComposer({ panel: 'feeling' })}><span className="action-icon feeling-icon">☺</span>Feeling</button>
                  <button type="button" onClick={() => setComposer({ panel: 'place' })}><span className="action-icon video-icon">⌖</span>Location</button>
                </div>
              </div>
            )}

            {tab === 'posts' && (
              <Feed
                key={profile.id}
                options={{ authorId: profile.id }}
                variant="profile"
                prepend={newPost}
                empty={<div className="post-card"><EmptyState title="No posts yet">{mine ? 'Share your first post with the world.' : `${profile.full_name.split(' ')[0]} has not posted anything you can see yet.`}</EmptyState></div>}
              />
            )}
            {tab === 'media' && (
              <Feed key={`m${profile.id}`} options={{ authorId: profile.id, withImages: true }} variant="profile"
                empty={<div className="post-card"><EmptyState title="No photos yet">Posts with photos will appear here.</EmptyState></div>} />
            )}
            {tab === 'likes' && mine && <StaticList load={() => fetchLikedPosts(user.id)} empty="Posts you like will appear here." />}
            {tab === 'saved' && mine && <StaticList load={() => fetchSavedPosts(user.id)} empty="Posts you save will appear here." />}
          </div>
        </section>
      </main>

      {editing && <EditProfileModal onClose={() => setEditing(false)} onSaved={(p) => setProfile(p)} />}
      {composer && <PostComposer autoPhoto={composer.autoPhoto} initialPanel={composer.panel} onClose={() => setComposer(null)} onPosted={(p) => { setNewPost(p); setCounts((c) => ({ ...c, posts: c.posts + 1 })); }} />}
      {friendsModal && <PeopleModal title="Friends" people={friends} onClose={() => setFriendsModal(false)} />}
      {menu && (
        <UiModal title="More" onClose={() => setMenu(false)} width={420}>
          <div className="ui-menu">
            {mine ? (
              <>
                <button type="button" onClick={() => { setMenu(false); setEditing(true); }}>✎ Edit profile</button>
                <button type="button" onClick={() => navigate('/settings')}>⚙ Settings</button>
              </>
            ) : (
              <>
                {rel.state === 'connected' && <button type="button" onClick={() => { setMenu(false); cancel(); }}>Remove connection</button>}
                <button type="button" className="danger" onClick={block}><IconBlock style={{ width: 16, height: 16, verticalAlign: -3, stroke: 'currentColor', fill: 'none' }} /> Block user</button>
              </>
            )}
            <button type="button" onClick={async () => { setMenu(false); try { await navigator.clipboard.writeText(`${window.location.origin}/u/${profile.username}`); toast('Profile link copied'); } catch { toast('Could not copy the link', 'error'); } }}>🔗 Copy profile link</button>
          </div>
        </UiModal>
      )}
    </AppLayout>
  );
}

/** A non-paginated list of posts (Likes / Saved tabs). */
function StaticList({ load, empty }) {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { load().then(setPosts).catch(setError); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorBox error={error} />;
  if (!posts) return <Loading />;
  if (!posts.length) return <div className="post-card"><EmptyState title="Nothing here yet">{empty}</EmptyState></div>;
  return posts.map((p) => <PostCard key={p.id} post={p} variant="profile" onDeleted={(id) => setPosts((l) => l.filter((x) => x.id !== id))} />);
}
