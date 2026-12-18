import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { createCall, setCallStatus, fetchRingingCalls, fetchCall, subscribeCalls, callsMissing, callsNoAccess, callsRefused, RING_STALE_MS } from '../services/calls';
import { getProfile } from '../services/profiles';
import { startRinger, blip } from '../lib/ringtone';
import { friendlyError } from '../lib/format';
import { isNetworkError } from '../lib/network';
import { supabase } from '../lib/supabase';
import { createLink, judgeQuality } from '../lib/callLink';

/**
 * One-to-one voice and video calls (WebRTC).
 *   - The "ring", the offer and the answer travel through the `calls` table (supabase/calls.sql),
 *     so only the two people on a call can ever see or change it.
 *   - Audio and video then flow straight between the two browsers.
 * Only one call at a time. A second person calling while you are on a call hears "busy".
 */

const RING_SECONDS = 60;    // the caller keeps calling this long (a person who is away can still pick up in time)
const PLACE_MS = 30000;     // starting a call without internet keeps trying ("Connecting…") this long before giving up
const GATHER_MS = 2500;     // wait this long at most for network candidates before sending the offer / answer
const LOST_MS = 40000;      // a dropped connection that does not come back within this time ends the call ("Reconnecting…" until then)
const RETRY_MS = 5000;      // while reconnecting, ask the other side for a new network path this often
const FIRST_RETRY_MS = 2500; // a "disconnected" call often heals by itself: wait a moment before the first new path
const QUALITY_MS = 3000;    // how often the call quality is looked at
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

