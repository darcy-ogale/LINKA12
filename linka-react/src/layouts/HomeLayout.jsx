import { useStyles } from '../hooks/useStyles';
import Topbar from '../components/Topbar';
import SidebarLeft from '../components/SidebarLeft';
import MobileNav from '../components/MobileNav';
import homeCss from '../styles/home.css?inline';
import uiCss from '../styles/ui.css?inline';
import polishCss from '../styles/polish.css?inline';
import storyEditorCss from '../styles/story-editor.css?inline';
import extraCss from '../styles/lk-extra.css?inline';
import injectedCss from '../styles/injected.css?inline';
import appCss from '../styles/app.css?inline';
import darkCss from '../styles/dark.css?inline';

/** Three-column Home layout: left sidebar, feed (children) and right sidebar. */
export default function HomeLayout({ right, children }) {
  useStyles([homeCss, uiCss, polishCss, storyEditorCss, extraCss, injectedCss, appCss, darkCss]);
  return (
    <>
      <Topbar variant="home" />
      <main className="page-layout">
        <SidebarLeft />
        <section className="feed">{children}</section>
        {right}
      </main>
      <MobileNav className="mobile-nav" />
    </>
  );
}
