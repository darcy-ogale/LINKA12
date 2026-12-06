import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import HomeLayout from '../layouts/HomeLayout';
import Stories from '../components/Stories';
import PushPrompt from '../components/PushPrompt';
import Feed from '../components/Feed';
import PostComposer from '../components/PostComposer';
import HomeSidebarRight from '../components/HomeSidebarRight';
import { AvatarImg } from '../components/Avatar';
import { EmptyState } from '../components/EmptyState';
import { IconPhoto, IconSmile, IconStar } from '../components/Icons';
import { firstName } from '../lib/format';

export default function Home() {
  const { profile } = useAuth();
  const [composer, setComposer] = useState(null); // { autoPhoto, panel }
  const [newPost, setNewPost] = useState(null);
  const [version, setVersion] = useState(0);


  const open = (o = {}) => setComposer(o);

  return (
    <HomeLayout right={<HomeSidebarRight postsVersion={version} />}>
      <PushPrompt />
      <Stories />

      <section className="create-post card">
        <div className="create-post-top">
          <div className="avatar small-avatar"><AvatarImg profile={profile} /></div>
          <button type="button" className="post-input" id="openPost" onClick={() => open()}>What's on your mind, {firstName(profile)}?</button>
        </div>
        <div className="create-post-actions">
          <button type="button" className="post-action photo-action" onClick={() => open({ autoPhoto: true })}>
            <span className="pa-ico"><IconPhoto /></span>Photo
          </button>
          <button type="button" className="post-action" onClick={() => open({ panel: 'feeling' })}>
            <span className="pa-ico"><IconSmile /></span>Feeling
          </button>
          <button type="button" className="post-action" onClick={() => open({ panel: 'place' })}>
            <span className="pa-ico"><IconStar /></span>Activity
          </button>
        </div>
      </section>

      <Feed
        options={{ homeOnly: true }}
        prepend={newPost}
        empty={(
          <section className="post card">
            <EmptyState icon={<IconPhoto />} title="Your feed is empty">
              When you and the people you connect with start posting, it will all show up here. Share the first post!
            </EmptyState>
          </section>
        )}
      />

      {composer && (
        <PostComposer
          autoPhoto={composer.autoPhoto}
          initialPanel={composer.panel}
          onClose={() => setComposer(null)}
          onPosted={(p) => { setNewPost(p); setVersion((v) => v + 1); }}
        />
      )}
    </HomeLayout>
  );
}
