import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import { AvatarImg } from '../components/Avatar';
import { Loading, ErrorBox } from '../components/EmptyState';
import { listBlocked, unblockUser } from '../services/connections';
import { friendlyError } from '../lib/format';

export default function Blocked() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => { try { setRows(await listBlocked(user.id)); setError(null); } catch (e) { setError(e); } }, [user.id]);
  useEffect(() => { load(); }, [load]);
  const unblock = async (r) => {
    try { await unblockUser(user.id, r.blocked_id); setRows((l) => l.filter((x) => x !== r)); toast(`Unblocked ${r.profile.full_name}`); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };
  return (
    <SectionLayout>
      <PageHead title="Blocked Accounts" />
      {error && <ErrorBox error={error} onRetry={load} />}
      {!rows && !error && <Loading />}
      {rows && (
        <div className="fb-card fb-list">
          {!rows.length && <div className="section-row"><div className="grow"><strong>No blocked accounts</strong><small>People you block will appear here.</small></div></div>}
          {rows.map((r) => (
            <div className="section-row" key={r.blocked_id}>
              <span className="lk-blk-av"><AvatarImg profile={r.profile} /></span>
              <div className="grow"><strong>{r.profile.full_name}</strong><small>@{r.profile.username}</small></div>
              <button type="button" className="secondary" onClick={() => unblock(r)}>Unblock</button>
            </div>
          ))}
        </div>
      )}
    </SectionLayout>
  );
}
