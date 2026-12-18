import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { createCall, setCallStatus, fetchRingingCalls, fetchCall, subscribeCalls, callsMissing, callsNoAccess, callsRefused, RING_STALE_MS } from '../services/calls';
import { getProfile } from '../services/profiles';
import { startRinger, blip } from '../lib/ringtone';
import { friendlyError } from '../lib/format';

/**
 * One-to-one voice and video calls (WebRTC).
 *   - The "ring", the offer and the answer travel through the `calls` table (supabase/calls.sql),
 *     so only the two people on a call can ever see or change it.
 *   - Audio and video then flow straight between the two browsers.
 * Only one call at a time. A second person calling while you are on a call hears "busy".
 */

const RING_SECONDS = 45;    // the caller gives up after this long
const GATHER_MS = 2500;     // wait this long at most for network candidates before sending the offer / answer
const LOST_MS = 8000;       // a dropped connection that does not come back within this time ends the call
const CONNECT_MS = 25000;   // once answered, the two browsers must be connected within this time
const NOTE_MS = 1800;       // how long "Call ended" stays on screen
const POLL_MS = 4000;       // safety net in case a realtime message is missed

function iceServers() {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const turn = (import.meta.env.VITE_TURN_URL || '').split(',').map((u) => u.trim()).filter(Boolean);
  if (turn.length) list.push({ urls: turn, username: import.meta.env.VITE_TURN_USERNAME || undefined, credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined });
  return list;
}

const stopTracks = (stream) => { if (stream) stream.getTracks().forEach((t) => t.stop()); };

function mediaError(e) {
  const err = new Error('Could not start the call.');
  if (e?.callMsg) err.callMsg = e.callMsg;
  else if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') err.callMsg = 'Allow microphone access in your browser to make calls.';
  else if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') err.callMsg = 'No microphone was found on this device.';
  else if (e?.name === 'NotReadableError' || e?.name === 'AbortError') err.callMsg = 'Your microphone is being used by another app.';
  return err;
}

/** Microphone (and camera for video calls). A video call falls back to voice if the camera can not be used. */
async function getMedia(wantVideo) {
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
    throw mediaError({ callMsg: window.isSecureContext ? 'This browser does not support calls.' : 'Calls need a secure (https) connection.' });
  }
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  if (wantVideo) {
    try {
      return { stream: await md.getUserMedia({ audio, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }), audioOnly: false };
    } catch { /* try again without the camera */ }
  }
  try {
    return { stream: await md.getUserMedia({ audio, video: false }), audioOnly: wantVideo };
  } catch (e) {
    throw mediaError(e);
  }
}

