import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { setLike, setSaved, deletePost } from '../services/posts';
import { AvatarImg } from './Avatar';
import Avatar from './Avatar';
import ActiveAvatar from './ActiveAvatar';
import Gallery from './Gallery';
import RichText from './RichText';
import Comments from './Comments';
import UiModal from './UiModal';
import PostEditor from './PostEditor';
import SharePostModal from './SharePostModal';
import SharedEmbed from './SharedEmbed';
import AudienceIcon from './AudienceIcon';
import { timeAgo, plural, countShort, friendlyError } from '../lib/format';


/** The thumbs-up (Facebook's Like): an outline, and a solid one for a post you liked. */
const THUMB = 'M9 21h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.58 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2zM9 9l4.34-4.34L12 10h9v2l-3 7H9V9zM1 9h4v12H1z';
const THUMB_ON = 'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z';
const Thumb = ({ on }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={on ? THUMB_ON : THUMB} /></svg>;

/** Comment (a round speech bubble) and Share (an arrow), outlines in Facebook's newer style. */
const CommentIcon = () => <svg className="lk-ol" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>;
const ShareIcon = () => <svg className="lk-ol" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4.5v4.1C8.1 9.2 4.3 12.9 3.5 19.5c2.3-3.6 5.6-5.4 10.5-5.4v4.4l7.5-7z" /></svg>;

/** Little thumbs-up icons (plain blue, like the Like button, not the reaction pictures) float up when you like a post. */
function burstLikes(el) {
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 5; i += 1) {
    const h = document.createElement('span');
    h.className = 'lk-heart';
    h.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${THUMB_ON}"/></svg>`;
    h.style.left = `${r.left + r.width / 2}px`;
    h.style.top = `${r.top}px`;
    h.style.setProperty('--dx', `${Math.random() * 80 - 40}px`);
    h.style.animationDelay = `${i * 60}ms`;
    h.style.fontSize = `${18 + Math.random() * 14}px`;
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 1200);
  }
}

/**
 * One post. variant: "home" (Home feed) | "profile" (Profile page) | "fb" (community pages)
 * The three variants keep the three original markup/class structures.
 */
