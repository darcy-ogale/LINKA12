import { Link } from 'react-router-dom';
import { AvatarImg } from './Avatar';

/** `.fb-person` tile used for "People you may know" and search results. */
export default function PersonCard({ person, note, action }) {
  return (
    <div className="fb-person">
      <Link to={`/u/${person.username}`} style={{ display: 'block' }}><AvatarImg profile={person} /></Link>
      <div className="fb-pbody">
        <b>{person.full_name}</b>
        <small>{note}</small>
        {action}
      </div>
    </div>
  );
}
