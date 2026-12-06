import { useEffect, useRef, useState } from 'react';
import { suggestPeople } from '../services/profiles';
import { listBlocked } from '../services/connections';

const DEBOUNCE_MS = 200;

/**
 * Search people as you type. `enabled` switches it on (a closed dropdown asks for nothing).
 * People I blocked never show up (asked for once, then reused while the component is mounted).
 * Returns { people, status } with status: idle | loading | done | error.
 */
export function usePeopleSearch(term, enabled, userId) {
  const [people, setPeople] = useState([]);
  const [status, setStatus] = useState('idle');
  const reqId = useRef(0);
  const blockedRef = useRef(null);

  useEffect(() => {
    const id = ++reqId.current;
    if (!enabled || !term) { setPeople([]); setStatus('idle'); return undefined; }
    setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        if (!blockedRef.current) {
          blockedRef.current = listBlocked(userId).then((rows) => new Set(rows.map((r) => r.blocked_id))).catch(() => new Set());
        }
        const [found, blocked] = await Promise.all([suggestPeople(term, userId), blockedRef.current]);
        if (id === reqId.current) { setPeople(found.filter((p) => !blocked.has(p.id))); setStatus('done'); }
      } catch {
        if (id === reqId.current) { setPeople([]); setStatus('error'); }
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term, enabled, userId]);

  return { people, status };
}
