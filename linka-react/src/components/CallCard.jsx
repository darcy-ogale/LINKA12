import { useStyles } from '../hooks/useStyles';
import { callDuration } from '../lib/callLine';
import callCardCss from '../styles/call-card.css?inline';

// Solid Material-style glyphs (no emoji): handset, handset with a missed-call arrow, hang-up, camera
const PATHS = {
  call: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  missed: 'M6.5 5.5L12 11l7-7-1-1-6 6-4.5-4.5H11V3H5v6h1.5V5.5zm17.21 11.17C20.66 13.78 16.54 12 12 12 7.46 12 3.34 13.78.29 16.67c-.18.18-.29.43-.29.71 0 .28.11.53.29.71l2.48 2.48c.18.18.43.29.71.29.27 0 .52-.11.7-.28.79-.74 1.69-1.36 2.66-1.85.33-.16.56-.5.56-.9v-3.1c1.45-.48 3-.73 4.6-.73s3.15.25 4.6.72v3.1c0 .39.23.74.56.9.98.49 1.87 1.12 2.66 1.85.18.18.43.28.7.28.28 0 .53-.11.71-.29l2.48-2.48c.18-.18.29-.43.29-.71 0-.27-.11-.52-.29-.7z',
  hangup: 'M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28-.79-.74-1.69-1.36-2.67-1.85-.33-.16-.56-.5-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z',
  video: 'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z',
};

function Glyph({ name }) {
  // fill/stroke set inline: the page's own `svg { fill: none; stroke: … }` rule would otherwise outline these solid shapes
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ fill: 'currentColor', stroke: 'none' }}><path d={PATHS[name]} /></svg>;
}

/** A finished call in the chat, drawn like Messenger's: a round icon, what happened, and a "Call back" button. */
export default function CallCard({ call, mine, name, busy, onCallBack }) {
  useStyles([callCardCss]);
  const video = call.kind === 'video';
  const noun = video ? 'video call' : 'voice call';
  const Noun = video ? 'Video call' : 'Voice call';

  let title, sub, glyph;
  if (call.state === 'missed') {
    title = `Missed ${noun}`;
    sub = mine ? 'No answer' : 'You missed this call';
    glyph = video ? 'video' : 'missed';
  } else if (call.state === 'declined') {
    title = `${Noun} declined`;
    sub = mine ? `${name} declined` : 'You declined';
    glyph = video ? 'video' : 'hangup';
  } else {
    title = Noun;
    sub = callDuration(call.seconds);
    glyph = video ? 'video' : 'call';
  }
  const again = call.state === 'ended';

  return (
    <div className={`cc-card ${call.state}`} role="group" aria-label={`${title}. ${sub}`}>
      <div className="cc-top">
        <span className="cc-ico"><Glyph name={glyph} /></span>
        <span className="cc-text"><strong>{title}</strong><small>{sub}</small></span>
      </div>
      <button type="button" className="cc-btn" disabled={busy} onClick={onCallBack}
        title={busy ? 'You are already in a call' : `${again ? 'Call again' : 'Call back'} ${name}`}>
        <Glyph name={video ? 'video' : 'call'} />{again ? 'Call again' : 'Call back'}
      </button>
    </div>
  );
}
