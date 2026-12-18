import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCall } from '../context/CallContext';
import { useStyles } from '../hooks/useStyles';
import callCss from '../styles/call.css?inline';
import { initialOf } from './Avatar';
import { IconMic, IconMicOff, IconPhone, IconPhoneDown, IconVideo, IconVideoOff } from './Icons';

function useElapsed(startedAt) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!startedAt) { setSecs(0); return undefined; }
    const tick = () => setSecs(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [startedAt]);
  return secs;
}

const clock = (n) => {
  const h = Math.floor(n / 3600);
  const m = String(Math.floor((n % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const s = String(n % 60).padStart(2, '0');
  return h ? `${h}:${m}:${s}` : `${m}:${s}`;
};

/** Plays a MediaStream in a <video>. The remote one is always mounted so a voice call is heard too. */
function useStream(ref, stream) {
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.srcObject !== stream) v.srcObject = stream || null;
    if (stream) v.play().catch(() => {});
  }, [ref, stream]);
}

function CallScreen() {
  useStyles([callCss]);
  const { ui, streams, accept, hangup, toggleMute, toggleCam } = useCall();
  const remoteRef = useRef(null);
  const localRef = useRef(null);
  useStream(remoteRef, streams.remote);
  useStream(localRef, streams.local);
  const secs = useElapsed(ui.startedAt);

  // the page behind a call must not scroll (or show its own scrollbar) while the call is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const { peer, phase, kind } = ui;
  const video = kind === 'video';
  const showRemote = video && phase === 'active' && !ui.remoteCamOff;
  const showLocal = video && ui.hasCam && !ui.camOff && Boolean(streams.local);
  const kindWord = video ? 'video' : 'voice';
  const first = (peer.full_name || peer.username || 'They').split(' ')[0];

  let status;
  if (phase === 'ringing') status = `Incoming ${kindWord} call…`;
  else if (phase === 'calling') status = ui.note || 'Calling…';
  else if (phase === 'connecting') status = ui.note || 'Connecting…';
  // while their camera is showing the clock is left out (only a notice such as Reconnecting… or Weak connection shows)
  else if (phase === 'active') status = ui.note || (showRemote ? (ui.weak ? 'Weak connection' : '') : `${clock(secs)}${ui.weak ? ' · Weak connection' : ''}`);
  else status = ui.note;

  const bg = peer.avatar_url ? { backgroundImage: `url(${JSON.stringify(peer.avatar_url)})` } : undefined;
  const reconnecting = phase === 'active' && /reconnecting/i.test(ui.note || '');
  const cls = ['lk-call', `ph-${phase}`, `k-${kindWord}`, showRemote ? 'has-remote' : '', reconnecting ? 'is-lost' : '', showLocal && phase !== 'active' && phase !== 'ended' ? 'self-main' : ''].filter(Boolean).join(' ');
  const label = phase === 'ringing' ? `Incoming ${kindWord} call from ${peer.full_name}` : `${video ? 'Video' : 'Voice'} call with ${peer.full_name}`;

  return createPortal(
    <div className={cls} role="dialog" aria-modal="true" aria-label={label}>
      <div className="lk-call-card">
        <div className="lk-bg" style={bg} />
        <video ref={localRef} className={`lk-local${showLocal ? ' on' : ''}`} autoPlay playsInline muted />
        <video ref={remoteRef} className="lk-remote" autoPlay playsInline />

        <div className="lk-id">
          <div className="lk-av">
            {peer.avatar_url ? <img src={peer.avatar_url} alt="" draggable="false" /> : <span className="lk-initial">{initialOf(peer)}</span>}
          </div>
          <div className="lk-id-text">
            <h2>{peer.full_name || peer.username}</h2>
            <p role="status" aria-live="polite">{status}</p>
          </div>
        </div>

        {phase === 'active' && (
          // is the other person's microphone (and, on a video call, camera) on? green = on, red = off (the icon stays the same, only the colour changes)
          <div className="lk-state" role="group" aria-label={video ? `${first}'s microphone and camera` : `${first}'s microphone`}>
            <span className={`lk-st${ui.remoteMuted ? ' off' : ''}`} role="img" title={`${first}'s microphone is ${ui.remoteMuted ? 'off' : 'on'}`} aria-label={`Microphone ${ui.remoteMuted ? 'off' : 'on'}`}>
              <IconMic />
            </span>
            {video && <span className={`lk-st${ui.remoteCamOff ? ' off' : ''}`} role="img" title={`${first}'s camera is ${ui.remoteCamOff ? 'off' : 'on'}`} aria-label={`Camera ${ui.remoteCamOff ? 'off' : 'on'}`}>
              <IconVideo />
            </span>}
          </div>
        )}

        <div className="lk-bar">
          {phase === 'ringing' && (
            <>
              <div className="lk-ctl">
                <button type="button" className="lk-btn red" onClick={hangup} aria-label="Decline call"><IconPhoneDown /></button>
                <span>Decline</span>
              </div>
              <div className="lk-ctl">
                <button type="button" className="lk-btn green" onClick={accept} aria-label="Accept call" autoFocus>
                  {video ? <IconVideo /> : <IconPhone />}
                </button>
                <span>Accept</span>
              </div>
            </>
          )}
          {(phase === 'calling' || phase === 'connecting' || phase === 'active') && (
            <>
              <button
                type="button" className={`lk-btn${ui.muted ? ' on' : ''}`} onClick={toggleMute} disabled={!streams.local}
                aria-pressed={ui.muted} aria-label={ui.muted ? 'Unmute microphone' : 'Mute microphone'}
              >
                {ui.muted ? <IconMicOff /> : <IconMic />}
              </button>
              {video && ui.hasCam && (
                <button
                  type="button" className={`lk-btn${ui.camOff ? ' on' : ''}`} onClick={toggleCam} disabled={!streams.local}
                  aria-pressed={ui.camOff} aria-label={ui.camOff ? 'Turn camera on' : 'Turn camera off'}
                >
                  {ui.camOff ? <IconVideoOff /> : <IconVideo />}
                </button>
              )}
              <button type="button" className="lk-btn red" onClick={hangup} aria-label={phase === 'active' ? 'End call' : 'Cancel call'}>
                <IconPhoneDown />
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Call waiting: someone else is calling while I am on a call. Decline keeps my call; Answer ends it and picks up the new one. */
function WaitingBanner({ waiting, onDecline, onAnswer }) {
  useStyles([callCss]);
  const { peer } = waiting;
  const video = waiting.kind === 'video';
  const name = peer.full_name || peer.username || 'Someone';
  return createPortal(
    <div className="lk-wait" role="alertdialog" aria-label={`${name} is calling`}>
      <div className="lk-wait-av">
        {peer.avatar_url ? <img src={peer.avatar_url} alt="" draggable="false" /> : <span>{initialOf(peer)}</span>}
      </div>
      <div className="lk-wait-text">
        <strong>{name}</strong>
        <span>{video ? 'Video call' : 'Voice call'} · answering ends this call</span>
      </div>
      <button type="button" className="lk-btn red" onClick={onDecline} aria-label="Decline call"><IconPhoneDown /></button>
      <button type="button" className="lk-btn green" onClick={onAnswer} aria-label="End this call and answer">{video ? <IconVideo /> : <IconPhone />}</button>
    </div>,
    document.body,
  );
}

/** The call screen: incoming ring, calling, in-call and "call ended". Renders nothing when there is no call. */
export default function CallOverlay() {
  const call = useCall();
  const ui = call?.ui;
  if (!ui || !ui.peer) return null;
  return (
    <>
      <CallScreen />
      {call.waiting && <WaitingBanner waiting={call.waiting} onDecline={call.declineWaiting} onAnswer={call.answerWaiting} />}
    </>
  );
}
