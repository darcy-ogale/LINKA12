import { Link } from 'react-router-dom';
import { tokenize } from '../lib/format';

/** Renders post / comment text with clickable #hashtags and @mentions (no innerHTML, so it is XSS-safe). */
export default function RichText({ text }) {
  return tokenize(text || '').map((tk, i) => {
    if (tk.t === 'tag') return <Link key={i} className="lk-tag" to={`/explore?q=${encodeURIComponent(tk.v)}`}>{tk.v}</Link>;
    if (tk.t === 'mention') return <Link key={i} className="lk-tag" to={`/u/${tk.v.slice(1)}`}>{tk.v}</Link>;
    return <span key={i}>{tk.v}</span>;
  });
}
