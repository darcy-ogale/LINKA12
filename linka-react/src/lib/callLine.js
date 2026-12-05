/** The database leaves a line in the chat when a call ends (supabase/calls.sql):
 *    "📞 Missed voice call"   "📹 Voice… declined"   "📞 Voice call · 2:31"
 *  This turns such a line back into something the chat can draw as a proper call card (no emoji).
 *  Old rows carry the emoji, newer text may not, so the emoji is optional here.
 *  Returns null for an ordinary message. */
const LINE = /^(?:\u{1F4DE}|\u{1F4F9})?\s*(?:Missed (voice|video) call|(Voice|Video) call declined|(Voice|Video) call · (\d+):(\d{2}))$/iu;

export function parseCallLine(body) {
  if (typeof body !== 'string') return null;
  const m = body.trim().match(LINE);
  if (!m) return null;
  if (m[1]) return { kind: m[1].toLowerCase(), state: 'missed', seconds: 0, preview: `Missed ${m[1].toLowerCase()} call` };
  if (m[2]) return { kind: m[2].toLowerCase(), state: 'declined', seconds: 0, preview: `${cap(m[2])} call declined` };
  const seconds = Number(m[4]) * 60 + Number(m[5]);
  return { kind: m[3].toLowerCase(), state: 'ended', seconds, preview: `${cap(m[3])} call · ${m[4]}:${m[5]}` };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** 151 -> "2 min 31 sec", 45 -> "45 sec", 120 -> "2 min" */
export function callDuration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} sec`;
  const m = Math.floor(s / 60), r = s % 60;
  return r ? `${m} min ${r} sec` : `${m} min`;
}
