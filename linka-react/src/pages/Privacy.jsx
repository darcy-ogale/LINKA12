import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import { updateProfile } from '../services/profiles';
import { friendlyError } from '../lib/format';

export default function Privacy() {
  const { user, profile, setProfile } = useAuth();
  const { toast } = useToast();
  const set = async (patch) => {
    const prev = profile;
    setProfile({ ...profile, ...patch });
    try { setProfile(await updateProfile(user.id, patch)); toast('Privacy settings saved'); }
    catch (e) { setProfile(prev); toast(friendlyError(e), 'error'); }
  };
  return (
    <SectionLayout>
      <PageHead title="Privacy Settings" />
      <div className="fb-card fb-list">
        <div className="section-row"><div className="grow"><strong>Post visibility</strong><small>Default audience for new posts.</small></div>
          <select aria-label="Post visibility" value={profile.default_audience} onChange={(e) => set({ default_audience: e.target.value })}>
            <option value="public">Everyone</option><option value="connections">Connections</option><option value="me">Only me</option>
          </select></div>
        <div className="section-row"><div className="grow"><strong>Search visibility</strong><small>Allow people to find you in search and suggestions.</small></div>
          <button type="button" className="secondary" onClick={() => set({ searchable: !profile.searchable })}>{profile.searchable ? 'Enabled' : 'Disabled'}</button></div>
      </div>
    </SectionLayout>
  );
}
