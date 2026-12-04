import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { updatePost } from '../services/posts';
import UiModal from './UiModal';
import { friendlyError } from '../lib/format';

/** Edit the text / audience of one of your own posts. */
export default function PostEditor({ post, onClose, onSaved }) {
  const { user } = useAuth();
  const [body, setBody] = useState(post.body || '');
  const [audience, setAudience] = useState(post.audience);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const canEmpty = post.images?.length > 0;

  const save = async () => {
    if (!body.trim() && !canEmpty) { setErr('A post needs some text or a photo.'); return; }
    setBusy(true); setErr('');
    try {
      const p = await updatePost(user.id, post.id, { body, audience: post.community ? undefined : audience });
      onSaved(p);
    } catch (e) { setErr(friendlyError(e)); setBusy(false); }
  };

  return (
    <UiModal title="Edit post" onClose={onClose}>
      <div className="ui-form">
        <div className="ui-field">
          <label htmlFor="edit-post-text">Post</label>
          <textarea id="edit-post-text" value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} autoFocus />
        </div>
        {!post.community && (
          <div className="ui-field">
            <label htmlFor="edit-post-aud">Audience</label>
            <select id="edit-post-aud" value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="public">🌎 Public</option>
              <option value="connections">👥 Connections</option>
              <option value="me">🔒 Only me</option>
            </select>
          </div>
        )}
        {err && <p className="lk-field-err" role="alert">{err}</p>}
      </div>
      <div className="ui-actions">
        <button type="button" className="ui-btn soft" onClick={onClose}>Cancel</button>
        <button type="button" className="ui-btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </UiModal>
  );
}
