import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import PostComposer from '../components/PostComposer';
import StoryCreator from '../components/StoryCreator';
import { AvatarImg } from '../components/Avatar';
import { IconPhoto, IconCamera, IconPeople, IconPencil } from '../components/Icons';
import { firstName } from '../lib/format';

export default function Create() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState(null); // 'post' | 'photo' | 'story'
  const close = () => setMode(null);
  return (
    <SectionLayout>
      <PageHead title="Create" subtitle="What would you like to share?" />
      <section className="fb-card fb-composer">
        <div className="fb-crow">
          <AvatarImg profile={profile} />
          <button type="button" className="fb-input" onClick={() => setMode('post')}>What's on your mind, {firstName(profile)}?</button>
        </div>
        <hr />
        <div className="fb-cacts">
          <button type="button" onClick={() => setMode('photo')}><span className="fb-ic gr"><IconPhoto /></span>Photo</button>
          <button type="button" onClick={() => setMode('story')}><span className="fb-ic bl"><IconCamera /></span>Story</button>
          <button type="button" onClick={() => navigate('/explore')}><span className="fb-ic or"><IconPeople /></span>Communities</button>
        </div>
      </section>
      <section className="fb-card">
        <h2>More ways to create</h2>
        <button type="button" className="fb-row" onClick={() => setMode('post')}><span className="fb-ic blue"><IconPencil /></span><div className="g"><b>Post</b><small>Share an update with your connections</small></div></button>
        <button type="button" className="fb-row" onClick={() => setMode('story')}><span className="fb-ic blue"><IconCamera /></span><div className="g"><b>Story</b><small>Share a photo, video or text for 24 hours</small></div></button>
        <Link className="fb-row" to="/explore"><span className="fb-ic blue"><IconPeople /></span><div className="g"><b>Community post</b><small>Join a community, then share inside it</small></div></Link>
      </section>
      {(mode === 'post' || mode === 'photo') && <PostComposer onClose={close} autoPhoto={mode === 'photo'} onPosted={() => { close(); navigate('/'); }} />}
      {mode === 'story' && <StoryCreator onClose={close} onCreated={() => { close(); navigate('/'); }} />}
    </SectionLayout>
  );
}
