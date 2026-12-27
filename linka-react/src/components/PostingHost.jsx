import { useEffect } from 'react';
import { useToast } from '../context/ToastContext';
import { friendlyError } from '../lib/format';
import { isPosting, onStoryFailed, onStoryPosted } from '../lib/posting';

/**
 * Invisible. Tells you when a My Day that was posting in the background is up (or could not be posted), wherever you are in
 * the app, and asks the browser to warn before a tab is closed while a story is still being sent.
 */
export default function PostingHost() {
  const { toast } = useToast();
  useEffect(() => {
    const a = onStoryPosted(({ dropped }) => toast(dropped ? 'Added to your story. The AI label / alternative text need the latest database update to be saved.' : 'Added to your story'));
    const b = onStoryFailed((e) => toast(`Your story could not be shared. ${friendlyError(e)}`, 'error'));
    const warn = (e) => { if (isPosting()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { a(); b(); window.removeEventListener('beforeunload', warn); };
  }, [toast]);
  return null;
}