/** Resolves when the browser has found its network addresses (or after GATHER_MS, whichever comes first). */
function waitForIce(pc) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') { resolve(); return; }
    let timer;
    const done = () => { clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    timer = setTimeout(done, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

const firstName = (p) => (p?.full_name || p?.username || 'They').split(' ')[0];
const descOf = (pc) => ({ type: pc.localDescription.type, sdp: pc.localDescription.sdp });

const CallContext = createContext(null);
export const useCall = () => useContext(CallContext);

let counter = 0;

export function CallProvider({ children }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const meRef = useRef(null);
  meRef.current = user?.id || null;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const sess = useRef(null);
  const [ui, setUi] = useState(null);
  const [streams, setStreams] = useState({ local: null, remote: null });

  const api = useMemo(() => {
    const patch = (s, p) => setUi((u) => (u && u.sid === s.sid ? { ...u, ...p } : u));
    const later = (s, fn, ms) => {
      const t = setTimeout(() => { s.timers.delete(t); if (!s.closed) fn(); }, ms);
      s.timers.add(t);
      return t;
    };

    function open(init) {
      const s = { sid: ++counter, closed: false, timers: new Set(), muted: false, camOff: false, ...init };
      sess.current = s;
      setStreams({ local: null, remote: null });
      setUi({
        sid: s.sid, dir: init.dir, kind: init.kind, peer: init.peer || null, phase: init.phase, note: '',
        muted: false, camOff: false, remoteMuted: false, remoteCamOff: false, hasCam: init.kind === 'video', startedAt: null,
      });
      return s;
    }

    /** Stop everything for this call. `note` (optional) is shown briefly as the last thing on screen. */
    function finish(s, note) {
      if (s.closed) return;
      s.closed = true;
      s.timers.forEach(clearTimeout);
      s.timers.clear();
      clearInterval(s.poll);
      if (s.ringStop) s.ringStop();
      try { s.dc?.close(); s.pc?.close(); } catch { /* already closed */ }
      stopTracks(s.local);
      if (sess.current === s) sess.current = null;
      setStreams({ local: null, remote: null });
      if (note) {
        setUi((u) => (u && u.sid === s.sid ? { ...u, phase: 'ended', note, startedAt: null } : u));
        setTimeout(() => setUi((u) => (u && u.sid === s.sid ? null : u)), NOTE_MS);
        blip(false);
      } else {
        setUi((u) => (u && u.sid === s.sid ? null : u));
      }
    }

    function fail(s, e) {
      if (callsMissing(e)) toastRef.current('Calls are not set up yet. Run supabase/calls.sql in your Supabase SQL editor.', 'error');
      else if (callsNoAccess(e)) toastRef.current("Calls can't start: their permissions are missing in your database. Run supabase/all.sql (the whole file) in the Supabase SQL Editor, then reload.", 'error');
      else if (callsRefused(e)) toastRef.current("You can't call this person.", 'error');
      else toastRef.current(e?.callMsg || friendlyError(e), 'error');
      finish(s, null);
    }

    /** The connection is lost for good: tell the other side, then close. */
    function drop(s, note) {
      if (s.row) setCallStatus(s.row.id, 'ended').catch(() => {});
      finish(s, note);
    }

    function sendState(s) {
      const noCam = s.camOff || !s.local?.getVideoTracks().length;
      if (s.dc?.readyState === 'open') s.dc.send(JSON.stringify({ muted: s.muted, camOff: noCam }));
    }

    /** Create the peer connection and hook up everything that comes back from it. */
    function connect(s) {
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      s.pc = pc;
      // a small side channel so each person's screen can show "muted" / "camera off" for the other
      s.dc = pc.createDataChannel('state', { negotiated: true, id: 0 });
      s.dc.onopen = () => sendState(s);
      s.dc.onmessage = (e) => {
        try { const m = JSON.parse(e.data); patch(s, { remoteMuted: Boolean(m.muted), remoteCamOff: Boolean(m.camOff) }); } catch { /* ignore */ }
      };
      pc.ontrack = (e) => {
        const st = e.streams[0];
        if (st) setStreams((p) => (p.remote === st ? p : { ...p, remote: st }));
      };
      const check = () => {
        if (s.closed) return;
        const st = pc.connectionState && pc.connectionState !== 'new' ? pc.connectionState : pc.iceConnectionState;
        if (st === 'connected' || st === 'completed') {
          if (s.lostTimer) { clearTimeout(s.lostTimer); s.lostTimer = null; }
          if (!s.live) {
            s.live = true;
            if (s.ringStop) { s.ringStop(); s.ringStop = null; }
            patch(s, { phase: 'active', note: '', startedAt: Date.now() });
            blip(true);
          } else patch(s, { note: '' });
        } else if (st === 'disconnected') {
          patch(s, { note: 'Reconnecting…' });
          if (!s.lostTimer) s.lostTimer = later(s, () => drop(s, 'Connection lost'), LOST_MS);
        } else if (st === 'failed') {
          drop(s, s.live ? 'Connection lost' : 'Could not connect. Check your network.');
        }
      };
      pc.addEventListener('connectionstatechange', check);
      pc.addEventListener('iceconnectionstatechange', check);
      return pc;
    }

    function attachLocal(s, stream) {
      s.local = stream;
      stream.getTracks().forEach((t) => s.pc.addTrack(t, stream));
      setStreams((p) => ({ ...p, local: stream }));
      patch(s, { hasCam: stream.getVideoTracks().length > 0 });
    }

    /** React to the call row changing in the database. */
    function status(s, row) {
      if (s.closed) return;
      s.row = { ...(s.row || {}), ...row };
      const st = row.status;
      if (st === 'ringing') return;
      if (s.dir === 'out') {
        if (st === 'accepted') { answered(s, row); return; }
        if (st === 'declined') { finish(s, `${firstName(s.peer)} declined the call`); return; }
        if (st === 'busy') { finish(s, `${firstName(s.peer)} is on another call`); return; }
        finish(s, 'Call ended');
        return;
      }
      if (st === 'accepted') { if (!s.accepting) finish(s, null); return; } // answered on another device or tab
      if (st === 'canceled' || st === 'missed') { finish(s, 'Missed call'); return; }
      if (st === 'ended') { finish(s, 'Call ended'); return; }
      finish(s, null); // declined or busy from another tab
    }

    /** After the call is answered, do not sit on "Connecting…" forever when the two browsers can not reach each other. */
    function giveUpIfNotLive(s) {
      later(s, () => {
        if (!s.live) drop(s, 'Could not connect. Your networks may be blocking calls.');
      }, CONNECT_MS);
    }

    async function answered(s, row) {
      if (s.answered) return;
      s.answered = true;
      giveUpIfNotLive(s);
      if (s.ringStop) { s.ringStop(); s.ringStop = null; }
      patch(s, { phase: 'connecting', note: 'Connecting…' });
      try { await s.pc.setRemoteDescription(row.answer); } catch (e) { fail(s, e); }
    }

    /** Check the database now and then, in case a realtime message never arrived. */
    function watch(s) {
      s.poll = setInterval(async () => {
        if (s.closed || !s.row) return;
        try {
          const r = await fetchCall(s.row.id);
          if (r && !s.closed && r.status !== s.row.status) status(s, r);
        } catch { /* try again next time */ }
      }, POLL_MS);
    }

    async function startCall(peer, conversationId, kind) {
      const me = meRef.current;
      if (!me || !peer?.id) return;
      if (sess.current) { toastRef.current('You are already in a call.'); return; }
      const s = open({ dir: 'out', kind, peer, phase: 'calling', conversationId });
      try {
        const { stream, audioOnly } = await getMedia(kind === 'video');
        if (s.closed) { stopTracks(stream); return; }
        if (audioOnly) {
          s.kind = 'voice';
          patch(s, { kind: 'voice' });
          toastRef.current('Camera not available. Calling with voice only.');
        }
        const pc = connect(s);
        attachLocal(s, stream);
        await pc.setLocalDescription(await pc.createOffer());
        await waitForIce(pc);
        if (s.closed) return;
        const row = await createCall({ conversationId, callerId: me, calleeId: peer.id, kind: s.kind, offer: descOf(pc) });
        s.row = row;
        if (s.closed) { setCallStatus(row.id, 'canceled').catch(() => {}); return; }
        s.ringStop = startRinger('outgoing');
        later(s, () => {
          if (s.answered) return;
          setCallStatus(row.id, 'missed').catch(() => {});
          finish(s, 'No answer');
        }, RING_SECONDS * 1000);
        watch(s);
        const early = s.early?.[row.id];
        if (early) status(s, early);
      } catch (e) {
        fail(s, e);
      }
    }

    const shown = new Set(); // calls already put on screen (a late look-up must not ring a declined call again)

    async function incoming(row) {
      if (!row || row.status !== 'ringing') return;
      if (Date.now() - Date.parse(row.created_at) > RING_STALE_MS) return;
      const cur = sess.current;
      if (cur) {
        if (cur.row?.id !== row.id && !shown.has(row.id)) { shown.add(row.id); setCallStatus(row.id, 'busy').catch(() => {}); }
        return;
      }
      if (shown.has(row.id)) return;
      shown.add(row.id);
      const s = open({ dir: 'in', kind: row.kind, peer: null, phase: 'ringing', row });
      let peer = null;
      try { peer = await getProfile(row.caller_id); } catch { /* shown as "Someone" */ }
      if (s.closed) return;
      s.peer = peer || { id: row.caller_id, full_name: 'Someone', username: '', avatar_url: null };
      patch(s, { peer: s.peer });
      s.ringStop = startRinger('incoming');
      later(s, () => finish(s, null), (RING_SECONDS + 10) * 1000); // the caller has given up by now
      watch(s);
    }

    async function accept() {
      const s = sess.current;
      if (!s || s.dir !== 'in' || s.accepting || s.closed || !s.peer) return;
      s.accepting = true;
      if (s.ringStop) { s.ringStop(); s.ringStop = null; }
      patch(s, { phase: 'connecting', note: 'Connecting…' });
      try {
        const offer = s.row.offer;
        const wantVideo = s.row.kind === 'video' && /m=video/.test(offer?.sdp || '');
        const { stream } = await getMedia(wantVideo);
        if (s.closed) { stopTracks(stream); return; }
        const pc = connect(s);
        await pc.setRemoteDescription(offer);
        attachLocal(s, stream);
        await pc.setLocalDescription(await pc.createAnswer());
        await waitForIce(pc);
        if (s.closed) return;
        const done = await setCallStatus(s.row.id, 'accepted', descOf(pc));
        if (!done && !s.closed) finish(s, 'This call has already ended');
        else giveUpIfNotLive(s);
      } catch (e) {
        if (s.row && !s.closed) setCallStatus(s.row.id, 'declined').catch(() => {});
        fail(s, e);
      }
    }

    /** Decline (while ringing), cancel (while calling) or end the call. */
    function hangup() {
      const s = sess.current;
      if (!s || s.closed) return;
      if (s.row) setCallStatus(s.row.id, s.dir === 'in' && !s.accepting ? 'declined' : 'ended').catch(() => {});
      finish(s, s.live ? 'Call ended' : null);
    }

    function toggleMute() {
      const s = sess.current;
      if (!s?.local) return;
      s.muted = !s.muted;
      s.local.getAudioTracks().forEach((t) => { t.enabled = !s.muted; });
      patch(s, { muted: s.muted });
      sendState(s);
    }

    function toggleCam() {
      const s = sess.current;
      if (!s?.local || !s.local.getVideoTracks().length) return;
      s.camOff = !s.camOff;
      s.local.getVideoTracks().forEach((t) => { t.enabled = !s.camOff; });
      patch(s, { camOff: s.camOff });
      sendState(s);
    }

    function event(type, row) {
      const me = meRef.current;
      if (!row || !me) return;
      if (type === 'INSERT') { if (row.callee_id === me) incoming(row); return; }
      const s = sess.current;
      if (!s) return;
      if (s.row?.id === row.id) { status(s, row); return; }
      // an update that arrives while our own insert is still on its way back
      if (s.dir === 'out' && !s.row && row.caller_id === me && row.callee_id === s.peer?.id) {
        s.early = { ...(s.early || {}), [row.id]: row };
      }
    }

    return { startCall, accept, hangup, toggleMute, toggleCam, incoming, event };
  }, []);

  // listen for calls while signed in
  useEffect(() => {
    if (!user?.id) return undefined;
    const uid = user.id;
    // Is someone calling me right now? Asked when the live channel opens, and again whenever the app comes back to the front:
    // a phone that was asleep, or an app opened by tapping a call notification, finds the ringing call that way.
    const catchUp = () => { fetchRingingCalls(uid).then((rows) => rows.forEach((r) => api.incoming(r))).catch(() => {}); };
    const off = subscribeCalls(uid, ({ type, row }) => api.event(type, row), catchUp);
    const back = () => { if (document.visibilityState !== 'hidden') catchUp(); };
    const fromNotification = (e) => { if (e.data?.type === 'lk-open' && e.data.kind === 'call') catchUp(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('online', back);
    navigator.serviceWorker?.addEventListener('message', fromNotification);
    return () => {
      off(); api.hangup();
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
      window.removeEventListener('online', back);
      navigator.serviceWorker?.removeEventListener('message', fromNotification);
    };
  }, [user?.id, api]);

  const value = useMemo(() => ({
    ui, streams, inCall: Boolean(ui),
    startCall: api.startCall, accept: api.accept, hangup: api.hangup, toggleMute: api.toggleMute, toggleCam: api.toggleCam,
  }), [ui, streams, api]);

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}
