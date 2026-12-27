import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import UiModal from './UiModal';
import { AvatarImg } from './Avatar';
import { updateProfile, uploadAvatar } from '../services/profiles';
import { removeByUrls } from '../services/storage';
import { archiveProfilePhoto } from '../services/photos';
import { friendlyError } from '../lib/format';
import { RELATIONSHIPS } from '../lib/relationship';

/** Edit profile: name, bio, location, occupation, relationship status, website and profile picture. (The username can't be changed, so it is not here.) */
export default function EditProfileModal({ onClose, onSaved }) {
  const { user, profile, setProfile } = useAuth();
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
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: '' })); };

  const choose = (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { setErrors((x) => ({ ...x, photo: 'Please choose a JPG, PNG, WebP or GIF image.' })); return; }
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
    setErrors((x) => ({ ...x, photo: '' }));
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
      toast('Profile saved');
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
              <select id="ep-rel" value={f.relationship_status} onChange={set('relationship_status')}>
                <option value="">Prefer not to say</option>
                {RELATIONSHIPS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select>
            </div>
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
