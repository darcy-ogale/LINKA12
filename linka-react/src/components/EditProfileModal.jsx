import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import UiModal from './UiModal';
import PhotoAdjust from './PhotoAdjust';
import { AvatarImg } from './Avatar';
import { updateProfile, uploadAvatar } from '../services/profiles';
import { removeByUrls } from '../services/storage';
import { archiveProfilePhoto } from '../services/photos';
import { friendlyError } from '../lib/format';
import { RELATIONSHIPS, canHavePartner, relationshipLabel } from '../lib/relationship';
import { cancelInvitation, getPartner, invitePartner, myInvitations, removePartner } from '../services/relationship';
import { fetchMyConnections } from '../services/connections';

/**
 * Edit profile: name, bio, location, occupation, relationship status (with a partner invitation, like Facebook), website and profile picture.
 * (The username can't be changed, so it is not here.)
 */
export default function EditProfileModal({ onClose, onSaved }) {
  const { user, profile, setProfile, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [f, setF] = useState({
    full_name: profile.full_name || '',
    bio: profile.bio || '',
    location: profile.location || '',
    relationship_status: profile.relationship_status || '',
    occupation: profile.occupation || '',
    website: profile.website || '',
  });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(profile.avatar_url);
  const [adjust, setAdjust] = useState(null); // the picture just chosen, in the "Choose profile picture" dialog
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  // partner: who I am listed with, the invitation I sent that is waiting, and my connections to choose from.
  // Each part is optional: if the database update has not been run yet this section just does not show up.
  const [partner, setPartner] = useState(null);
  const [sent, setSent] = useState(null); // { kind, other }
  const [people, setPeople] = useState([]);
  const [withId, setWithId] = useState('');
  useEffect(() => {
    let alive = true;
    getPartner(profile.relationship_partner).then((p) => alive && setPartner(p)).catch(() => {});
    myInvitations(user.id).then((r) => alive && setSent(r.outgoing[0] || null)).catch(() => {});
    fetchMyConnections(user.id).then((r) => alive && setPeople(r.accepted.map((c) => c.other))).catch(() => {});
    return () => { alive = false; };
  }, [user.id, profile.relationship_partner]);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: '' })); };
  // picking another status: if I am listed with someone, offer them again (the status change ends the old link)
  const pickStatus = (e) => {
    const v = e.target.value;
    set('relationship_status')(e);
    setWithId(profile.relationship_partner && canHavePartner(v) && v !== (profile.relationship_status || '') ? profile.relationship_partner : '');
  };
  const wanted = f.relationship_status; // the status being chosen
  const same = wanted === (profile.relationship_status || '');
  const showWith = canHavePartner(wanted);
  const keepsPartner = same && !!partner;                  // listed with them, nothing changed
  const waiting = same && !partner && sent && sent.kind === wanted; // my invitation is waiting for their answer
  const endsPartner = !!partner && !same;                  // saving a different status ends the link

  const unlink = async () => {
    setBusy(true);
    try { await removePartner(); setPartner(null); await refreshProfile(); toast('Partner removed'); }
    catch (err) { setErrors((x) => ({ ...x, top: friendlyError(err) })); }
    setBusy(false);
  };
  const withdraw = async () => {
    setBusy(true);
    try { await cancelInvitation(); setSent(null); toast('Invitation cancelled'); }
    catch (err) { setErrors((x) => ({ ...x, top: friendlyError(err) })); }
    setBusy(false);
  };

  const choose = (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { setErrors((x) => ({ ...x, photo: 'Please choose a JPG, PNG, WebP or GIF image.' })); return; }
    setErrors((x) => ({ ...x, photo: '' }));
    setAdjust(file); // move and zoom it first; it is kept when the person presses Save in that dialog
  };
  const adjusted = async (file) => {
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
    setAdjust(null);
  };

  const save = async (e) => {
    e.preventDefault();
    const er = {};
    if (!f.full_name.trim()) er.full_name = 'Your name cannot be empty.';
    if (f.website && !/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/.test(f.website.trim())) er.website = 'Enter a valid website address.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const patch = {
        full_name: f.full_name.trim(),
        bio: f.bio.trim() || null, location: f.location.trim() || null,
        occupation: f.occupation.trim() || null, website: f.website.trim() || null,
      };
      // only sent when it changed, so saving the rest of the profile works even before the database update has been run
      if ((profile.relationship_status || '') !== f.relationship_status) patch.relationship_status = f.relationship_status || null;
      let oldAvatar = null;
      if (photo) { patch.avatar_url = await uploadAvatar(user.id, photo); oldAvatar = profile.avatar_url; }
      const p = await updateProfile(user.id, patch);
      if (patch.avatar_url) {
        // keep the old picture in the Photos tab; only free the file when there is no album to keep it in
        const kept = await archiveProfilePhoto(user.id, 'avatar', oldAvatar, patch.avatar_url);
        if (oldAvatar && !kept) removeByUrls([oldAvatar]);
      }
      setProfile(p);
      // the invitation goes last: the profile is already saved, so if it fails the person can fix it and press Save again
      const invited = withId && showWith && !keepsPartner && !waiting ? people.find((x) => x.id === withId) : null;
      if (invited) {
        try { await invitePartner(invited.id, f.relationship_status); }
        catch (err) { onSaved?.(p); setErrors({ top: `Profile saved, but the invitation was not sent. ${friendlyError(err)}` }); setBusy(false); return; }
        await refreshProfile().catch(() => {});
      }
      toast(invited ? `Profile saved. Invitation sent to ${invited.full_name}` : 'Profile saved');
      onSaved?.(p);
      onClose();
    } catch (err) {
      setErrors({ top: friendlyError(err) });
      setBusy(false);
    }
  };

  const Err = ({ k }) => (errors[k] ? <p className="lk-field-err" role="alert">{errors[k]}</p> : null);

  return (
    <UiModal title="Edit profile" onClose={onClose}>
      {adjust && <PhotoAdjust file={adjust} onCancel={() => setAdjust(null)} onSave={adjusted} />}
      <form onSubmit={save} noValidate>
        <div className="ui-profile-edit">
          <div className="ui-profile-photo">
            <div style={{ width: 100, height: 100, borderRadius: '50%', overflow: 'hidden', margin: '0 auto' }}>
              {preview ? <img src={preview} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 0 }} /> : <AvatarImg profile={profile} />}
            </div>
            <button type="button" className="ui-btn soft" onClick={() => fileRef.current?.click()}>Change photo</button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }} />
            <Err k="photo" />
          </div>
          <div className="ui-form">
            <div className="ui-field"><label htmlFor="ep-name">Full name</label><input id="ep-name" value={f.full_name} maxLength={80} onChange={set('full_name')} /><Err k="full_name" /></div>
            <div className="ui-field"><label htmlFor="ep-bio">Bio</label><textarea id="ep-bio" value={f.bio} maxLength={300} onChange={set('bio')} /></div>
            <div className="ui-field"><label htmlFor="ep-occ">Occupation</label><input id="ep-occ" value={f.occupation} maxLength={80} placeholder="e.g. Digital creator" onChange={set('occupation')} /></div>
            <div className="ui-field"><label htmlFor="ep-loc">Location</label><input id="ep-loc" value={f.location} maxLength={80} placeholder="Add location" onChange={set('location')} /></div>
            <div className="ui-field">
              <label htmlFor="ep-rel">Relationship status</label>
              <select id="ep-rel" value={f.relationship_status} onChange={pickStatus}>
                <option value="">Prefer not to say</option>
                {RELATIONSHIPS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select>
            </div>
            {showWith && (
              <div className="ui-field ep-with">
                <label htmlFor="ep-with">With</label>
                {keepsPartner && (
                  <div className="ep-with-row">
                    <span className="ep-with-av"><AvatarImg profile={partner} /></span>
                    <span className="ep-with-name">{partner.full_name}<small>{relationshipLabel(wanted)}</small></span>
                    <button type="button" className="ui-btn soft" disabled={busy} onClick={unlink}>Remove</button>
                  </div>
                )}
                {waiting && (
                  <div className="ep-with-row">
                    <span className="ep-with-av"><AvatarImg profile={sent.other} /></span>
                    <span className="ep-with-name">{sent.other.full_name}<small>Waiting for them to confirm</small></span>
                    <button type="button" className="ui-btn soft" disabled={busy} onClick={withdraw}>Cancel</button>
                  </div>
                )}
                {!keepsPartner && !waiting && (
                  <>
                    <select id="ep-with" value={withId} onChange={(e) => setWithId(e.target.value)}>
                      <option value="">{people.length ? 'Nobody yet (optional)' : 'Connect with someone first'}</option>
                      {people.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
                    </select>
                    <p className="ep-with-hint">
                      {endsPartner ? `Saving ends your link with ${partner.full_name}. ` : ''}
                      {people.length ? 'They get an invitation and it only shows on your profiles once they confirm.' : 'You can invite people you are connected with.'}
                    </p>
                  </>
                )}
              </div>
            )}
            <div className="ui-field"><label htmlFor="ep-web">Website</label><input id="ep-web" value={f.website} maxLength={120} placeholder="example.com" onChange={set('website')} /><Err k="website" /></div>
          </div>
        </div>
        {errors.top && <p className="lk-field-err" role="alert">{errors.top}</p>}
        <div className="ui-actions">
          <button type="button" className="ui-btn soft" onClick={onClose}>Cancel</button>
          <button type="submit" className="ui-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </UiModal>
  );
}
