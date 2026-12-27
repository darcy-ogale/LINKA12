import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchComments, addComment, updateComment, deleteComment } from '../services/posts';
import { fetchReactions, setReaction, withMine, reactionsAvailable } from '../services/reactions';
import { ReactButton, ReactionBadge, ReactionsModal } from './Reactions';
import { AvatarImg } from './Avatar';
import ActiveAvatar from './ActiveAvatar';
import CommentMenu from './CommentMenu';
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
  const [rx, setRx] = useState({}); // comment id -> reactions summary
  const [whoFor, setWhoFor] = useState(null); // comment whose "who reacted" list is open
  const [editing, setEditing] = useState(null); // id of the comment I am changing
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!showList || items) return;
    fetchComments(post.id)
      .then((list) => {
        setItems(list);
        return fetchReactions('comment', list.map((c) => c.id), user.id).then(setRx);
      })
      .catch((e) => { toast(friendlyError(e), 'error'); setItems((l) => l || []); });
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

  const startEdit = (c) => { setEditing(c.id); setDraft(c.body); };
  const cancelEdit = () => { setEditing(null); setDraft(''); };
  const saveEdit = async (c) => {
    const body = draft.trim();
    if (!body || saving) return;
    if (body === c.body) { cancelEdit(); return; }
    setSaving(true);
    try {
      const saved = await updateComment(c.id, body);
      setItems((l) => l.map((x) => (x.id === c.id ? { ...x, body: saved.body, edited_at: saved.edited_at } : x)));
      cancelEdit();
    } catch (err) {
      toast(friendlyError(err), 'error'); // the edit stays open so nothing typed is lost
    } finally { setSaving(false); }
  };

  // instant feedback; if the save fails the old state comes back
  const react = async (c, next) => {
    const before = rx[c.id];
    setRx((m) => ({ ...m, [c.id]: withMine(m[c.id], next) }));
    try { await setReaction('comment', c.id, user.id, next); }
    catch (err) { setRx((m) => ({ ...m, [c.id]: before })); toast(friendlyError(err), 'error'); }
  };
  const canReact = reactionsAvailable('comment');

  return (
    <>
      {showList && (
        <div className="lk-comments">
          {!items && <Loading label="Loading comments…" />}
          {items && !items.length && <div className="lk-empty" style={{ padding: 12 }}><p>No comments yet. Be the first to comment.</p></div>}
          {items?.map((c) => (
            <div className={`lk-comment${editing === c.id ? ' editing' : ''}`} key={c.id}>
              <ActiveAvatar id={c.author_id || c.author.id}><Link to={`/u/${c.author.username}`} className="lk-cav"><AvatarImg profile={c.author} /></Link></ActiveAvatar>
              <div className="lk-cmain">
                {editing === c.id ? (
                  <form className="lk-cedit" onSubmit={(e) => { e.preventDefault(); saveEdit(c); }}>
                    <input type="text" value={draft} maxLength={1000} autoFocus aria-label="Edit your comment"
                      onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); } }} />
                    <div className="lk-cedit-foot">
                      <span>Press Esc to <button type="button" className="lk-cedit-cancel" onClick={cancelEdit}>cancel</button>.</span>
                      <button type="submit" className="lk-cedit-save" disabled={!draft.trim() || saving}>{saving ? 'Saving…' : 'Save'}</button>
                    </div>
                  </form>
                ) : (
                  <div className="lk-crow">
                    <div className="lk-bub">
                      <b>
                        <Link to={`/u/${c.author.username}`} className="lk-link-reset">{c.author.full_name}</Link>
                        <small>{timeAgo(c.created_at)}{c.edited_at ? ' · Edited' : ''}</small>
                      </b>
                      <RichText text={c.body} />
                      <ReactionBadge className="lk-rxb" summary={rx[c.id]} onClick={() => setWhoFor(c.id)} />
                    </div>
                    <CommentMenu canEdit={c.author_id === user.id} canDelete={c.author_id === user.id || post.author_id === user.id}
                      onEdit={() => startEdit(c)} onDelete={() => remove(c)} />
                  </div>
                )}
                {canReact && editing !== c.id && (
                  <div className="lk-cacts">
                    <ReactButton value={rx[c.id]?.mine || null} onChange={(next) => react(c, next)} />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {whoFor && <ReactionsModal kind="comment" id={whoFor} onClose={() => setWhoFor(null)} />}
      <form className="lk-comment-form" onSubmit={submit}>
        <div className="lk-cav"><AvatarImg profile={profile} /></div>
        <input type="text" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="Write a comment..." aria-label="Write a comment" />
        <button type="submit" disabled={!text.trim() || busy}>Post</button>
      </form>
    </>
  );
}
