import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import PostCard from '../components/PostCard';
import { EmptyState, Loading, ErrorBox } from '../components/EmptyState';
import { fetchPost } from '../services/posts';

export default function PostPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [post, setPost] = useState(undefined);
  const [error, setError] = useState(null);
  useEffect(() => {
    setPost(undefined);
    fetchPost(user.id, id).then(setPost).catch((e) => { setError(e); setPost(null); });
  }, [id, user.id]);

  return (
    <SectionLayout>
      <PageHead title="Post"><button type="button" className="fb-btn sec" onClick={() => navigate(-1)}>Back</button></PageHead>
      {post === undefined && <Loading />}
      {error && <ErrorBox error={error} />}
      {post === null && !error && <section className="fb-card"><EmptyState title="Post not found">It may have been deleted, or you may not have permission to see it.</EmptyState></section>}
      {post && <PostCard post={post} variant="fb" onDeleted={() => navigate('/')} />}
    </SectionLayout>
  );
}
