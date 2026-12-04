import { useStyles, useBodyClass } from '../hooks/useStyles';
import Topbar from '../components/Topbar';
import SidebarLeft from '../components/SidebarLeft';
import MobileNav from '../components/MobileNav';
import sectionCss from '../styles/section.css?inline';
import notificationsCss from '../styles/notifications.css?inline';
import settingsCss from '../styles/settings.css?inline';
import uiCss from '../styles/ui.css?inline';
import fbCss from '../styles/fb.css?inline';
import sidebarCss from '../styles/sidebar.css?inline';
import storyEditorCss from '../styles/story-editor.css?inline';
import extraCss from '../styles/lk-extra.css?inline';
import injectedCss from '../styles/injected.css?inline';
import appCss from '../styles/app.css?inline';
import darkCss from '../styles/dark.css?inline';

const BASE = { section: sectionCss, notifications: notificationsCss, settings: settingsCss };

/** The Facebook-style "section" pages: Explore, Connections, Notifications, Saved, Settings, Create, … */
export default function SectionLayout({ base = 'section', children }) {
  useStyles([BASE[base], uiCss, fbCss, sidebarCss, storyEditorCss, extraCss, injectedCss, appCss, darkCss]);
  useBodyClass('fb');
  return (
    <>
      <Topbar variant="fb" />
      <div className="fb-shell">
        <SidebarLeft />
        <main className="fb-main">{children}</main>
      </div>
      <MobileNav className="mobile-bottom" />
    </>
  );
}

export function PageHead({ title, subtitle, children }) {
  return (
    <div className="fb-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
