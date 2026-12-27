import { useSyncExternalStore } from 'react';
import { getPosting, subscribePosting } from '../lib/posting';

/** The My Day stories that are being posted right now (or failed), see lib/posting.js. */
export const usePosting = () => useSyncExternalStore(subscribePosting, getPosting);
