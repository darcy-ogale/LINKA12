import { useState } from 'react';
import SectionLayout, { PageHead } from '../layouts/SectionLayout';
import UiModal from '../components/UiModal';
import { IconHelp, IconShield, IconMail } from '../components/Icons';

const SUPPORT = import.meta.env.VITE_SUPPORT_EMAIL || '';

const GUIDES = {
  start: { icon: <IconHelp />, title: 'Getting started', text: 'Learn how profiles, posts, connections, and messages work.', button: 'Open guide',
    body: ['Edit your profile from the Profile page: add a photo, a bio and your details.', 'Share updates from Home. Choose who can see each post: everyone, your connections, or only you.', 'Find people in Explore and send a connection request. Once accepted you can message each other.', 'Post a story from the My Day row on Home. Stories disappear after 24 hours.'] },
  safety: { icon: <IconShield />, title: 'Safety', text: 'Privacy, reporting, and account safety information.', button: 'Safety center',
    body: ['Control who sees your posts under Settings › Privacy settings.', 'Block anyone from their profile. Blocked people cannot see your posts or message you.', 'Use a strong, unique password and sign out of other devices from Settings › Security.', 'Never share your password with anyone.'] },
};

export default function Help() {
  const [open, setOpen] = useState(null);
  return (
    <SectionLayout>
      <PageHead title="Help Center" />
      <div className="fb-cards">
        {Object.entries(GUIDES).map(([k, g]) => (
          <div className="section-card" key={k}><div className="big-icon">{g.icon}</div><h3>{g.title}</h3><p>{g.text}</p><button type="button" onClick={() => setOpen(k)}>{g.button}</button></div>
        ))}
        <div className="section-card"><div className="big-icon"><IconMail /></div><h3>Contact support</h3>
          <p>{SUPPORT ? 'Send us a message and we will get back to you.' : 'Support email has not been configured for this site yet.'}</p>
          {SUPPORT ? <a className="lk-btn-link" href={`mailto:${SUPPORT}?subject=LINKA%20support`}><button type="button">Contact us</button></a> : <button type="button" disabled>Contact us</button>}
        </div>
      </div>
      {open && (
        <UiModal title={GUIDES[open].title} onClose={() => setOpen(null)}>
          <ul className="lk-guide">{GUIDES[open].body.map((t) => <li key={t}>{t}</li>)}</ul>
          <div className="ui-actions"><button type="button" className="ui-btn primary" onClick={() => setOpen(null)}>Got it</button></div>
        </UiModal>
      )}
    </SectionLayout>
  );
}
