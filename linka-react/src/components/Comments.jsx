import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchComments, addComment, deleteComment } from '../services/posts';
import { AvatarImg } from './Avatar';
import RichText from './RichText';
import { Loading } from './EmptyState';
import { timeAgo, friendlyError } from '../lib/format';

/** Comment list + form for one post. `onCount(delta)` keeps the post's comment total in sync. */
export default function Comments({ post, onCount, showList }) {
  const { user, profile } = useAuth();
  const { toast, confirm } = useToast();
  const [items, setItems] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!showList || items) return;
    fetchComments(post.id).then(setItems).catch((e) => { toast(friendlyError(e), 'error'); setItems([]); });
  }, [showList, post.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const c = await addComment(user.id, post.id, body);
      setItems((l) => [...(l || []), c]);
      onCount(1, true);
      setText('');
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally { setBusy(false); }
  };

  const remove = async (c) => {
    if (!(await confirm({ title: 'Delete comment?', message: 'This comment will be removed permanently.', confirmLabel: 'Delete', danger: true }))) return;
    try {
      await deleteComment(c.id);
      setItems((l) => l.filter((x) => x.id !== c.id));
      onCount(-1);
    } catch (err) { toast(friendlyError(err), 'error'); }
  };

  return (
    <>
      {showList && (
        <div className="lk-comments">
          {!items && <Loading label="Loading comments…" />}
          {items && !items.length && <div className="lk-empty" style={{ padding: 12 }}><p>No comments yet. Be the first to comment.</p></div>}
          {items?.map((c) => (
            <div className="lk-comment" key={c.id}>
              <Link to={`/u/${c.author.username}`} className="lk-cav"><AvatarImg profile={c.author} /></Link>
              <div>
                <b><Link to={`/u/${c.author.username}`} className="lk-link-reset">{c.author.full_name}</Link><small>{timeAgo(c.created_at)}</small></b>
                <RichText text={c.body} />
                {(c.author_id === user.id || post.author_id === user.id) && (
                  <button type="button" className="lk-comment-x" onClick={() => remove(c)} aria-label="Delete comment">Delete</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <form className="lk-comment-form" onSubmit={submit}>
        <div className="lk-cav"><AvatarImg profile={profile} /></div>
        <input type="text" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="Write a comment..." aria-label="Write a comment" />
        <button type="submit" disabled={!text.trim() || busy}>Post</button>
      </form>
    </>
  );
}
