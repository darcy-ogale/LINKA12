import { Link } from 'react-router-dom';
import UiModal from './UiModal';
import { AvatarImg } from './Avatar';

/** Simple list of people (connections, search hits …) inside a dialog. */
export default function PeopleModal({ title, people, onClose, empty = 'Nobody here yet.' }) {
  return (
    <UiModal title={title} onClose={onClose}>
      {!people.length && <div className="ui-empty">{empty}</div>}
      <div className="lk-people-list">
        {people.map((p) => (
          <Link key={p.id} className="lk-person-row" to={`/u/${p.username}`} onClick={onClose}>
            <div className="pa"><AvatarImg profile={p} /></div>
            <div className="g"><b>{p.full_name}</b><small>@{p.username}</small></div>
          </Link>
        ))}
      </div>
    </UiModal>
  );
}
