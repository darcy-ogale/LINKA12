import { createStory } from '../services/stories';

/**
 * My Day posting in the background, like Facebook: "Share to Story" closes the editor at once, a "Sharing…" card shows in
 * the My Day row (and a spinning ring on your profile picture) while the upload finishes, and the real story replaces it.
 * Nothing here is saved: if LINKA is closed before the upload ends the story is not posted (the screen says so).
 *
 * An item is { id, status: 'sending' | 'failed', kind, preview, userId, args, error }.
 * `preview` is { url } for a photo or video (a local blob), or { text, bg } for a text story.
 */
let items = [];
let seq = 0;
const subs = new Set();
const postedSubs = new Set();
const emit = () => subs.forEach((f) => f());

export const getPosting = () => items;
export const subscribePosting = (f) => { subs.add(f); return () => subs.delete(f); };
/** Called once a story has been posted for real: `{ dropped }` (dropped: the optional label / description columns are missing). */
export const onStoryPosted = (f) => { postedSubs.add(f); return () => postedSubs.delete(f); };
/** Called when a story could not be posted. */
const failedSubs = new Set();
export const onStoryFailed = (f) => { failedSubs.add(f); return () => failedSubs.delete(f); };

const setItem = (id, patch) => { items = items.map((x) => (x.id === id ? { ...x, ...patch } : x)); emit(); };
const free = (it) => { if (it?.preview?.url) URL.revokeObjectURL(it.preview.url); };

async function run(id) {
  const it = items.find((x) => x.id === id);
  if (!it) return;
  try {
    const { dropped } = await createStory(it.userId, it.args);
    free(it);
    items = items.filter((x) => x.id !== id);
    emit();
    postedSubs.forEach((f) => f({ dropped }));
  } catch (error) {
    setItem(id, { status: 'failed', error });
    failedSubs.forEach((f) => f(error));
  }
}

/** Start posting; returns at once. */
export function startPosting(userId, args, preview) {
  const id = `p${Date.now()}-${seq += 1}`;
  items = [...items, { id, status: 'sending', kind: args.kind, preview, userId, args, error: null }];
  emit();
  run(id);
  return id;
}

export function retryPosting(id) {
  const it = items.find((x) => x.id === id);
  if (!it || it.status !== 'failed') return;
  setItem(id, { status: 'sending', error: null });
  run(id);
}

export function discardPosting(id) {
  free(items.find((x) => x.id === id));
  items = items.filter((x) => x.id !== id);
  emit();
}

/** True while anything is still being posted (the page warns before it is closed). */
export const isPosting = () => items.some((x) => x.status === 'sending');
