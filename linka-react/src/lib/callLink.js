/**
 * Keeping a call alive when the connection is unstable (Wi-Fi to mobile data, a lift, a tunnel).
 *
 * The audio and video flow straight between the two browsers. When that path breaks, the browsers must agree on a new
 * one ("ICE restart"): the caller sends a fresh offer, the other person answers it. Those messages can not travel over
 * the broken path, so they go over a small Realtime channel named after the call (see CallContext).
 *
 *   caller:  restart()  -> sends { kind: 'offer', n, sdp }
 *   callee:  handle(offer) -> sends { kind: 'answer', n, sdp }      (restart() on the callee just asks: { kind: 'again' })
 *
 * Only the caller ever makes an offer, so the two sides can never make one at the same time.
 * Every message can be lost or arrive twice: offers carry a number `n`, an old one is ignored and a repeated one is answered again.
 */

const descOf = (pc) => ({ type: pc.localDescription.type, sdp: pc.localDescription.sdp });

/**
 * @param pc      the RTCPeerConnection of the call
 * @param caller  true for the person who started the call
 * @param send    (message) => void, sends one message to the other person
 * @param gather  (pc) => Promise, resolves when the browser has found its network addresses (or has waited long enough)
 */
export function createLink({ pc, caller, send, gather }) {
  let gen = 0;            // caller: the number of the newest offer
  let answered = 0;       // callee: the number of the newest offer it has answered
  let lastAnswer = null;  // callee: that answer, in case the other side never got it
  let busy = false;

  async function restart() {
    if (!caller) { send({ kind: 'again' }); return; }
    if (busy) return;
    busy = true;
    try {
      // an earlier offer that nobody answered carries old network addresses: drop it and start fresh
      if (pc.signalingState === 'have-local-offer') {
        try { await pc.setLocalDescription({ type: 'rollback' }); } catch { /* an older browser: send the same offer again below */ }
      }
      if (pc.signalingState === 'have-local-offer') { send({ kind: 'offer', n: gen, sdp: descOf(pc) }); return; }
      if (pc.signalingState !== 'stable') return;
      gen += 1;
      const n = gen;
      await pc.setLocalDescription(await pc.createOffer({ iceRestart: true }));
      await gather(pc);
      if (n === gen) send({ kind: 'offer', n, sdp: descOf(pc) });
    } finally {
      busy = false;
    }
  }

  async function handle(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.kind === 'again') { if (caller) await restart(); return; }

    if (msg.kind === 'offer') {
      if (caller || !msg.sdp) return;
      if (msg.n === answered && lastAnswer) { send(lastAnswer); return; } // they never got our answer: say it again
      if (!(msg.n > answered) || busy) return;
      busy = true;
      try {
        await pc.setRemoteDescription(msg.sdp);
        await pc.setLocalDescription(await pc.createAnswer());
        await gather(pc);
        answered = msg.n;
        lastAnswer = { kind: 'answer', n: msg.n, sdp: descOf(pc) };
        send(lastAnswer);
      } finally {
        busy = false;
      }
      return;
    }

    if (msg.kind === 'answer') {
      if (!caller || !msg.sdp || msg.n !== gen || pc.signalingState !== 'have-local-offer') return;
      await pc.setRemoteDescription(msg.sdp);
    }
  }

  return { restart, handle };
}

/**
 * Is the call quality poor right now? Looks at the browser's statistics for the part of the call since the last look.
 * `prev` is what this returned last time (or null); the result is { weak, next }: keep `next` for the following look.
 * "Weak" needs two bad looks in a row, so one hiccup does not flash a warning.
 */
export function judgeQuality(prev, reports) {
  let lost = 0;
  let received = 0;
  let rtt = null;
  reports.forEach((r) => {
    if (r.type === 'inbound-rtp') { lost += r.packetsLost || 0; received += r.packetsReceived || 0; }
    if (r.type === 'candidate-pair' && r.nominated && typeof r.currentRoundTripTime === 'number') rtt = r.currentRoundTripTime;
  });
  const before = prev || { lost, received, bad: 0 };
  const dLost = Math.max(0, lost - before.lost);
  const dReceived = Math.max(0, received - before.received);
  const loss = dLost + dReceived > 0 ? dLost / (dLost + dReceived) : 0;
  const bad = loss > 0.1 || (rtt !== null && rtt > 0.8);
  const bads = bad ? before.bad + 1 : 0;
  return { weak: bads >= 2, next: { lost, received, bad: bads } };
}