/** Two people can call each other at the same moment. The call that was made first (by the database clock) is the one that goes on. */
const madeFirst = (a, b) => {
  const d = Date.parse(a.created_at) - Date.parse(b.created_at);
  return d !== 0 ? d < 0 : String(a.id) < String(b.id);
};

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
  const [waiting, setWaiting] = useState(null); // someone else is calling while I am on a call: { id, kind, peer }

  const api = useMemo(() => {
    const patch = (s, p) => setUi((u) => (u && u.sid === s.sid ? { ...u, ...p } : u));
    const later = (s, fn, ms) => {
      const t = setTimeout(() => { s.timers.delete(t); if (!s.closed) fn(); }, ms);
      s.timers.add(t);
      return t;
    };

    let wait = null; // call waiting: a second call that came in during this one (see holdOn)

    function open(init) {
      const s = { sid: ++counter, closed: false, timers: new Set(), muted: false, camOff: false, ...init };
      sess.current = s;
      setStreams({ local: null, remote: null });
      setUi({
        sid: s.sid, dir: init.dir, kind: init.kind, peer: init.peer || null, phase: init.phase, note: '',
        muted: false, camOff: false, remoteMuted: false, remoteCamOff: false, hasCam: init.kind === 'video', startedAt: null, weak: false,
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
      clearInterval(s.retry);
      clearInterval(s.quality);
      clearInterval(s.announceTimer);
      if (s.chan) { supabase.removeChannel(s.chan); s.chan = null; }
      if (s.ringStop) s.ringStop();
      hush(s);
      try { s.dc?.close(); s.pc?.close(); } catch { /* already closed */ }
      stopTracks(s.local);
      if (sess.current === s) sess.current = null;
      setStreams({ local: null, remote: null });
      if (wait && !wait.closed) setTimeout(promoteWait, 0);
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

    /** The soft "connecting" / "reconnecting" sound: different from the ring on purpose. One at a time; hush() stops it. */
    function hum(s, kind) {
      if (s.closed || s.humKind === kind) return;
      if (s.humStop) s.humStop();
      s.humKind = kind;
      s.humStop = startRinger(kind);
    }
    function hush(s) {
      if (s.humStop) s.humStop();
      s.humStop = null;
      s.humKind = null;
    }

    /**
     * A small Realtime channel named after the call carries the messages that set up a new network path when the old one breaks
     * (see lib/callLink.js). It is only used for that; the first offer and answer still travel through the database.
     */
    function openSignal(s, callId) {
      if (s.chan || !callId) return;
      const ch = supabase.channel(`lk-call-${callId}`, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'sig' }, ({ payload }) => {
        if (s.closed) return;
        if (payload?.kind === 'ringing') { rung(s); return; }
        s.link?.handle(payload).catch(() => {});
      });
      ch.subscribe((status) => { if (status === 'SUBSCRIBED') announce(s); });
      s.chan = ch;
    }

    /**
     * The person being called tells the caller "your call reached my phone". It repeats every 2 s until they answer, because
     * the caller's side of the channel may not have been open yet. Someone who is not on LINKA never sends it.
     */
    function announce(s) {
      if (s.closed || s.dir !== 'in' || s.accepting || s.announceTimer) return;
      const say = () => {
        if (s.closed || s.accepting) { clearInterval(s.announceTimer); return; }
        signal(s, { kind: 'ringing' });
      };
      say();
      s.announceTimer = setInterval(say, 2000);
    }

    /** The caller hears that the call reached the other person's phone: "Connecting…" turns into "Calling…" and the ring starts. */
    function rung(s) {
      if (s.closed || s.dir !== 'out' || s.reached || s.answered) return;
      s.reached = true;
      hush(s);
      if (!s.ringStop) s.ringStop = startRinger('outgoing');
      patch(s, { note: '' }); // the screen says "Calling…" again
    }

    function signal(s, message) {
      if (!s.chan || s.closed) return;
      Promise.resolve(s.chan.send({ type: 'broadcast', event: 'sig', payload: message })).catch(() => {});
    }

    const retryLink = (s) => { if (!s.closed && s.unhealthy && s.link) s.link.restart().catch(() => {}); };

    /** The connection dropped during a call: say so, keep trying to find a new path, and only give up after LOST_MS. */
    function lost(s, failedNow) {
      if (s.closed) return;
      s.unhealthy = true;
      s.weak = false;
      patch(s, { note: navigator.onLine === false ? 'No internet. Reconnecting…' : 'Reconnecting…', weak: false });
      hum(s, 'reconnecting');
      if (!s.lostTimer) s.lostTimer = later(s, () => drop(s, 'Connection lost'), LOST_MS);
      if (!s.retry) {
        s.retry = setInterval(() => retryLink(s), RETRY_MS);
        s.firstRetry = later(s, () => retryLink(s), failedNow ? 0 : FIRST_RETRY_MS);
      }
    }

    function recovered(s) {
      if (!s.unhealthy) return;
      s.unhealthy = false;
      if (s.lostTimer) { clearTimeout(s.lostTimer); s.lostTimer = null; }
      clearInterval(s.retry);
      clearTimeout(s.firstRetry);
      s.retry = null;
      hush(s);
      patch(s, { note: '' });
    }

    /** The phone came back online or to the front: do not wait for the next try. */
    function nudge() {
      const s = sess.current;
      if (!s || s.closed || !s.live) return;
      if (s.unhealthy) { patch(s, { note: navigator.onLine === false ? 'No internet. Reconnecting…' : 'Reconnecting…' }); retryLink(s); }
    }

    /** Looks at the call quality now and then and shows "Weak connection" next to the timer when it is poor. */
    function startQuality(s) {
      let prev = null;
      s.quality = setInterval(async () => {
        if (s.closed || s.unhealthy || !s.pc) return;
        try {
          const reports = [];
          (await s.pc.getStats()).forEach((r) => reports.push(r));
          const { weak, next } = judgeQuality(prev, reports);
          prev = next;
          if (weak !== Boolean(s.weak)) { s.weak = weak; patch(s, { weak }); }
        } catch { /* statistics are not available in this browser */ }
      }, QUALITY_MS);
    }

    /** Runs `fn` again every few seconds while the problem is "no internet", up to `limit` ms. Any other error is thrown at once. */
    async function untilOnline(s, fn, limit) {
      const t0 = Date.now();
      for (;;) {
        try {
          return await fn();
        } catch (e) {
          if (!isNetworkError(e) || s.closed || Date.now() - t0 > limit) throw e;
          patch(s, { note: 'Connecting…' });
          hum(s, 'connecting');
          await new Promise((r) => setTimeout(r, 3000));
          if (s.closed) throw e;
        }
      }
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
      s.link = createLink({ pc, caller: s.dir === 'out', send: (m) => signal(s, m), gather: waitForIce });
      const check = () => {
        if (s.closed) return;
        const st = pc.connectionState && pc.connectionState !== 'new' ? pc.connectionState : pc.iceConnectionState;
        if (st === 'connected' || st === 'completed') {
          recovered(s);
          if (!s.live) {
            s.live = true;
            if (s.ringStop) { s.ringStop(); s.ringStop = null; }
            hush(s);
            patch(s, { phase: 'active', note: '', startedAt: Date.now() });
            blip(true);
            startQuality(s);
          }
        } else if (st === 'disconnected' || st === 'failed') {
          // during a call: "Reconnecting…" and keep trying (Messenger does the same); before it connected: only a failure ends it
          if (s.live) lost(s, st === 'failed');
          else if (st === 'failed') drop(s, 'Could not connect. Check your network.');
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
      hum(s, 'connecting');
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
        // Did they call me a moment ago? Then answer that call instead of starting a second one (we were calling each other).
        try {
          const theirs = (await fetchRingingCalls(me)).find((r) => r.caller_id === peer.id);
          if (theirs && !s.closed) { answerCrossed(s, theirs); return; }
        } catch { /* place the call anyway */ }
        const row = await untilOnline(s, () => createCall({ conversationId, callerId: me, calleeId: peer.id, kind: s.kind, offer: descOf(pc) }), PLACE_MS);
        s.row = row;
        if (s.closed) { setCallStatus(row.id, 'canceled').catch(() => {}); return; }
        // Like Messenger: "Connecting…" (with its own sound) until the call reaches the other person's phone, then "Calling…" and
        // the ring. Someone who is not on LINKA never answers that, so the caller keeps connecting until the time is up.
        patch(s, { note: 'Connecting…' });
        hum(s, 'connecting');
        openSignal(s, row.id);
        later(s, () => {
          if (s.answered) return;
          setCallStatus(row.id, 'missed').catch(() => {});
          finish(s, 'No answer');
        }, RING_SECONDS * 1000);
        watch(s);
        const early = s.early?.[row.id];
        if (early) status(s, early);
        if (s.crossed && !s.closed) resolveCross(s);
      } catch (e) {
        fail(s, e);
      }
    }

    const shown = new Set(); // calls already put on screen (a late look-up must not ring a declined call again)

    /**
     * Someone is calling me. `known` is their profile when it is already loaded; `auto` answers straight away
     * (used by "Answer" on the call-waiting banner).
     */
    async function incoming(row, known, auto) {
      if (!row || row.status !== 'ringing') return;
      if (Date.now() - Date.parse(row.created_at) > RING_STALE_MS) return;
      const cur = sess.current;
      if (cur) {
        if (cur.row?.id === row.id) return;
        // we are calling each other at the same moment: one call goes on, the other is dropped
        if (cur.dir === 'out' && !cur.answered && !cur.live && cur.peer?.id === row.caller_id) {
          cur.crossed = row;
          if (cur.row) resolveCross(cur);
          return;
        }
        holdOn(row);
        return;
      }
      if (shown.has(row.id)) return;
      shown.add(row.id);
      const s = open({ dir: 'in', kind: row.kind, peer: known || null, phase: 'ringing', row });
      let peer = known || null;
      if (!peer) { try { peer = await getProfile(row.caller_id); } catch { /* shown as "Someone" */ } }
      if (s.closed) return;
      s.peer = peer || { id: row.caller_id, full_name: 'Someone', username: '', avatar_url: null };
      patch(s, { peer: s.peer });
      if (auto) { openSignal(s, row.id); watch(s); accept(); return; }
      s.ringStop = startRinger('incoming');
      openSignal(s, row.id); // tells the caller their call reached this phone (their screen goes from "Connecting…" to "Calling…")
      s.ringEnd = later(s, () => finish(s, null), (RING_SECONDS + 10) * 1000); // nobody answered and the caller has given up by now (cancelled when this call is answered)
      watch(s);
    }

    /** I was about to call them, but they already called me: answer their call. */
    function answerCrossed(s, theirs) {
      const peer = s.peer;
      finish(s, null);
      shown.delete(theirs.id);
      incoming(theirs, peer, true);
    }

    /**
     * My call and their call to me are both ringing. The one made first goes on; if that is theirs, I drop mine and answer it
     * (they do the same on their side, so both of us end up on the same call).
     */
    function resolveCross(s) {
      const mine = s.row;
      const theirs = s.crossed;
      if (!mine || !theirs || s.closed || s.answered || s.live) return;
      if (madeFirst(mine, theirs)) return;
      s.crossed = null;
      setCallStatus(mine.id, 'canceled').catch(() => {});
      answerCrossed(s, theirs);
    }

    /**
     * Call waiting: someone calls while I am on a call. A small banner (Decline / Answer) and a soft sound tell me, the caller's
     * screen says "Calling…" like for any other call, and nothing about my current call changes until I choose.
     * Answer ends my current call and answers the new one. If my call ends first, the new one rings normally.
     */
    async function holdOn(row) {
      if (shown.has(row.id)) return;
      shown.add(row.id);
      if (wait && !wait.closed) { setCallStatus(row.id, 'busy').catch(() => {}); return; } // one waiting call at a time
      const w = { row, closed: false };
      wait = w;
      let peer = null;
      try { peer = await getProfile(row.caller_id); } catch { /* shown as "Someone" */ }
      if (w.closed) return;
      w.peer = peer || { id: row.caller_id, full_name: 'Someone', username: '', avatar_url: null };
      setWaiting({ id: row.id, kind: row.kind, peer: w.peer });
      w.stop = startRinger('waiting');
      // tell the caller their call reached this phone, the same way the ringing screen does
      const ch = supabase.channel(`lk-call-${row.id}`, { config: { broadcast: { self: false } } });
      ch.subscribe((st) => {
        if (st !== 'SUBSCRIBED' || w.closed || w.say) return;
        const say = () => { if (!w.closed) Promise.resolve(ch.send({ type: 'broadcast', event: 'sig', payload: { kind: 'ringing' } })).catch(() => {}); };
        say();
        w.say = setInterval(say, 2000);
      });
      w.chan = ch;
      w.poll = setInterval(async () => { // the caller may have given up
        try { const r = await fetchCall(row.id); if (r && r.status !== 'ringing') endWait(w); } catch { /* try again next time */ }
      }, POLL_MS);
      w.timer = setTimeout(() => endWait(w), (RING_SECONDS + 10) * 1000);
    }

    /** Take the banner away. `status` (optional) is what to tell the caller: 'declined'. */
    function endWait(w, status) {
      if (!w || w.closed) return;
      w.closed = true;
      if (w.stop) w.stop();
      clearInterval(w.say);
      clearInterval(w.poll);
      clearTimeout(w.timer);
      if (w.chan) supabase.removeChannel(w.chan);
      if (wait === w) { wait = null; setWaiting(null); }
      if (status) setCallStatus(w.row.id, status).catch(() => {});
    }

    const declineWaiting = () => endWait(wait, 'declined');
    const clearWaiting = () => endWait(wait);

    function answerWaiting() {
      const w = wait;
      if (!w || w.closed) return;
      const { row, peer } = w;
      endWait(w);
      const cur = sess.current;
      if (cur && !cur.closed) {
        if (cur.row) setCallStatus(cur.row.id, cur.dir === 'in' && !cur.accepting ? 'declined' : 'ended').catch(() => {});
        finish(cur, null);
      }
      shown.delete(row.id);
      incoming(row, peer, true);
    }

    function promoteWait() {
      const w = wait;
      if (!w || w.closed || sess.current) return;
      const { row, peer } = w;
      endWait(w);
      shown.delete(row.id);
      incoming(row, peer);
    }

    async function accept() {
      const s = sess.current;
      if (!s || s.dir !== 'in' || s.accepting || s.closed || !s.peer) return;
      s.accepting = true;
      if (s.ringEnd) { clearTimeout(s.ringEnd); s.timers.delete(s.ringEnd); s.ringEnd = null; } // answered: the call must not be closed 70 s after it started ringing
      if (s.ringStop) { s.ringStop(); s.ringStop = null; }
      patch(s, { phase: 'connecting', note: 'Connecting…' });
      hum(s, 'connecting');
      try {
        const offer = s.row.offer;
        const wantVideo = s.row.kind === 'video' && /m=video/.test(offer?.sdp || '');
        const { stream } = await getMedia(wantVideo);
        if (s.closed) { stopTracks(stream); return; }
        openSignal(s, s.row.id);
        const pc = connect(s);
        await pc.setRemoteDescription(offer);
        attachLocal(s, stream);
        await pc.setLocalDescription(await pc.createAnswer());
        await waitForIce(pc);
        if (s.closed) return;
        const done = await untilOnline(s, () => setCallStatus(s.row.id, 'accepted', descOf(pc)), PLACE_MS);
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
      if (wait && !wait.closed && wait.row.id === row.id && row.status !== 'ringing') { endWait(wait); return; } // they gave up
      const s = sess.current;
      if (!s) return;
      if (s.row?.id === row.id) { status(s, row); return; }
      // an update that arrives while our own insert is still on its way back
      if (s.dir === 'out' && !s.row && row.caller_id === me && row.callee_id === s.peer?.id) {
        s.early = { ...(s.early || {}), [row.id]: row };
      }
    }

    return { startCall, accept, hangup, toggleMute, toggleCam, incoming, event, nudge, declineWaiting, answerWaiting, clearWaiting };
  }, []);

  // listen for calls while signed in
  useEffect(() => {
    if (!user?.id) return undefined;
    const uid = user.id;
    // Is someone calling me right now? Asked when the live channel opens, and again whenever the app comes back to the front:
    // a phone that was asleep, or an app opened by tapping a call notification, finds the ringing call that way.
    const catchUp = () => { fetchRingingCalls(uid).then((rows) => rows.forEach((r) => api.incoming(r))).catch(() => {}); };
    const off = subscribeCalls(uid, ({ type, row }) => api.event(type, row), catchUp);
    const back = () => { if (document.visibilityState !== 'hidden') { catchUp(); api.nudge(); } };
    const online = () => { catchUp(); api.nudge(); };
    const fromNotification = (e) => { if (e.data?.type === 'lk-open' && e.data.kind === 'call') catchUp(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('online', online);
    navigator.serviceWorker?.addEventListener('message', fromNotification);
    return () => {
      off(); api.hangup(); api.clearWaiting();
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
      window.removeEventListener('online', online);
      navigator.serviceWorker?.removeEventListener('message', fromNotification);
    };
  }, [user?.id, api]);

  const value = useMemo(() => ({
    ui, streams, waiting, inCall: Boolean(ui),
    startCall: api.startCall, accept: api.accept, hangup: api.hangup, toggleMute: api.toggleMute, toggleCam: api.toggleCam,
    declineWaiting: api.declineWaiting, answerWaiting: api.answerWaiting,
  }), [ui, streams, waiting, api]);

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}
