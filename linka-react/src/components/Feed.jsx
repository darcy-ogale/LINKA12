import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchPosts } from '../services/posts';
import PostCard from './PostCard';
import { Loading, ErrorBox } from './EmptyState';

/**
 * A paginated list of real posts. Pass fetch options (homeOnly, community, authorId, search …).
 * `prepend` lets the parent insert a freshly created post; `empty` is the empty-state element.
 */
export default function Feed({ options, variant = 'home', prepend, empty, onCount }) {
  const { user } = useAuth();
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = JSON.stringify(options);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const my = ++seq.current;
    setError(null);
    setPosts(null);
    try {
      const rows = await fetchPosts(user.id, options);
      if (my !== seq.current) return;
      setPosts(rows);
      setMore(rows.length >= 12);
    } catch (e) { if (my === seq.current) setError(e); }
  }, [user.id, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (prepend) setPosts((p) => (p && !p.some((x) => x.id === prepend.id) ? [prepend, ...p] : p)); }, [prepend]);
  useEffect(() => { if (posts) onCount?.(posts.length); }, [posts?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // a post you just shared (see SharePostModal) appears at the top of the feeds it belongs in
  useEffect(() => {
    const onCreated = (e) => {
      const p = e.detail;
      if (!p || options.community || options.search || options.withImages) return;
      if (options.authorId && options.authorId !== p.author_id) return;
      setPosts((list) => (list && !list.some((x) => x.id === p.id) ? [p, ...list] : list));
    };
    window.addEventListener('linka:post-created', onCreated);
    return () => window.removeEventListener('linka:post-created', onCreated);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = async () => {
    if (!posts?.length) return;
    setLoadingMore(true);
    try {
      const rows = await fetchPosts(user.id, { ...options, before: posts.at(-1).created_at });
      setPosts((p) => [...p, ...rows.filter((r) => !p.some((x) => x.id === r.id))]);
      setMore(rows.length >= 12);
    } catch (e) { setError(e); }
    setLoadingMore(false);
  };

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!posts) return <Loading label="Loading posts…" />;
  if (!posts.length) return empty || null;
  return (
    <>
      {posts.map((p) => (
        <PostCard key={p.id} post={p} variant={variant} onDeleted={(id) => setPosts((l) => l.filter((x) => x.id !== id))} />
      ))}
      {more && <button type="button" className="lk-more-btn" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load more'}</button>}
    </>
  );
}
