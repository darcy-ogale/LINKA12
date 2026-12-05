import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCounts } from '../context/CountsContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import PersonCard from '../components/PersonCard';
import { AvatarImg } from '../components/Avatar';
import { EmptyState, Loading, ErrorBox } from '../components/EmptyState';
import { IconUser } from '../components/Icons';
import { fetchMyConnections, mutualCounts, suggestedPeople, sendRequest, acceptRequest, removeConnection } from '../services/connections';
import { subscribeNotifications } from '../services/notifications';
import { friendlyError, plural } from '../lib/format';

export default function Connections() {
  const { user } = useAuth();
  const { toast, confirm } = useToast();
  const { refresh } = useCounts();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [mutual, setMutual] = useState({});
  const [people, setPeople] = useState([]);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState({});


  const load = useCallback(async () => {
    try {
      const d = await fetchMyConnections(user.id);
      const sug = await suggestedPeople(12);
      setData(d); setPeople(sug); setError(null);
      setMutual(await mutualCounts(d.incoming.map((r) => r.other.id)));
    } catch (e) { setError(e); }
  }, [user.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribeNotifications(user.id, load), [user.id, load]);

  const act = async (fn, msg) => {
    try { await fn(); if (msg) toast(msg); await load(); refresh(); } catch (e) { toast(friendlyError(e), 'error'); }
  };

  const connect = async (p) => {
    try { await sendRequest(user.id, p.id); setSent((s) => ({ ...s, [p.id]: true })); toast(`Request sent to ${p.full_name.split(' ')[0]}`); load(); }
    catch (e) { toast(friendlyError(e), 'error'); }
  };

  const disconnect = async (r) => {
    if (!(await confirm({ title: `Disconnect from ${r.other.full_name}?`, message: `You and ${r.other.full_name} will no longer be connected.`, confirmLabel: 'Disconnect', danger: true }))) return;
    act(() => removeConnection(r.id), `Disconnected from ${r.other.full_name}`);
  };

  return (
    <SectionLayout>
      <PageHead title="Connections" subtitle="Requests and people you may know" />
      {error && <ErrorBox error={error} onRetry={load} />}
      {!data && !error && <Loading />}
      {data && (
        <>
          <section className="fb-card">
            <div className="fb-h2row"><h2>Connection requests</h2>{data.incoming.length > 0 && <span className="fb-cnt">{data.incoming.length}</span>}</div>
            {!data.incoming.length && <EmptyState icon={<IconUser />} title="No pending requests">When someone asks to connect with you, it will show up here.</EmptyState>}
            {data.incoming.map((r) => (
              <div className="fb-req" key={r.id}>
                <Link to={`/u/${r.other.username}`} style={{ display: 'contents' }}><AvatarImg profile={r.other} /></Link>
                <div className="g">
                  <b>{r.other.full_name}</b>
                  <small>{mutual[r.other.id] > 0 ? plural(mutual[r.other.id], 'mutual connection') : `@${r.other.username}`}</small>
                  <div className="fb-acts">
                    <button type="button" className="fb-btn pri" onClick={() => act(() => acceptRequest(r.id), `You and ${r.other.full_name} are now connected`)}>Confirm</button>
                    <button type="button" className="fb-btn sec" onClick={() => act(() => removeConnection(r.id), 'Request deleted')}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {data.outgoing.length > 0 && (
            <section className="fb-card">
              <h2>Sent requests</h2>
              {data.outgoing.map((r) => (
                <div className="fb-req" key={r.id}>
                  <AvatarImg profile={r.other} />
                  <div className="g">
                    <b>{r.other.full_name}</b><small>Waiting for a response</small>
                    <div className="fb-acts"><button type="button" className="fb-btn sec" onClick={() => act(() => removeConnection(r.id), 'Request cancelled')}>Cancel request</button></div>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="fb-card">
            <h2>Your connections{data.accepted.length > 0 && <span className="fb-cnt" style={{ marginLeft: 8 }}>{data.accepted.length}</span>}</h2>
            {!data.accepted.length && <EmptyState icon={<IconUser />} title="No connections yet">Send a request to someone below to start building your network.</EmptyState>}
            {data.accepted.map((r) => (
              <div className="fb-req" key={r.id}>
                <Link to={`/u/${r.other.username}`} style={{ display: 'contents' }}><AvatarImg profile={r.other} /></Link>
                <div className="g">
                  <b>{r.other.full_name}</b><small>@{r.other.username}</small>
                  <div className="fb-acts">
                    <button type="button" className="fb-btn pri" onClick={() => navigate(`/messages?with=${r.other.id}`)}>Message</button>
                    <button type="button" className="fb-btn sec" onClick={() => disconnect(r)}>Disconnect</button>
                  </div>
                </div>
              </div>
            ))}
          </section>

          <section className="fb-card">
            <h2>People you may know</h2>
            {!people.length && <EmptyState title="No suggestions right now">As more people join LINKA, you will see them here.</EmptyState>}
            {people.length > 0 && (
              <div className="fb-grid">
                {people.map((p) => (
                  <PersonCard key={p.id} person={p} note={p.mutual > 0 ? plural(p.mutual, 'mutual connection') : `@${p.username}`}
                    action={<button type="button" className="fb-btn pri" disabled={sent[p.id]} onClick={() => connect(p)}>{sent[p.id] ? 'Request sent' : 'Connect'}</button>} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </SectionLayout>
  );
}
