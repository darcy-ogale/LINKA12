import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { setLike, setSaved, deletePost } from '../services/posts';
import { AvatarImg } from './Avatar';
import Avatar from './Avatar';
import Gallery from './Gallery';
import RichText from './RichText';
import Comments from './Comments';
import UiModal from './UiModal';
import PostEditor from './PostEditor';
import { timeAgo, plural, friendlyError } from '../lib/format';

const AUD = { public: '🌎', connections: '👥', me: '🔒' };

function burstHearts(el) {
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 5; i += 1) {
    const h = document.createElement('span');
    h.className = 'lk-heart';
    h.textContent = '♥';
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
  const [showComments, setShowComments] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = post.author_id === user.id;
  const patch = (p) => setPost((x) => { const n = { ...x, ...p }; onUpdated?.(n); return n; });

  const toggleLike = async (e) => {
    if (busy) return;
    const on = !post.liked;
    patch({ liked: on, likeCount: Math.max(0, post.likeCount + (on ? 1 : -1)) });
    if (on) burstHearts(e.currentTarget);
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
  const share = async () => {
    setMenu(false);
    try {
      if (navigator.share) await navigator.share({ title: 'LINKA post', url: link });
      else { await navigator.clipboard.writeText(link); toast('Link copied'); }
    } catch (err) { if (err?.name !== 'AbortError') toast('Could not share this post', 'error'); }
  };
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
        <span>{post.liked ? '♥' : '♡'}</span> {post.liked ? 'Liked' : 'Like'}
      </button>
      <button type="button" onClick={() => setShowComments((s) => !s)}><span>○</span> Comment</button>
      <button type="button" onClick={share}><span>↗</span> Share</button>
    </div>
  );

  const stats = (
    <div className="post-stats">
      <span><span className="reaction-icons">♥</span> <span className="like-count">{post.likeCount}</span></span>
      <span><button type="button" className="lk-link-reset" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }} onClick={() => setShowComments((s) => !s)}>{plural(post.commentCount, 'comment')}</button></span>
    </div>
  );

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
          <Link to={`/u/${a.username}`}><AvatarImg profile={a} /></Link>
          <div style={{ flex: 1 }}>
            <b><Link to={`/u/${a.username}`} className="lk-link-reset">{a.full_name}</Link></b>
            <small>{when}{metaTail}{extras && ` · ${extras}`}</small>
          </div>
          <button type="button" className="more-button" aria-label="Post options" onClick={() => setMenu(true)}>•••</button>
        </div>
        {body}
        <Gallery images={post.images} />
        {stats}
        {actions}
        <Comments post={post} onCount={onCount} showList={showComments} />
        {menuModal}{editor}
      </article>
    );
  }

  if (variant === 'profile') {
    return (
      <article className="post-card" data-pid={post.id}>
        <div className="post-header">
          <div className="post-user">
            <Avatar profile={a} className="post-author-avatar" />
            <div>
              <strong><Link to={`/u/${a.username}`} className="lk-link-reset">{a.full_name}</Link></strong>
              <div className="post-time">{when}{metaTail} · {AUD[post.audience]}{extras && <span className="lk-post-feeling"> · {extras}</span>}</div>
            </div>
          </div>
          <button type="button" className="post-more" aria-label="Post options" onClick={() => setMenu(true)}>•••</button>
        </div>
        {body}
        <Gallery images={post.images} />
        {stats}
        {actions}
        <Comments post={post} onCount={onCount} showList={showComments} />
        {menuModal}{editor}
      </article>
    );
  }

  return (
    <article className="post card" data-pid={post.id}>
      <div className="post-header">
        <div className="post-user">
          <Link to={`/u/${a.username}`} className="avatar" style={{ display: "block" }}><AvatarImg profile={a} /></Link>
          <div>
            <strong><Link to={`/u/${a.username}`} className="lk-link-reset">{a.full_name}</Link></strong>
            <div className="post-meta">@{a.username} · {when}{metaTail} · {AUD[post.audience]}{extras && <span className="lk-post-feeling"> · {extras}</span>}</div>
          </div>
        </div>
        <button type="button" className="more-button" aria-label="Post options" onClick={() => setMenu(true)}>•••</button>
      </div>
      {post.body && <div className="post-content"><p><RichText text={post.body} /></p></div>}
      <Gallery images={post.images} />
      {stats}
      {actions}
      <Comments post={post} onCount={onCount} showList={showComments} />
      {menuModal}{editor}
    </article>
  );
}
