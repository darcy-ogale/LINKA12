import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useStyles } from '../hooks/useStyles';
import shareCss from '../styles/share.css?inline';
import UiModal from './UiModal';
import AudiencePicker from './AudiencePicker';
import SharedEmbed from './SharedEmbed';
import { initialOf } from './Avatar';
import { sharePost, sharingAvailable, sharesMissing } from '../services/posts';
import { fetchMyConnections } from '../services/connections';
import { sendDirect } from '../services/messages';
import { friendlyError } from '../lib/format';

/**
 * Facebook's share sheet: write something, see the post you are sharing, "Share now" puts it on your
 * profile and in your connections' feeds. Below: send it in a message, copy the link, or use the
 * device's own share sheet. Only public posts can be shared to a profile.
 */
export default function SharePostModal({ post, onClose }) {
  useStyles([shareCss]);
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const [text, setText] = useState('');
  const [audience, setAudience] = useState(profile?.default_audience || 'public');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [view, setView] = useState('main'); // main | send
  const [people, setPeople] = useState(null);
  const [sent, setSent] = useState({});

  // sharing a share shares the original post, so that is what the preview shows
  const original = post.is_share ? post.shared : post;
  const link = `${window.location.origin}/post/${post.id}`;
  const available = sharingAvailable();
  const canShare = available && Boolean(original) && original.audience === 'public';
  let why = '';
  if (!available) why = 'Sharing to your profile is not turned on yet. Run supabase/shares.sql in Supabase to enable it.';
  else if (!original) why = 'This post is no longer available to share.';
  else if (original.audience !== 'public') why = `Only public posts can be shared to your profile. This one is visible to ${original.audience === 'me' ? 'its author only' : 'connections only'}.`;

  useEffect(() => {
    if (view !== 'send' || people) return undefined;
    let live = true;
    fetchMyConnections(user.id)
      .then((c) => { if (live) setPeople(c.accepted.map((r) => r.other)); })
      .catch(() => { if (live) setPeople([]); });
    return () => { live = false; };
  }, [view, people, user.id]);

  const shareNow = async () => {
    if (!canShare || busy) return;
    setBusy(true); setErr('');
    try {
      const created = await sharePost(user.id, post, { body: text, audience });
      // lets an open feed (Home, your profile) show the new post straight away
      window.dispatchEvent(new CustomEvent('linka:post-created', { detail: created }));
      toast(audience === 'me' ? 'Shared. Only you can see it.' : 'Shared to your profile');
      onClose();
    } catch (e) {
      setErr(sharesMissing(e) ? 'Sharing to your profile is not turned on yet. Run supabase/shares.sql in Supabase to enable it.' : friendlyError(e));
      setBusy(false);
    }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied'); onClose(); } catch { toast('Could not copy the link', 'error'); }
  };
  const nativeShare = async () => {
    try { await navigator.share({ title: 'LINKA post', url: link }); onClose(); } catch (e) { if (e?.name !== 'AbortError') toast('Could not share this post', 'error'); }
  };
  const send = async (p) => {
    setSent((s) => ({ ...s, [p.id]: 'sending' }));
    try { await sendDirect(user.id, p.id, link); setSent((s) => ({ ...s, [p.id]: 'sent' })); }
    catch (e) { setSent((s) => ({ ...s, [p.id]: null })); toast(friendlyError(e), 'error'); }
  };

  if (view === 'send') {
    return (
      <UiModal title="Send in a message" onClose={onClose} width={480} className="sh-sheet">
        <button type="button" className="sh-back" onClick={() => setView('main')}>‹ Back</button>
        {!people && <p className="sh-note">Loading your connections…</p>}
        {people && !people.length && <p className="sh-note">You have no connections to message yet. Connect with someone first.</p>}
        <ul className="sh-people">
          {(people || []).map((p) => (
            <li key={p.id} className="sh-person">
              <span className="sh-av">{p.avatar_url ? <img src={p.avatar_url} alt="" draggable="false" /> : initialOf(p)}</span>
              <span className="sh-ptxt"><b>{p.full_name}</b><small>@{p.username}</small></span>
              <button type="button" className={`ui-btn ${sent[p.id] === 'sent' ? 'soft' : 'primary'}`} disabled={Boolean(sent[p.id])} onClick={() => send(p)}>
                {sent[p.id] === 'sent' ? 'Sent ✓' : sent[p.id] === 'sending' ? 'Sending…' : 'Send'}
              </button>
            </li>
          ))}
        </ul>
      </UiModal>
    );
  }

  return (
    <UiModal title="Share post" onClose={onClose} width={520} className="sh-sheet">
      {canShare ? (
        <>
          <div className="sh-top">
            <span className="sh-av">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" draggable="false" /> : initialOf(profile)}</span>
            <div>
              <b>{profile?.full_name}</b>
              <AudiencePicker value={audience} onChange={setAudience} label="Who can see your share" />
            </div>
          </div>
          <textarea
            className="sh-text"
            value={text}
            maxLength={5000}
            placeholder="Say something about this…"
            aria-label="Say something about this post"
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
          <SharedEmbed original={original} />
          {err && <p className="lk-field-err" role="alert">{err}</p>}
          <button type="button" className="ui-btn primary sh-go" onClick={shareNow} disabled={busy}>{busy ? 'Sharing…' : 'Share now'}</button>
        </>
      ) : (
        <p className="sh-note" role="note">{why}</p>
      )}

      <div className="sh-more">
        <h3>{canShare ? 'Or share another way' : 'You can still'}</h3>
        <div className="sh-opts">
          <button type="button" className="sh-opt" onClick={() => setView('send')}><span aria-hidden="true">✉</span>Send in a message</button>
          <button type="button" className="sh-opt" onClick={copy}><span aria-hidden="true">🔗</span>Copy link</button>
          {typeof navigator.share === 'function' && <button type="button" className="sh-opt" onClick={nativeShare}><span aria-hidden="true">↗</span>More…</button>}
        </div>
      </div>
    </UiModal>
  );
}
