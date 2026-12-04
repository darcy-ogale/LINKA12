import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { createPost } from '../services/posts';
import { validateImage } from '../services/storage';
import UiModal from './UiModal';
import { AvatarImg } from './Avatar';
import { IconCamera, IconSmile, IconPin } from './Icons';
import { friendlyError } from '../lib/format';

const FEELINGS = ['😊 happy', '😍 loved', '🥳 excited', '😌 grateful', '😴 tired', '😢 sad', '😎 cool', '🤔 thoughtful'];
const MAX_PHOTOS = 10;

/** "Create a post" dialog: text, photos (uploaded to Supabase Storage), audience, feeling and place. */
export default function PostComposer({ onClose, onPosted, community = null, autoPhoto = false, initialPanel = null }) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [audience, setAudience] = useState(profile?.default_audience || 'public');
  const [feeling, setFeeling] = useState(null);
  const [place, setPlace] = useState('');
  const [panel, setPanel] = useState(initialPanel);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const [previews, setPreviews] = useState([]);

  useEffect(() => { if (autoPhoto) fileRef.current?.click(); }, [autoPhoto]);
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const addFiles = (list) => {
    const next = [];
    try {
      for (const f of list) { validateImage(f); next.push(f); }
    } catch (e) { setErr(e.message); return; }
    setErr('');
    setFiles((cur) => {
      const all = [...cur, ...next];
      if (all.length > MAX_PHOTOS) toast(`Up to ${MAX_PHOTOS} photos per post`);
      return all.slice(0, MAX_PHOTOS);
    });
  };

  const canPost = (text.trim() || files.length) && !busy;

  const publish = async () => {
    if (!canPost) return;
    setBusy(true); setErr('');
    try {
      const post = await createPost(user.id, {
        body: text, files, audience, community,
        feeling: feeling ? feeling : null,
        place: place.trim() || null,
      });
      toast('Posted');
      onPosted?.(post);
      onClose();
    } catch (e) { setErr(friendlyError(e)); setBusy(false); }
  };

  return (
    <UiModal title="Create a post" onClose={onClose} className="lk-composer">
      <div className="pc-head">
        <AvatarImg profile={profile} />
        <div>
          <b>{profile?.full_name}</b>
          {community ? (
            <span className="lk-muted" style={{ fontSize: 11 }}>Posting to the community</span>
          ) : (
            <select value={audience} onChange={(e) => setAudience(e.target.value)} aria-label="Audience">
              <option value="public">🌎 Public</option>
              <option value="connections">👥 Connections</option>
              <option value="me">🔒 Only me</option>
            </select>
          )}
        </div>
      </div>

      <textarea id="pcText" value={text} maxLength={5000} autoFocus onChange={(e) => setText(e.target.value)} placeholder="What's on your mind?" aria-label="Post text" />

      {(feeling || place) && (
        <p className="lk-post-feeling" style={{ margin: '0 0 8px', fontSize: 13 }}>
          {feeling && <>Feeling {feeling} <button type="button" className="lk-comment-x" onClick={() => setFeeling(null)}>✕</button> </>}
          {place && <>At {place} <button type="button" className="lk-comment-x" onClick={() => setPlace('')}>✕</button></>}
        </p>
      )}

      {previews.length > 0 && (
        <div className="lk-attach">
          {previews.map((src, i) => (
            <div className="lk-thumb" key={src}>
              <img src={src} alt={`Attachment ${i + 1}`} />
              <button type="button" aria-label="Remove photo" onClick={() => setFiles((f) => f.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          {files.length < MAX_PHOTOS && <button type="button" className="lk-addmore" aria-label="Add more photos" onClick={() => fileRef.current?.click()}>+</button>}
        </div>
      )}

      {panel === 'feeling' && (
        <div className="lk-btn-row" style={{ marginBottom: 10 }}>
          {FEELINGS.map((f) => (
            <button key={f} type="button" className="ui-tab" onClick={() => { setFeeling(f); setPanel(null); }}>{f}</button>
          ))}
        </div>
      )}
      {panel === 'place' && (
        <div className="ui-field" style={{ marginBottom: 10 }}>
          <input value={place} maxLength={80} autoFocus placeholder="Where are you?" onChange={(e) => setPlace(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setPanel(null); } }} aria-label="Location" />
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="lk-hidden-input"
        onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />

      <div className="pc-tools">
        <button type="button" onClick={() => fileRef.current?.click()}><IconCamera /> Photo</button>
        <button type="button" onClick={() => setPanel(panel === 'feeling' ? null : 'feeling')}><IconSmile /> Feeling</button>
        <button type="button" onClick={() => setPanel(panel === 'place' ? null : 'place')}><IconPin /> Location</button>
      </div>

      {err && <p className="lk-field-err" role="alert" style={{ marginBottom: 8 }}>{err}</p>}
      <button type="button" className="pc-publish" onClick={publish} disabled={!canPost} style={!canPost ? { opacity: 0.55, cursor: 'default' } : undefined}>
        {busy ? 'Publishing…' : 'Publish'}
      </button>
    </UiModal>
  );
}
