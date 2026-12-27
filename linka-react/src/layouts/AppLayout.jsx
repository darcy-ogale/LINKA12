import { useStyles } from '../hooks/useStyles';
import Topbar from '../components/Topbar';
import MobileNav from '../components/MobileNav';
import messagesCss from '../styles/messages.css?inline';
import profileCss from '../styles/profile.css?inline';
import uiCss from '../styles/ui.css?inline';
import viewerCss from '../styles/story-viewer.css?inline';
import storyEditorCss from '../styles/story-editor.css?inline';
import extraCss from '../styles/lk-extra.css?inline';
import injectedCss from '../styles/injected.css?inline';
import appCss from '../styles/app.css?inline';
import darkCss from '../styles/dark.css?inline';

const BASE = { messages: messagesCss, profile: profileCss };

/** `.app` wrapper used by Messages and Profile. */
export default function AppLayout({ base, showBack = false, children }) {
  // The profile page opens the My Day viewer (tap the picture), so it loads the viewer's rules like Home does. Messages has no viewer.
  const viewer = base === 'profile' ? [viewerCss, storyEditorCss] : [];
  useStyles([BASE[base], uiCss, ...viewer, extraCss, injectedCss, appCss, darkCss]);
  return (
    <div className="app">
      <Topbar variant="app" showBack={showBack} />
      {children}
      <MobileNav className="mobile-nav" />
    </div>
  );
}
