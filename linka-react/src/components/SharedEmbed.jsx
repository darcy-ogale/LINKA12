import { Link } from 'react-router-dom';
import { useStyles } from '../hooks/useStyles';
import shareCss from '../styles/share.css?inline';
import Gallery from './Gallery';
import RichText from './RichText';
import AudienceIcon from './AudienceIcon';
import { initialOf } from './Avatar';
import { timeAgo } from '../lib/format';


/**
 * The original post inside a shared post (Facebook's boxed copy under the sharer's caption).
 * `original` is null when the post was deleted or you are not allowed to see it any more.
 */
export default function SharedEmbed({ original }) {
  useStyles([shareCss]);
  if (!original) {
    return (
      <div className="sh-embed gone" role="note">
        <b>This content isn’t available right now</b>
        <small>The post may have been deleted, or who can see it may have changed.</small>
      </div>
    );
  }
  const a = original.author;
  const extras = [original.feeling && `feeling ${original.feeling}`, original.place && `at ${original.place}`].filter(Boolean).join(' · ');
  return (
    <div className="sh-embed">
      <div className="sh-embed-head">
        <Link to={`/u/${a.username}`} className="sh-av" aria-label={a.full_name}>
          {a.avatar_url ? <img src={a.avatar_url} alt="" loading="lazy" draggable="false" /> : initialOf(a)}
        </Link>
        <div className="sh-embed-who">
          <b><Link to={`/u/${a.username}`} className="lk-link-reset">{a.full_name}</Link></b>
          <small>
            <Link to={`/post/${original.id}`} className="lk-link-reset sh-when" title="Open the original post">{timeAgo(original.created_at)}</Link>
            {' · '}<AudienceIcon kind={original.audience} size={12} />{extras && ` · ${extras}`}
          </small>
        </div>
      </div>
      {original.body && <div className="sh-embed-body"><RichText text={original.body} /></div>}
      <Gallery images={original.images || []} />
    </div>
  );
}