export default function PostCard({ post: initial, variant = 'home', onDeleted, onUpdated }) {
  const { user, profile } = useAuth();
  const { toast, confirm } = useToast();
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = post.author_id === user.id;
  const patch = (p) => setPost((x) => { const n = { ...x, ...p }; onUpdated?.(n); return n; });

  const toggleLike = async (e) => {
    if (busy) return;
    const on = !post.liked;
    patch({ liked: on, likeCount: Math.max(0, post.likeCount + (on ? 1 : -1)) });
    if (on) burstLikes(e.currentTarget);
    setBusy(true);
    try { await setLike(user.id, post.id, on); } catch (err) {
      patch({ liked: !on, likeCount: Math.max(0, post.likeCount) });
      toast(friendlyError(err), 'error');
    } finally { setBusy(false); }
  };

  const toggleSave = async () => {
    setMenu(false);
    const on = !post.saved;
    try { await setSaved(user.id, post.id, on); patch({ saved: on }); toast(on ? 'Saved' : 'Removed from saved'); } catch (err) { toast(friendlyError(err), 'error'); }
  };

  const link = `${window.location.origin}/post/${post.id}`;
  const share = () => { setMenu(false); setSharing(true); };
  const copy = async () => {
    setMenu(false);
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { toast('Could not copy the link', 'error'); }
  };

  const remove = async () => {
    setMenu(false);
    if (!(await confirm({ title: 'Delete post?', message: 'This post, its comments and likes will be permanently deleted.', confirmLabel: 'Delete', danger: true }))) return;
    try { await deletePost(post); toast('Post deleted'); onDeleted?.(post.id); } catch (err) { toast(friendlyError(err), 'error'); }
  };

  const onCount = (delta, open) => { patch({ commentCount: Math.max(0, post.commentCount + delta) }); if (open) setShowComments(true); };

  const a = post.author;
  const when = timeAgo(post.created_at);
  const extras = [post.feeling && `feeling ${post.feeling}`, post.place && `at ${post.place}`].filter(Boolean).join(' · ');

  const actions = (
    <div className="post-actions">
      <button type="button" className={`like-btn${post.liked ? ' liked' : ''}`} onClick={toggleLike} aria-pressed={post.liked}>
        <span className="lk-likeico"><Thumb on={post.liked} /></span> {post.liked ? 'Liked' : 'Like'}
      </button>
      <button type="button" onClick={() => setShowComments((s) => !s)}><span className="lk-actico"><CommentIcon /></span> Comment</button>
      <button type="button" onClick={share}><span className="lk-actico"><ShareIcon /></span> Share</button>
    </div>
  );

  const stats = (
    <div className="post-stats">
      <span><span className="reaction-icons"><Thumb on /></span> <span className="like-count">{post.likeCount}</span></span>
      {/* comments and shares as an icon and a number, like Facebook (nothing when there are none) */}
      <span className="lk-counts">
        {post.commentCount > 0 && (
          <button type="button" className="lk-link-reset lk-count" onClick={() => setShowComments((s) => !s)} aria-label={plural(post.commentCount, 'comment')} title={plural(post.commentCount, 'comment')}>
            <CommentIcon />{countShort(post.commentCount)}
          </button>
        )}
        {post.shareCount > 0 && (
          <span className="lk-count" role="img" aria-label={plural(post.shareCount, 'share')} title={plural(post.shareCount, 'share')}>
            <ShareIcon />{countShort(post.shareCount)}
          </span>
        )}
      </span>
    </div>
  );

  // "Darcy shared Marcus's post" + the boxed original, like Facebook
  const sharedBy = post.is_share && (
    <span className="sh-line"> shared {post.shared
      ? <><Link to={`/u/${post.shared.author.username}`}>{post.shared.author.full_name}</Link>’s</>
      : 'a'} post</span>
  );
  const embed = post.is_share && <SharedEmbed original={post.shared} />;
  const shareModal = sharing && <SharePostModal post={post} onClose={() => setSharing(false)} />;

  const body = post.body && <p className={variant === 'profile' ? 'post-text' : undefined}><RichText text={post.body} /></p>;
  const metaTail = `${post.edited_at ? ' · Edited' : ''}`;

  const menuModal = menu && (
    <UiModal title="Post options" onClose={() => setMenu(false)} width={420}>
      <div className="ui-menu">
        <button type="button" onClick={toggleSave}>🔖 {post.saved ? 'Unsave post' : 'Save post'}</button>
        {mine && <button type="button" onClick={() => { setMenu(false); setEditing(true); }}>✎ Edit post</button>}
        <button type="button" onClick={share}>↗ Share post</button>
        <button type="button" onClick={copy}>🔗 Copy link</button>
        {mine && <button type="button" className="danger" onClick={remove}>🗑 Delete post</button>}
      </div>
    </UiModal>
  );
  const editor = editing && (
    <PostEditor post={post} onClose={() => setEditing(false)} onSaved={(p) => { patch({ ...p }); setEditing(false); toast('Post updated'); }} />
  );

  if (variant === 'fb') {
    return (
      <article className="fb-post" data-pid={post.id}>
        <div className="fb-phead">
          <ActiveAvatar id={a.id}><Link to={`/u/${a.username}`}><AvatarImg profile={a} /></Link></ActiveAvatar>
          <div style={{ flex: 1 }}>
            <b><Link to={`/u/${a.username}`} className="lk-link-reset">{a.full_name}</Link>{sharedBy}</b>
            <small>{when}{metaTail}{extras && ` · ${extras}`}</small>
          </div>
          <button type="button" className="more-button" aria-label="Post options" onClick={() => setMenu(true)}>•••</button>
        </div>
        {body}
        {embed}
        <Gallery images={post.images} />
        {stats}
        {actions}
        <Comments post={post} onCount={onCount} showList={showComments} />
        {menuModal}{editor}{shareModal}
      </article>
    );
  }

  if (variant === 'profile') {
    return (
      <article className="post-card" data-pid={post.id}>
        <div className="post-header">
          <div className="post-user">
            <ActiveAvatar id={a.id}><Avatar profile={a} className="post-author-avatar" /></ActiveAvatar>
            <div>
              <strong><Link to={`/u/${a.username}`} className="lk-link-reset">{a.full_name}</Link>{sharedBy}</strong>
              <div className="post-time">{when}{metaTail} · <AudienceIcon kind={post.audience} size={12} />{extras && <span className="lk-post-feeling"> · {extras}</span>}</div>
            </div>
          </div>
          <button type="button" className="post-more" aria-label="Post options" onClick={() => setMenu(true)}>•••</button>
        </div>
        {body}
        {embed}
        <Gallery images={post.images} />
        {stats}
        {actions}
        <Comments post={post} onCount={onCount} showList={showComments} />
        {menuModal}{editor}{shareModal}
      </article>
    );
  }

  return (
    <article className="post card" data-pid={post.id}>
      <div className="post-header">
        <div className="post-user">
          <ActiveAvatar id={a.id}><Link to={`/u/${a.username}`} className="avatar" style={{ display: "block" }}><AvatarImg profile={a} /></Link></ActiveAvatar>
          <div>
            <strong><Link to={`/u/${a.username}`} className="lk-link-reset">{a.full_name}</Link>{sharedBy}</strong>
            <div className="post-meta">@{a.username} · {when}{metaTail} · <AudienceIcon kind={post.audience} size={12} />{extras && <span className="lk-post-feeling"> · {extras}</span>}</div>
          </div>
        </div>
        <button type="button" className="more-button" aria-label="Post options" onClick={() => setMenu(true)}>•••</button>
      </div>
      {post.body && <div className="post-content"><p><RichText text={post.body} /></p></div>}
      {embed}
        <Gallery images={post.images} />
      {stats}
      {actions}
      <Comments post={post} onCount={onCount} showList={showComments} />
      {menuModal}{editor}{shareModal}
    </article>
  );
}
